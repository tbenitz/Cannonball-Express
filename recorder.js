// A single VP8 video track. Store only compressed frames and give them a
// steady presentation clock, independent of the speed of the rendering GPU.
const bytes = (...v) => Uint8Array.from(v);
const utf8 = (value) => new TextEncoder().encode(value);
const uint = (n) => {
  const a = [];
  do {
    a.unshift(n % 256);
    n = Math.floor(n / 256);
  } while (n);
  return bytes(...a);
};
function size(n) {
  let width = 1;
  while (n >= 2 ** (7 * width) - 1) width++;
  const a = new Uint8Array(width);
  for (let i = width - 1; i >= 0; i--) {
    a[i] = n % 256;
    n = Math.floor(n / 256);
  }
  a[0] |= 128 >> (width - 1);
  return a;
}
function ebml(tag, ...items) {
  const len = items.reduce((n, i) => n + (i.size ?? i.byteLength), 0);
  return new Blob([uint(tag), size(len), ...items]);
}
const number = (key, n) => ebml(key, uint(n)),
  str = (key, s) => ebml(key, utf8(s));
function webm(frames, w, h, fps) {
  const head = ebml(
    0x1a45dfa3,
    number(0x4286, 1),
    number(0x42f7, 1),
    number(0x42f2, 4),
    number(0x42f3, 8),
    str(0x4282, 'webm'),
    number(0x4287, 2),
    number(0x4285, 2),
  );
  const duration = new ArrayBuffer(8);
  new DataView(duration).setFloat64(0, (frames.length * 1000) / fps);
  const info = ebml(
    0x1549a966,
    number(0x2ad7b1, 1000000),
    str(0x4d80, 'Cannonball Express'),
    str(0x5741, 'Cannonball Express'),
    ebml(0x4489, duration),
  );
  const track = ebml(
    0x1654ae6b,
    ebml(
      0xae,
      number(0xd7, 1),
      number(0x73c5, 1),
      number(0x83, 1),
      str(0x86, 'V_VP8'),
      number(0x23e383, Math.round(1e9 / fps)),
      ebml(0xe0, number(0xb0, w), number(0xba, h)),
    ),
  );
  const clusters = [];
  let parts = [],
    start = 0;
  function flush() {
    if (parts.length) clusters.push(ebml(0x1f43b675, number(0xe7, start), ...parts));
    parts = [];
  }
  for (const f of frames) {
    if (f.key || f.t - start > 30000) {
      flush();
      start = f.t;
    }
    const offset = f.t - start;
    parts.push(ebml(0xa3, bytes(0x81, offset >> 8, offset & 255, f.key ? 128 : 0), f.data));
  }
  flush();
  return new Blob([head, ebml(0x18538067, info, track, ...clusters)], { type: 'video/webm' });
}
export function recording(source, done) {
  const fps = 24,
    canvas = document.createElement('canvas'),
    scale = Math.min(1, 1600 / source.width);
  const width = (canvas.width = (source.width * scale) & ~1),
    height = (canvas.height = (source.height * scale) & ~1);
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  const frames = [];
  let error = null,
    count = 0;
  const encoder = new VideoEncoder({
    output(chunk) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, t: Math.round(chunk.timestamp / 1000), key: chunk.type === 'key' });
    },
    error: (e) => {
      error = e;
    },
  });
  encoder.configure({
    codec: 'vp8',
    width,
    height,
    bitrate: Math.min(8000000, Math.max(1300000, width * height * 4)),
    framerate: fps,
    latencyMode: 'realtime',
  });
  return {
    fps,
    get ready() {
      return error || encoder.encodeQueueSize < 4;
    },
    get failed() {
      return !!error;
    },
    add() {
      if (error) return;
      ctx.drawImage(source, 0, 0, width, height);
      const pixels = ctx.getImageData(0, 0, width, height);
      const frame = new VideoFrame(pixels.data, {
        format: 'RGBA',
        codedWidth: width,
        codedHeight: height,
        timestamp: Math.round((count * 1e6) / fps),
        duration: Math.round(1e6 / fps),
      });
      try {
        encoder.encode(frame, { keyFrame: count % (fps * 2) === 0 });
        count++;
      } catch (e) {
        error = e;
      } finally {
        frame.close();
      }
    },
    async finish() {
      try {
        await encoder.flush();
        if (error || !frames.length) throw new Error('Encoder returned no frames');
        done(webm(frames, width, height, fps));
      } catch {
        done(null);
      } finally {
        if (encoder.state !== 'closed') encoder.close();
      }
    },
  };
}
