// Bake valley occlusion and long-range sun visibility from a streamed, toroidal
// 1.28 km elevation cache. Only the finished R8 light map crosses to WebGL.
const side = 160,
  bytes = side * side * 4;
let device, inputs, output, readback, bind, pipeline;
const code = `
@group(0) @binding(0) var<storage,read> height : array<f32>;
@group(0) @binding(1) var<storage,read_write> shadows : array<f32>;
fn index(p:vec2i)->i32{
 let q=(p+vec2i(160))%vec2i(160);return q.x+q.y*160;
}
fn horizon(p:vec2i,s:vec2f,base:f32)->f32{
 var slope=0.;
 for(var i=2;i<=27;i+=2){
  let step=vec2i(round(s*f32(i)));
  let dh=height[index(p+step)]-base-1.6;
  slope=max(slope,dh/(8.*f32(i)));
 }
 return slope;
}
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
 let p=vec2i(id.xy);let at=index(p);
 let sun=vec2f(height[25600],height[25601]);
 let base=height[at];
 var occlusion=0.;
 for(var j=0;j<12;j++){
  let angle=f32(j)*.5235987756;
  let slope=horizon(p,vec2f(cos(angle),sin(angle)),base);
  occlusion+=slope*inverseSqrt(1.+slope*slope);
 }
 let beam=horizon(p,sun,base);
 let direct=smoothstep(height[25602]-.17,height[25602]+.17,beam);
 shadows[at]=clamp(occlusion*.031+direct*.28,0.,.57);
}`;
async function init() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'low-power' });
  if (!adapter) throw Error('No adapter');
  device = await adapter.requestDevice();
  device.lost.then(() => postMessage(null));
  device.onuncapturederror = () => postMessage(null);
  const U = GPUBufferUsage;
  inputs = device.createBuffer({ size: bytes + 16, usage: U.STORAGE | U.COPY_DST });
  output = device.createBuffer({ size: bytes, usage: U.STORAGE | U.COPY_SRC });
  readback = device.createBuffer({ size: bytes, usage: U.MAP_READ | U.COPY_DST });
  const module = device.createShaderModule({ code });
  pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  bind = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: inputs } },
      { binding: 1, resource: { buffer: output } },
    ],
  });
}
self.onmessage = async ({ data }) => {
  try {
    if (!device) await init();
    const heights = new Float32Array(side * side + 4);
    for (let i = 0; i < data.field.length; i++) heights[i] = data.field[i] * 2 - 32;
    heights.set(data.light, side * side);
    device.queue.writeBuffer(inputs, 0, heights);
    const cmd = device.createCommandEncoder(),
      pass = cmd.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind);
    pass.dispatchWorkgroups(20, 20);
    pass.end();
    cmd.copyBufferToBuffer(output, 0, readback, 0, bytes);
    device.queue.submit([cmd.finish()]);
    await readback.mapAsync(GPUMapMode.READ);
    const result = Uint8Array.from(new Float32Array(readback.getMappedRange()), (x) => Math.round(x * 255));
    readback.unmap();
    postMessage(result, [result.buffer]);
  } catch {
    postMessage(null);
  }
};
