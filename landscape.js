// Large scale features come from this same height field in both the renderer and the simulation.
// Heights and distances are in meters. Tile and decoration choices do not depend on visit order.
import * as T from './vendor/three.module.min.js';

const { sin, cos, min, max, abs, floor, sqrt, hypot } = Math;
const sat = (x) => min(1, max(0, x)),
  mix = (a, b, t) => a + (b - a) * t;
function s(lo, hi, x) {
  const t = sat((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}
function random(seed) {
  let u = seed | 0;
  return () => {
    u = (Math.imul(u, 1664525) + 1013904223) | 0;
    return (u >>> 0) / 4294967296;
  };
}
const field = Float32Array.from({ length: 65536 }, random(987654));
function n(x, y, mask = 255) {
  let i = floor(x),
    j = floor(y);
  x -= i;
  y -= j;
  x *= x * (3 - 2 * x);
  y *= y * (3 - 2 * y);
  let p = i & mask,
    q = (i + 1) & mask,
    a = (j & mask) << 8,
    b = ((j + 1) & mask) << 8;
  return mix(mix(field[a + p], field[a + q], x), mix(field[b + p], field[b + q], x), y) - 0.5;
}
export function courseX(z, c) {
  const a = -z - 420,
    b = (c.seed | 0) * 0.371;
  return a <= 0 ? 0 : s(0, 320, a) * (55 * sin(0.0042 * a + b) + 29 * sin(0.0075 * a + b * 0.5));
}
const dry = [false, false, false, true, false, true, true, true, true, false, true, false, true, true];
export function water(x, z, t, c) {
  let surf = c.mode === 9 || !dry[c.world] ? 0 : -1000;
  if (c.edits)
    for (const e of c.edits) {
      if (e.kind === 'pool' && (x - e.x) ** 2 + (z - e.z) ** 2 <= e.radius ** 2) surf = max(surf, e.height ?? 0);
    }
  return surf === -1000
    ? surf
    : surf +
        (0.072 * sin(0.39 * z - 0.28 * x + 1.6 * t) + 0.042 * sin(0.62 * x + 0.35 * z + 1.9 * t)) *
          (c.weather === 4 ? 2.6 : c.weather === 2 ? 1.9 : 1);
}
export function material(x, z, c) {
  if ((c.mode === 5 || c.mode === 7) && abs(x) < 85 && z > -310)
    return [
      'concrete',
      'grass',
      'metal',
      'sand',
      'asphalt',
      'metal',
      'ice',
      'asphalt',
      'rock',
      'mud',
      'rock',
      'rock',
      'concrete',
      'rock',
    ][c.world];
  const y = ground(x, z, c);
  if (c.weather === 5 || c.weather === 6 || (c.world === 1 && y > 83) || (c.world === 6 && y > 4)) return 'snow';
  if (c.world === 6) return 'ice';
  if (c.world === 7) return 'asphalt';
  if (c.world === 12 || c.world === 8) return 'concrete';
  if (c.world === 5) return 'metal';
  if (c.world === 3 || (c.world === 2 && y < 8) || (c.world === 0 && y < 5)) return 'sand';
  if (c.world === 4 || c.world === 9 || (c.world === 1 && y < 52) || c.world === 2 || (c.world === 0 && y < 15))
    return c.weather === 3 || c.weather === 4 ? 'mud' : 'grass';
  return 'rock';
}
// Lot extents include a safety margin for the capsule radius. The lot underneath
// the capsule is the only building that can overlap its swept side contacts.
export function buildingAt(x, z, c) {
  const w = c.world;
  if (w !== 5 && w !== 7 && w !== 12) return null;
  const i = floor(x / 64),
    j = floor(z / 64);
  const rng = random(Math.imul(i + 17, 171189067) ^ Math.imul(j + 81, 147600113) ^ (c.seed | 0));
  const px = i * 64 + 30 + rng() * 4,
    pz = j * 64 + 30 + rng() * 4;
  if (abs(px - courseX(pz, c)) < 117 || rng() < (w === 7 ? 0.13 : 0.42)) return null;
  const height = (w === 7 ? 270 : w === 12 ? 100 : 77) * (0.1 + 0.9 * rng() ** 1.6);
  const base = ground(px, pz, c);
  return {
    x: px,
    y: base + height * 0.5 - 3,
    z: pz,
    w: 26 + rng() * 27,
    h: height + 6,
    d: 32 + rng() * 18,
    active: true,
    kind: 'tower',
    mat: 'concrete',
    tint: 0.54 + rng() * 0.73,
    spire: rng() < 0.46,
  };
}
function terrace(a, step, width) {
  const p = a / step,
    l = floor(p);
  return step * (l + s(0.5 - width, 0.5 + width, p - l));
}
export function ground(x, z, c) {
  const w = c.world,
    x0 = courseX(z, c),
    d = x - x0,
    u = abs(d);
  const seed = (c.seed | 0) * 0.045;
  const a = x * 0.006 + seed,
    b = z * 0.006 - seed * 0.7;
  const large = n(a * 0.46 + 7, b * 0.46),
    mid = n(a, b),
    fine = n(a * 3.1, b * 3.1),
    grit = n(a * 8.1, b * 8.1);
  const bed = mid * 23 + fine * 6 + grit * 1.3;
  const hills = large * 0.57 + mid * 0.29 + fine * 0.1 + grit * 0.04;
  const wiggle = 40 * sin(z * 0.007) + 28 * sin(z * 0.019 + 4) + 76 * n(seed, b * 0.8 + 12);
  const shore = abs(d - wiggle) + bed * 1.6;
  const inland = u + 110 * large + 55 * mid + 12 * fine;
  const wall = inland + 50 * sin(z * 0.014 + seed);
  let h = 0;
  if (w === 0 || w === 9 || w === 11) {
    // River, alluvium, a broken lower sandstone shelf, and the higher cap rock.
    const falls = w === 9;
    const line = falls ? 102 : 58 + 26 * sin(z * 0.011 + 1.3);
    const basin = mix(-15 + bed * 0.28, 11 + bed * 0.52, s(line - 32, line + 38, shore));
    const faults = 26 * fine + 12 * grit + 5 * n(a * 21, b * 21);
    const shelf = wall - 155 + bed * 0.67 + faults;
    const ridge = wall - 310 + bed * 0.86 + faults * 1.52;
    const cliff = max(0, 43 + mid * 34 + fine * 9 + grit * 5 + 23 * sin(z * 0.014 + 1.2));
    const layer = s(-61, 1, shelf) * 0.29 + s(-1, 9, shelf) * 0.58 + 0.13 * s(15, 72, shelf);
    const high = 118 + 66 * sin(z * 0.008 - 2.6) + 90 * large + 43 * mid;
    const top = s(-28, 9, ridge) * 0.15 + s(8, 23, ridge) * 0.72 + s(30, 140, ridge) * 0.13;
    const mesa = (28 + cliff) * layer + max(35, high) * top;
    const peaks = max(0, abs(large) * 660 + mid * 118 + grit * 20) * s(380, 1100, u);
    const dunes = 3 + bed + 4 * cos(z * 0.02 + d * 0.02);
    const crags = max(0, 1 - abs(fine + 0.26 * grit) * 2.66);
    const geology = mesa + peaks + dunes + (crags * 13 + grit * 4) * s(56, 180, u);
    h = mix(basin, 0.6 * geology + 0.4 * terrace(geology, 13, 0.08), s(falls ? 110 : 66, falls ? 177 : 138, u));
    if (w === 11) h = h * 1.25 - 4;
    if (falls) {
      const j = Math.round((z - 16) / 256),
        d0 = j % 2 === 0 ? 1 : -1;
      const zs = j * 256 + 16 + sin(j * 2) * 67;
      const cliffDist = (x - courseX(zs, c)) * d0;
      const lip = s(102, 117, cliffDist) * (1 - s(145, 227, cliffDist)) * (1 - s(21, 76, abs(z - zs)));
      h = max(h, mix(-18, 64 + 18 * sin(zs * 0.003) + bed * 0.26, lip));
    }
  } else if (w === 1 || w === 6) {
    const glacier = w === 6;
    const peaks = (1 - abs(large) * 1.63) * 356 + 130 * mid + 74 * fine + 25 * grit;
    const valley = glacier
      ? 1.1 + 0.3 * sin(a * 3 + b * 4) + mid * 1.8
      : 21 + bed * 0.8 + 20 * sin(b * 0.7) + large * 42;
    h = valley + s(65, 460, inland) * max(20, peaks) + s(285, 1030, u) * max(0, 250 + 390 * hills);
  } else if (w === 2) {
    const island = mid * 0.58 + large * 0.32 + fine * 0.1;
    h = -15 + island * 24 + s(0.006, 0.16, island) * 23 + s(0.13, 0.37, island) * 94 + grit * 2;
    h = mix(-13 + bed * 0.24, h, s(68, 144, u));
  } else if (w === 3) {
    h =
      19 +
      large * 51 +
      mid * 13 +
      fine * 3.4 +
      grit +
      12 * (1 - abs(sin(0.03 * x + 0.02 * z + mid * 2))) +
      s(180, 900, u) * max(0, 143 + 490 * hills);
  } else if (w === 4) {
    h = 14 + mid * 28 + fine * 6 + grit + 47 * large + s(60, 520, u) * (165 + 348 * hills);
  } else if (w === 8) {
    const benches = s(67, 500, inland);
    const y = 11 + (12 * mid + large * 26 + fine * 3) + (190 + 190 * hills) * benches;
    h = 0.16 * y + 0.84 * terrace(y, 19, 0.133);
  } else if (w === 10) {
    const m = large * 57 + mid * 18 + fine * 6 + grit * 2;
    h = 15 + m * 0.66 + s(78, 464, inland) * max(60, 234 + 525 * hills);
    const lava = abs(d - 52 * sin(0.011 * z + seed) - 23 * sin(0.023 * z) - mid * 46);
    h = mix(0.92 + bed * 0.12, h, s(13 + fine * 17, 31 + grit * 12, lava));
  } else if (w === 13) {
    const crater = abs(n(a * 0.45 - 8, b * 0.45) - 0.15);
    h =
      27 +
      bed * 0.46 +
      49 * large +
      9 * s(0.14, 0.012, crater) -
      21 * s(0.043, 0.008, crater) +
      s(145, 980, inland) * (155 + 343 * hills);
  } else {
    h = w === 12 ? 8 : 3;
    if (w === 5) h += s(115, 800, u) * max(12, 150 + 445 * hills);
  }
  if (c.mode === 2) {
    const zone = 1 - s(0, 47, max(abs(z + 365) - 39, abs(x) - 60));
    h = mix(h, min(h, 17 + mid * 3), zone);
  }
  if (c.mode === 9) h = mix(-14 + bed * 0.15, h, s(112, 190, u));
  // Keep the lip and launch pad clear even with a sharply eroded seed.
  const start = 1 - s(0, 20, max(-z - 8 + max(0, abs(x) - 8) * 0.36, abs(x) - 19, z - 32));
  if (start > 0) h = mix(h, 63, start);
  if (c.mode === 5 || c.mode === 7) h = mix(h, 63, 1 - s(0, 42, max(-z - 308, abs(x) - 85, z - 61)));
  if (c.edits)
    for (const e of c.edits) {
      if (e.kind !== 'hill' && e.kind !== 'pool') continue;
      const r = ((x - e.x) ** 2 + (z - e.z) ** 2) / e.radius ** 2;
      if (r < 1)
        h =
          e.kind === 'hill'
            ? h + (e.height ?? 12) * (1 - s(0, 1, r))
            : mix(h, (e.height ?? 0) - 6, 1 - s(0.69, 1, r));
    }
  return h;
}

// A seamless noise atlas with independent spectral bands, shared by rock, clouds and waves.
const atlases = [];
function noiseAtlas(q) {
  const size = q < 1 ? 128 : q < 3 ? 256 : 512;
  if (atlases[size]) return atlases[size];
  const data = new Uint8Array(size * size * 4);
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let u = x / size,
        v = y / size;
      let l = n(u * 4, v * 4, 3),
        m = n(8 * u, 8 * v, 7),
        h = n(u * 16, v * 16, 15),
        f = n(32 * u, 32 * v, 31);
      let g = n(64 * u, 64 * v, 63),
        d = n(128 * u, 128 * v, 127),
        p = n(u * 256, v * 256, 255);
      data[i++] = 255 * sat(0.5 + l * 0.63 + m * 0.37 + h * 0.2 + f * 0.11 + g * 0.06 + d * 0.03 + p * 0.022);
      data[i++] = 255 * sat(0.5 + f * 0.58 + g * 0.37 + d * 0.23 + p * 0.12);
      data[i++] = 255 * sat(0.5 + g * 0.27 + d * 0.45 + p * 0.46);
      data[i++] = 255 * sat(0.5 + h * 0.65 + f * 0.35 + g * 0.17 + d * 0.09);
    }
  const a = new T.DataTexture(data, size, size);
  a.generateMipmaps = true;
  a.minFilter = T.LinearMipmapLinearFilter;
  a.magFilter = T.LinearFilter;
  a.wrapS = a.wrapT = T.RepeatWrapping;
  a.needsUpdate = true;
  return (atlases[size] = a);
}
// Distance from the two closest stratum cells provides a tileable fissure map.
// Stored gradients drive the detail normals, sparing the GPU neighborhood searches.
const stones = {};
function stoneAtlas(q) {
  const size = q === 0 ? 128 : q < 3 ? 256 : 512;
  if (stones[size]) return stones[size];
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k++) {
      const x = i / size,
        y = j / size;
      const detail = n(x * 64, y * 64, 63) * 0.18 + n(x * 128, y * 128, 127) * 0.076;
      const u = x * 8 + n(x * 16, y * 16, 15) * 0.21 + detail,
        v = y * 8 + n(y * 16, x * 16, 15) * 0.19 + detail * 0.47;
      let first = 9,
        second = 9;
      for (let b = floor(v) - 1; b <= floor(v) + 1; b++)
        for (let a = floor(u) - 1; a <= floor(u) + 1; a++) {
          const t = (a & 7) + (b & 7) * 8;
          const dx = u - a - field[t] * 0.82 - 0.09,
            dy = v - b - field[t + 539] * 0.82 - 0.09;
          const d = dx * dx + dy * dy;
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) second = d;
        }
      const gap = sqrt(second) - sqrt(first);
      const seam = s(0.003, 0.071, gap);
      height[k] = 0.24 * gap + 0.13 * seam + 0.26 * s(0.0, 0.15, gap) + detail * 0.89;
      data[k * 4 + 2] = sat(0.44 + 0.38 * seam + gap * 0.21 + detail) * 255;
      data[k * 4 + 3] = sat(0.48 + 0.66 * n(256 * x, 256 * y, 255) + 0.44 * n(128 * x, 128 * y, 127)) * 255;
    }
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k++) {
      data[k * 4] = sat(0.5 + (height[k] - height[j * size + ((i + 1) % size)])) * 255;
      data[k * 4 + 1] = sat(0.5 + (height[k] - height[((j + 1) % size) * size + i])) * 255;
    }
  const map = new T.DataTexture(data, size, size);
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 2;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.needsUpdate = true;
  return (stones[size] = map);
}
const palettes = [
  [0x944126, 0xdf915a, 0x7c8139],
  [0x74747a, 0xb6b7b2, 0x647c46],
  [0x635947, 0xb4aa84, 0x499947],
  [0xc96b38, 0xe6ae60, 0xf6bf7b],
  [0x695547, 0x80735f, 0x577734],
  [0x62636a, 0x9a7e6b, 0x63676c],
  [0x7091aa, 0xabc6dd, 0x92d3ef],
  [0x404653, 0x6f7482, 0x383b44],
  [0x8c7c6d, 0xc9c3b4, 0xb09d81],
  [0x5d5c4f, 0x918679, 0x63973d],
  [0x3b2d35, 0x744d42, 0x403637],
  [0x394059, 0x557186, 0x386463],
  [0x8e9fa7, 0xd2e1e9, 0xa2b5be],
  [0x696976, 0xa6a4a0, 0x959399],
];
const common = `
uniform sampler2D atlas;
uniform float seconds, day, cloud, haze, storm;
uniform vec3 topSky, horizon, sunDir, solar, atmosphericFade;
uniform float world;
`;
const end = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
}
`;
const skyVert = `
varying vec3 ray;
void main(){
 ray=position;
 vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);
 gl_Position=p.xyww;
}`;
const skyFrag =
  common +
  `
varying vec3 ray;
void main(){
 vec3 v=normalize(ray);
 float h=max(v.y,0.0);
 float sr=max(dot(v,sunDir),0.);
 vec3 sky=mix(horizon,topSky,1.-exp(-4.1*h));
 float glow=.065*pow(sr,5.)+.16*pow(sr,36.)+.96*pow(sr,360.);
 sky+=solar*(glow+11.*smoothstep(.99962,.99986,sr))*(1.-cloud*.81);
 if(day<.32||world==13.){
    vec3 p=fract(floor(v*458.)*.1031);
    p+=dot(p,p.yzx+33.33);
    float stars=fract((p.x+p.y)*p.z);
    sky+=vec3(1.)*smoothstep(.995,1.,stars)*smoothstep(.0,.17,h)*.86;
 }
 if(world==13.){
    vec3 dir=normalize(vec3(.39,.27,-1.));
    float r=length(v-dir);
    vec3 planet=mix(vec3(.026,.165,.53),vec3(1.),smoothstep(.43,.71,texture2D(atlas,v.xy*5.).r));
    sky=mix(sky,planet*(.56+dot(v-dir,sunDir)*6.),1.-smoothstep(.085,.086,r));
    sky+=vec3(.08,.37,.8)*pow(1.-min(1.,abs(r-.085)*30.),6.);
 }else if(world!=11.){
    // Two drifting cloud strata. Finite difference along the sunlight lends volume to cloud banks.
    vec2 uv=v.xz/(.075+h)*.157;
    uv+=vec2(.0016,.0003)*seconds;
    vec4 c0=texture2D(atlas,uv);
    vec4 wisp=texture2D(atlas,uv*1.87);
    float bank=c0.r*.79+c0.a*.22+wisp.g*.07;
    float face=texture2D(atlas,uv+sunDir.xz*.037).r;
    float opacity=smoothstep(.538-cloud*.52,.764-cloud*.44,bank)*smoothstep(.006,.105,h);
    vec3 vapor=mix(horizon*.67,vec3(1.1,1.25,1.35)*solar,clamp(.37+1.4*(bank-face)-cloud*.56,0.,1.));
    vapor*=1.+.43*(wisp.r-.5)+cloud*(.73*(face-bank)+.47*(c0.a-.5)-.22);
    sky=mix(sky,vapor+solar*.35*pow(sr,4.),opacity);
    sky+=vec3(1.,.96,.92)*storm*(.26+bank*.66);
    float angle=atan(v.z,v.x);
    vec4 peaks=texture2D(atlas,vec2(angle*.62,.1));
    float silhouette=(peaks.r*.74+peaks.a*.22+peaks.b*.04)*.19-.033;
    float ridge=1.-smoothstep(silhouette-.002,silhouette+.001,h);
    sky=mix(sky,horizon*.78,ridge*.7);
 }
 float falloff=smoothstep(-.01,.124+cloud*.28,h);
 gl_FragColor=vec4(mix(atmosphericFade,sky,world==11.?0.:falloff),1.);
 #include <colorspace_fragment>
}`;
// Shader chunks of Lambert retain the engine's dynamic shadow and fog passes.
// Object-space mapping avoids steep-face UV stretch and seams at terrain tile boundaries.
const rock =
  common +
  `
uniform vec3 baseRock, capRock, soil;
uniform sampler2D fissures, groundShade, terrainLight;
uniform vec2 center;
uniform float snowing, rain;
varying vec3 site;
varying vec2 relief;
`;
const strata = `
 vec3 p=site;
 float slope=normalize(vNormal*mat3(viewMatrix)).y;
 vec3 weights=abs(normalize(vNormal*mat3(viewMatrix)));
 weights*=weights; weights/=dot(weights,vec3(1.));
 vec4 broad=texture2D(atlas,p.xz*.0031);
 vec4 detail=texture2D(atlas,(p.xz+vec2(p.y*.68,p.y*.47))*.0201);
 float bed=p.y+2.3*sin(.026*p.z+.018*p.x)+broad.r*5.2+detail.r*.72+detail.g*.18;
 vec2 wall=vec2(p.x+p.z*.86,bed)+(detail.ra-.5)*.84;
 vec4 cracks=texture2D(fissures,wall*vec2(.012,.021));
 vec4 ledge=texture2D(fissures,vec2(wall.y*.011,wall.x*.019));
 vec4 erosion=texture2D(fissures,(p.xz+p.y*.38)*.17);
 vec4 gritMap=texture2D(fissures,wall*vec2(.52,.89));
 float undercut=smoothstep(.02,.52,1.-slope);
 float crevice=mix(.795+.13*erosion.b,min(cracks.b,ledge.b),undercut);
 if(world==6.||world==1.||world==13.)crevice=mix(.83,crevice,.45);
 vec4 wallx=texture2D(atlas,vec2(p.z*.008,bed*.092));
 vec4 wallz=texture2D(atlas,vec2(p.x*.008,bed*.092));
 vec4 band=weights.x*wallx+weights.z*wallz+weights.y*detail;
 float ochre=clamp(band.r*.92+.18*sin(bed*.242)+.12*sin(bed*.73)+.19*(broad.g-.5),0.,1.);
 float parting=smoothstep(.46,.93,cos(bed*1.32+detail.a*2.))*smoothstep(.45,.95,band.a);
 vec3 stone=mix(baseRock,capRock,ochre);
 float cliffPatch=texture2D(atlas,wall*vec2(.006,.0019)).r;
 stone*=.57+.84*cliffPatch+.35*(broad.a-.5);
 stone*=.86+.26*band.a-.27*parting;
 float lowSite=world==0.?1.-smoothstep(13.,32.,p.y+broad.a*12.):1.;
 float flatLand=smoothstep(.55,.91,slope+detail.r*.22-.12);
 float growth=flatLand*lowSite;
 vec3 floorAlbedo=soil*mix(.6,1.37,broad.r);
 if(world==0.||world==2.)floorAlbedo=mix(vec3(.81,.57,.29),floorAlbedo,smoothstep(3.,8.,p.y+detail.a*3.));
 if(world==3.)floorAlbedo*=.96+.075*sin(p.x*4.+p.z*2.6+detail.r*9.);
 vec3 albedo=mix(stone,floorAlbedo,growth);
 if(world==12.||world==7.||world==5.){
    vec2 joints=abs(fract(p.xz/9.)-.5);
    float definition=1.-smoothstep(1.,7.,length(fwidth(p.xz)));
    float grid=smoothstep(.48,.499,max(joints.x,joints.y))*definition;
    albedo*=1.-.57*grid;
    if(world==12.){
      totalEmissiveRadiance+=vec3(.09,.83,1.5)*grid;
      albedo*=.89+.24*step(.5,fract(p.x/36.));
    }else if(world==7.){
      float road=abs(fract(p.x/36.)-.5);
      float dash=step(.44,fract(p.z*.075))*step(.459,abs(fract(p.x/6.)-.5));
      float stripe=step(.438,road)*step(road,.459);
      albedo=mix(albedo,vec3(.69),dash*definition);
      albedo=mix(albedo,vec3(1.,.62,.05),stripe*definition);
    }else{
      float line=step(.437,abs(fract(p.x/18.)-.5));
      albedo=mix(albedo,vec3(.88,.4,.016),line*step(.42,fract(p.z*.5+p.x*.31))*definition);
    }
 }
 if(world==1.||world==6.||snowing>.5){
    float snowline=world==6.?4.:snowing>.5?-120.:95.;
    float blanket=smoothstep(snowline-6.,snowline+12.,p.y+(detail.r-.5)*23.+(broad.r-.5)*37.)*smoothstep(.44,.8,slope+band.a*.19);
    albedo=mix(albedo,vec3(.83,.92,1.),blanket);
 }
 if(world==10.){
   vec4 lavaFlow=texture2D(atlas,p.xz*.025+vec2(0.,seconds*.009));
   float lava=(1.-smoothstep(4.,8.,p.y+detail.r*3.))*smoothstep(.03,.19,abs(.46-lavaFlow.a));
   totalEmissiveRadiance+=lava*mix(vec3(3.,.06,.002),vec3(7.,1.6,.035),smoothstep(.22,.72,lavaFlow.r));
   totalEmissiveRadiance+=vec3(.43,.026,.003)*(1.-smoothstep(4.,17.,p.y));
 }
 if(world==11.)totalEmissiveRadiance+=vec3(.04,1.,1.6)*pow(max(0.,band.a-.65)*3.0,3.);
 float ao=mix(.51,1.,relief.x);
 vec2 shadeUV=fract(p.xz/1280.+.5);
 float shade=texture2D(groundShade,shadeUV).r*(1.-smoothstep(355.,562.,distance(p.xz,center)));
 ao*=1.-.64*shade;
 ao*=1.-texture2D(terrainLight,shadeUV).r*(1.-smoothstep(310.,525.,distance(p.xz,center)));
 ao*=clamp((crevice-.34)*1.83,.28,1.14);
 ao*=.76+.49*erosion.a+.52*(gritMap.a-.5);
 ao*=mix(.79,1.2,relief.y);
 albedo*=ao*(.52+.42*detail.r+.28*band.g+.27*band.b)*(1.-.25*rain);
 diffuseColor.rgb=albedo;
`;
function rockMaterial(uniforms) {
  const mat = new T.MeshLambertMaterial();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'varying vec3 site; varying vec2 relief;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsite=position; relief=uv;');
    shader.fragmentShader =
      rock +
      shader.fragmentShader.replace('#include <map_fragment>', strata).replace(
        '#include <normal_fragment_maps>',
        `
      vec2 faceBump=cracks.rg-.5+(ledge.gr-.5)*.63;
      vec3 grit=vec3(band.g,detail.b,band.b)-.5;
      vec3 bump=mix(vec3(erosion.r-.5,0.,erosion.g-.5),vec3(faceBump.x,faceBump.y,faceBump.x),undercut);
      vec3 facet=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      normal=normalize(mix(normal,facet,.25*undercut)+mat3(viewMatrix)*(grit*.65+bump*.97));
    `,
      );
  };
  return mat;
}
const waterVert =
  common +
  `
 varying vec3 wp;
 varying float depth;
 void main(){
    wp=position;
    float tileJoin=1.-smoothstep(.42,.48,max(abs(fract(wp.x/256.+.5)-.5),abs(fract(wp.z/256.+.5)-.5)));
    wp.y+=(.072*sin(.39*wp.z-.28*wp.x+1.6*seconds)+.042*sin(.62*wp.x+.35*wp.z+1.9*seconds))*haze*tileJoin;
    depth=uv.x;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
 }`;
const waterFrag =
  common +
  `
varying vec3 wp;
varying float depth;
uniform float ripple, mist;
uniform vec3 fogTint;
uniform sampler2D skyline;
uniform float mirrors;
uniform vec3 baseRock, soil;
float hitRidge(vec3 pos){
  return texture2D(skyline,fract(pos.xz/1280.+.5)).r*510.-pos.y-32.;
}
void main(){
 vec3 v=cameraPosition-wp;
 float d=length(v);
 v=normalize(v);
 vec4 t0=texture2D(atlas,wp.xz*.008+vec2(.007,-.0017)*seconds);
 vec4 t1=texture2D(atlas,wp.zx*.026+vec2(.006,-.008)*seconds);
 vec2 waves=t0.ga-.5+(t1.ar-.5)*ripple+.38*(texture2D(atlas,wp.xz*vec2(.074,.18)+seconds*.03).ag-.5);
 vec3 normal=normalize(vec3(waves.x*.16,1.,waves.y*.17)*vec3(haze,1.,haze));
 float f=pow(1.-max(dot(normal,v),0.),3.7);
 vec3 rv=reflect(-v,normal);
 float glare=max(0.,dot(sunDir,rv));
 vec3 reflectSky=mix(horizon,topSky,1.-exp(-3.*max(rv.y,0.)));
 vec3 deep=world==2.?vec3(.002,.22,.26):vec3(.002,.108,.146);
 vec3 lake=mix(vec3(.025,.34,.27),deep,smoothstep(0.,12.,depth+waves.x*1.65))*day;
 vec2 rippled=wp.xz*vec2(.12,.29)+seconds*vec2(.015,.029);
 float groove=texture2D(atlas,rippled+waves*.06).g;
 float glint=pow(smoothstep(.51,.73,groove),4.)*smoothstep(.11,.6,t0.a);
 if(mirrors>.5){
    float hit=max(hitRidge(wp+rv*32.),max(hitRidge(wp+rv*78.),hitRidge(wp+rv*151.)));
    if(mirrors>1.5)hit=max(hit,max(hitRidge(wp+rv*13.),hitRidge(wp+rv*244.)));
    float land=smoothstep(-8.,14.,hit+(groove-.5)*24.);
    vec3 tint=mix(soil*.73,baseRock,smoothstep(2.,39.,hit));
    reflectSky=mix(reflectSky,tint*day,land*(1.-smoothstep(215.,560.,d)));
 }
 vec3 water=mix(lake*(.82+.36*t0.r),reflectSky*.77,.086+f*.65);
 water+=solar*(glint*(.04+.13*max(0.,v.y))+.021*(groove-.5));
 water+=solar*(.2*pow(glare,32.)+6.*pow(glare,470.));
 float foam=(1.-smoothstep(.15,1.74,depth+1.5*waves.y))*.52;
 water+=vec3(foam*day*smoothstep(.32,.65,t1.g));
 water=mix(water,fogTint,1.-exp(-mist*mist*d*d));
 gl_FragColor=vec4(water,1.);
`;

const TILE = 256;
function tileMesh(cx, cz, segments, c, geology, liquid) {
  const N = segments + 1,
    F = N + 2,
    step = TILE / segments;
  const x0 = (cx - 0.5) * TILE,
    z0 = (cz - 0.5) * TILE;
  const y = new Float32Array(F * F);
  for (let j = 0, k = 0; j < F; j++)
    for (let i = 0; i < F; i++, k++) y[k] = ground(x0 + (i - 1) * step, z0 + (j - 1) * step, c);
  if (
    abs(cx - Math.round(liquid.uniforms.center.value.x / TILE)) < 3 &&
    abs(cz - Math.round(liquid.uniforms.center.value.y / TILE)) < 3
  ) {
    const tex = liquid.uniforms.skyline.value;
    const sx = ((((cx + 2) % 5) + 5) % 5) * 32,
      sz = ((((cz + 2) % 5) + 5) % 5) * 32;
    for (let j = 0; j < 32; j++)
      for (let i = 0; i < 32; i++) {
        const u = 1 + Math.round(((i + 0.5) * segments) / 32),
          v = 1 + Math.round(((j + 0.5) * segments) / 32);
        tex.image.data[(sz + j) * 160 + sx + i] = sat((y[u + F * v] + 32) / 510) * 255;
      }
    tex.needsUpdate = true;
  }
  const pos = new Float32Array(F * F * 3),
    uv = new Float32Array(F * F * 2),
    normal = new Float32Array(F * F * 3);
  const idx = new Uint16Array((F - 1) * (F - 1) * 6);
  let wet = false;
  const ocean = c.mode === 9 || !dry[c.world];
  const pools =
    c.edits?.filter(
      (e) => e.kind === 'pool' && abs(e.x - TILE * cx) < 128 + e.radius && abs(e.z - TILE * cz) < 128 + e.radius,
    ) || [];
  const surface = ocean || pools.length ? new Float32Array(N * N * 3) : null;
  const depths = surface && new Float32Array(N * N * 2);
  for (let j = 0, k = 0, l = 0; j < F; j++)
    for (let i = 0; i < F; i++, k++) {
      const u = min(N, max(1, i)),
        v = min(N, max(1, j)),
        b = u + v * F;
      const x = x0 + (u - 1) * step,
        z = z0 + (v - 1) * step,
        alt = y[b],
        skirt = b !== k;
      pos[k * 3] = x;
      pos[k * 3 + 1] = alt - (skirt ? step * 5 : 0);
      pos[k * 3 + 2] = z;
      const dx = y[b - 1] - y[b + 1],
        dz = y[b - F] - y[b + F],
        ilen = 1 / sqrt(dx * dx + dz * dz + step * step * 4);
      normal[k * 3] = dx * ilen;
      normal[k * 3 + 1] = step * 2 * ilen;
      normal[k * 3 + 2] = dz * ilen;
      const concavity = (y[b - 1] + y[b + 1] + y[b - F] + y[b + F] - 4 * alt) / step;
      uv[k * 2] = sat(0.94 - concavity * 0.23);
      uv[k * 2 + 1] = sat(0.54 + (dx * 0.86 - dz * 0.3) * ilen * 0.61);
      if (i < F - 1 && j < F - 1) {
        idx[l++] = k;
        idx[l++] = k + F;
        idx[l++] = k + 1;
        idx[l++] = k + 1;
        idx[l++] = k + F;
        idx[l++] = k + F + 1;
      }
      if (surface && !skirt) {
        const m = (v - 1) * N + u - 1;
        let sea = ocean ? 0 : -1000;
        for (const p of pools) if ((x - p.x) ** 2 + (z - p.z) ** 2 <= p.radius ** 2) sea = max(sea, p.height ?? 0);
        surface[3 * m] = x;
        surface[3 * m + 1] = sea;
        surface[3 * m + 2] = z;
        depths[2 * m] = sea - alt;
        if (sea - alt > -0.3) wet = true;
      }
    }
  const mesh = (position, coords, norm, indices, material) => {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(position, 3));
    geo.setAttribute('uv', new T.BufferAttribute(coords, 2));
    if (norm) geo.setAttribute('normal', new T.BufferAttribute(norm, 3));
    geo.setIndex(new T.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    return new T.Mesh(geo, material);
  };
  const chunk = mesh(pos, uv, normal, idx, geology);
  chunk.receiveShadow = c.shadow > 0;
  if (wet) {
    const liquidIndex = [];
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const m = j * N + i;
        const hi = max(depths[m * 2], depths[(m + 1) * 2], depths[(m + N) * 2], depths[(m + N + 1) * 2]);
        const lo = min(
          surface[3 * m + 1],
          surface[3 * (m + 1) + 1],
          surface[3 * (m + N) + 1],
          surface[3 * (m + N + 1) + 1],
        );
        if (hi > -0.6 && lo > -999) liquidIndex.push(m, m + N, m + 1, m + 1, m + N, m + N + 1);
      }
    if (liquidIndex.length) chunk.add(mesh(surface, depths, null, Uint16Array.from(liquidIndex), liquid));
  }
  return chunk;
}

// A single instanced mesh for the needles and trunk. Lower whorls have a wider, darker skirt.
function pine(snow, low) {
  const pos = [],
    col = [],
    rng = random(197);
  function crown(level, h, r, branches, palette) {
    const points = [];
    for (let k = 0; k < branches; k++) {
      const a = (k * Math.PI * 2) / branches + level * 4,
        radius = r * (0.73 + 0.42 * rng());
      points.push([cos(a) * radius, level + (0.45 - rng()) * r * 0.83, sin(a) * radius]);
    }
    for (let k = 0; k < branches; k++) {
      const p = points[k],
        q = points[(k + 1) % branches];
      const color = new T.Color(palette).multiplyScalar(0.7 + rng() * 0.55);
      pos.push(...q, ...p, 0.005, level + h, 0.003);
      for (let i = 0; i < 3; i++)
        col.push(
          ...color
            .clone()
            .multiplyScalar(i === 2 ? 1.7 : 0.76)
            .toArray(),
        );
    }
  }
  if (!low) crown(-0.11, 0.93, 0.029, 5, 0x644c37);
  for (let k = 0; k < 5; k += low ? 2 : 1)
    crown(
      0.11 + k * 0.156,
      0.39 - 0.024 * k,
      0.223 - 0.029 * k,
      low ? 5 : 8,
      snow ? 0xcddfe0 : [0x184140, 0x255047, 0x325d49, 0x427054, 0x54754b][k],
    );
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function palm(low) {
  const pos = [],
    col = [],
    rng = random(726);
  function triangle(a, b, c, tint, light) {
    pos.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++)
      col.push(...new T.Color(tint).multiplyScalar(light * (k === 1 ? 1.21 : 0.84)).toArray());
  }
  const sides = low ? 3 : 5;
  for (let i = 0; i < sides; i++) {
    const end = (k, t) => [
      0.14 * t + cos((2 * Math.PI * k) / sides) * (0.037 - 0.022 * t),
      t - 0.08,
      sin((2 * Math.PI * k) / sides) * (0.037 - 0.022 * t),
    ];
    const a = end(i, 0),
      b = end(i + 1, 0),
      c = end(i, 1),
      d = end(i + 1, 1);
    triangle(a, c, b, 0x775b39, 0.91);
    triangle(c, d, b, 0x836442, 1);
  }
  for (let i = 0; i < (low ? 8 : 12); i++) {
    const theta = i * 2.4,
      dx = cos(theta),
      dz = sin(theta);
    const r = 0.25 + 0.19 * rng(),
      lift = 0.09 + 0.18 * rng(),
      droop = rng() * 0.24;
    const leaf = (f, t) => [
      0.14 + f * r * dx - dz * t,
      0.91 + sin(f * 2.6) * lift - f * droop,
      f * r * dz + dx * t,
    ];
    const base = leaf(0, 0),
      tip = leaf(1, 0),
      l = leaf(0.57, -0.069),
      b = leaf(0.57, 0.069);
    const green = [0x397537, 0x548637, 0x849d44][i % 3];
    if (low) {
      triangle(base, l, b, green, 0.92);
      triangle(l, tip, b, green, 0.84);
    } else {
      const spine = leaf(0.57, 0);
      spine[1] += 0.05;
      triangle(base, l, spine, green, 0.88);
      triangle(base, spine, b, green, 1.11);
      triangle(l, tip, spine, green, 0.82);
      triangle(spine, tip, b, green, 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
function facades(w) {
  const material = new T.MeshLambertMaterial({ color: 0xffffff });
  const exterior =
    w === 5
      ? `
       float rib=abs(fract((building.x+building.z)*.38)-.5);
       float wall=fract(building.y/17.);
       float sign=step(.49,fract((building.x+building.z+building.y)*.24));
       vec3 steel=vec3(.24,.18,.139)*(.76+.42*rib);
       diffuseColor.rgb*=mix(steel,vec3(.8,.31,.027)*sign,step(.79,wall));
       totalEmissiveRadiance+=vec3(.81,.32,.043)*step(.41,wall)*step(wall,.46);
   `
      : w === 12
        ? `
       vec2 panel=abs(fract(vec2(building.x+building.z,building.y)*.08333)-.5);
       float groove=smoothstep(.458,.49,max(panel.x,panel.y));
       float glass=smoothstep(.15,.35,panel.y);
       diffuseColor.rgb*=mix(vec3(.037,.081,.142),vec3(.84,.91,1.),glass)*(1.-groove);
       totalEmissiveRadiance+=vec3(.1,1.5,2.5)*smoothstep(.43,.5,panel.x)*glass;
       totalEmissiveRadiance+=vec3(.24,.41,.74)*(1.-glass);
   `
        : `
       vec2 t=vec2(building.x+building.z,building.y)/vec2(3.,4.25);
       vec2 uv=fract(t);
       float light=fract(sin(dot(floor(t),vec2(344.31,74.98)))*345.23);
       float pane=step(.11,uv.x)*step(.28,uv.y)*step(uv.y,.91);
       diffuseColor.rgb*=mix(vec3(.53,.58,.64),vec3(.115,.23,.37),pane);
       totalEmissiveRadiance+=pane*step(.93,light)*vec3(.91,.77,.59);
       totalEmissiveRadiance+=step(.93,fract(building.y/31.))*vec3(.05,.2,.34);
   `;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 building;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbuilding=(instanceMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 building;\n' + shader.fragmentShader.replace('#include <map_fragment>', exterior);
  };
  material.customProgramCacheKey = () => 'panes' + w;
  return material;
}
function waterfallArt(uniforms) {
  return new T.ShaderMaterial({
    uniforms,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    vertexShader: `
      varying vec2 site;
      void main(){
        site=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:
      common +
      `
      varying vec2 site;
      void main(){
        vec4 f=texture2D(atlas,vec2(site.x,site.y*.13+seconds*.18));
        float spray=1.-smoothstep(.28,.54,abs(site.x-.5)+f.a*.12-.08);
        gl_FragColor=vec4(day*vec3(.66,.92,.99)*(.76+f.g),spray*(.61+f.g*.29));
      ` +
      end,
  });
}
function decorLayer(c, uniforms) {
  const group = new T.Group(),
    w = c.world,
    Q = c.quality ?? 1;
  const snow = w === 6 || c.weather === 5 || c.weather === 6;
  const structures = w === 7 || w === 5 || w === 12;
  const forests = [0, 1, 2, 4, 6, 9].includes(w);
  const colorful = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  const assets = [];
  const create = (geo, mat, count) => {
    const asset = { geo, mat, count };
    assets.push(asset);
    return asset;
  };
  const tree = (low) => (w === 2 ? palm(low) : pine(snow, low));
  const trees = forests ? create(tree(Q === 0), colorful, 730) : null;
  const distant = forests ? create(tree(true), colorful, 730) : null;
  let rocks;
  if (!structures) {
    const g = new T.DodecahedronGeometry(1, 0);
    const v = g.attributes.position;
    for (let i = 0; i < v.count; i++) {
      let x = v.getX(i),
        y = v.getY(i),
        z = v.getZ(i);
      const off = n(x * 5.19, z * 4.76 + y * 0.73);
      v.setXYZ(i, x * (1 + off * 0.56), y + 0.22 * off, z * (1 + off * 0.88));
    }
    g.computeVertexNormals();
    const rock = rockMaterial(uniforms);
    const before = rock.onBeforeCompile;
    rock.onBeforeCompile = (shader) => {
      before(shader);
      shader.vertexShader = shader.vertexShader.replace(
        'site=position; relief=uv;',
        'site=(instanceMatrix*vec4(position,1.)).xyz; relief=vec2(.91,.44);',
      );
    };
    rock.customProgramCacheKey = () => 'scree';
    rocks = create(g, rock, 220);
  }
  const towers = structures ? create(new T.BoxGeometry(), facades(w), 64) : null;
  const stacks = w === 5 ? create(new T.CylinderGeometry(0.34, 0.5, 1, 10), facades(w), 32) : null;
  const falls = w === 9 ? create(new T.PlaneGeometry(), waterfallArt(uniforms), 8) : null;
  const dummy = new T.Object3D(),
    color = new T.Color();
  const mask = uniforms.groundShade.value.image.data;
  const pieces = new Map(),
    pending = [];
  function add(i, j, close) {
    const region = new T.Group();
    const local = new Map();
    const ix = ((((i + 2) % 5) + 5) % 5) * 128,
      iz = ((((j + 2) % 5) + 5) % 5) * 128;
    const patch = abs(i - lastX) < 3 && abs(j - lastZ) < 3;
    if (patch) {
      for (let p = 0; p < 128; p++) mask.fill(0, (p + iz) * 640 + ix, (p + iz) * 640 + ix + 128);
      uniforms.groundShade.value.needsUpdate = true;
    }
    function shade(x, z, w, h) {
      const u = (x - TILE * i - h * 0.32) * 0.5 + 64,
        v = (z - TILE * j + h * 0.08) * 0.5 + 64;
      const r = 1.2 + w * 0.14;
      const a = r + h * 0.18;
      for (let y = max(0, floor(v - r)); y < min(128, v + r); y++)
        for (let x = max(0, floor(u - a)); x < min(128, u + a); x++) {
          const dot = max(0, 1 - ((x - u) / a) ** 2 - ((y - v) / r) ** 2),
            k = (y + iz) * 640 + ix + x;
          mask[k] = max(mask[k], dot * 255);
        }
    }
    function put(asset, x, y, z, sx, sy, sz, rot, tint = 1) {
      if (asset === trees && !close) asset = distant;
      let a = local.get(asset);
      if (!a) {
        a = new T.InstancedMesh(asset.geo, asset.mat, asset.count);
        a.count = 0;
        local.set(asset, a);
        region.add(a);
      }
      if (a.count >= a.instanceMatrix.count) return;
      if (asset !== falls && patch) shade(x, z, sx, sy);
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      a.setMatrixAt(a.count, dummy.matrix);
      a.setColorAt(a.count++, color.setRGB(tint, tint, tint));
    }
    const rng = random(Math.imul(i + 967, 1581167) ^ Math.imul(j - 537, 38120143) ^ (c.seed | 0));
    if (structures) {
      for (let k = 0; k < 16; k++) {
        const b = buildingAt(TILE * i + ((k % 4) - 1.5) * 64, TILE * j + (floor(k / 4) - 1.5) * 64, c);
        if (!b) continue;
        const { x, y, z, w: width, h, d: depth, tint } = b,
          roof = y + h * 0.5;
        put(towers, x, y, z, width, h, depth, 0, tint);
        if (w === 5) {
          put(towers, x, roof + 3, z, width * 0.82, 6, depth * 0.43, 0, tint * 0.51);
          for (let r = -1; r <= 1; r += 2) put(stacks, x + r * width * 0.21, roof + 22, z, 8, 44, 8, 0, tint);
        } else if (w === 12) {
          put(towers, x, roof + 1, z, width + 3, 2, depth + 3, 0, 0.46);
          put(towers, x, roof + 4, z, width * 0.51, 6, depth * 0.57, 0, 1.25);
        } else {
          put(towers, x, roof + 3, z, width * 0.72, 6, depth * 0.69, 0, tint * 0.51);
          if (b.spire) put(towers, x, roof + 14, z, 1.9, 27, 1.6, 0, 0.78);
        }
      }
    } else {
      const budget = Q === 0 ? 125 : w === 4 ? 440 : 250 + Q * 40;
      for (let k = 0; k < budget; k++) {
        const x = TILE * (i + rng() - 0.5),
          z = TILE * (j + rng() - 0.5);
        const dist = abs(x - courseX(z, c));
        if (dist < (c.mode === 5 || c.mode === 7 ? 95 : 46) || (abs(x) < 72 && abs(z) < 67)) continue;
        const h = ground(x, z, c);
        if (h < 0.8) continue;
        const grade = abs(ground(x + 2, z, c) - h) + abs(ground(x, z + 2, c) - h);
        const patch = n(x * 0.018, z * 0.018);
        if (
          trees &&
          grade < (w === 2 ? 4.1 : 3.2) &&
          patch > -0.085 &&
          h < (w === 1 ? 88 : w === 0 ? 94 : w === 6 ? 60 : 176) &&
          rng() < (w === 0 ? 0.73 : 0.9)
        ) {
          const count = 1 + floor(max(0, (patch + 0.05) * 12) * (w === 4 ? 0.7 : 1));
          for (let b = 0; b < count; b++) {
            const tx = x + (b ? rng() * 21 - 10.5 : 0),
              tz = z + (b ? rng() * 21 - 10.5 : 0);
            const base = b ? ground(tx, tz, c) : h;
            if (base < 0.93 || abs(base - h) > 7) continue;
            const height = (3.5 + rng() ** 1.5 * 10) * (w === 4 ? 2.55 : w === 6 ? 0.61 : w === 2 ? 1.39 : 1);
            const spread = height * (0.64 + rng() * 0.52);
            put(trees, tx, base - 0.65, tz, spread, height, spread, rng() * 6, 0.65 + rng() * 0.67);
          }
        } else if (rng() < (grade > 4 ? 0.69 : 0.19)) {
          const size = 0.6 + rng() ** 2 * (grade > 4 ? 9 : 4);
          put(
            rocks,
            x,
            h - 0.38 * size,
            z,
            size * (0.71 + rng()),
            size * (grade > 4 ? 2 : 0.4 + rng()),
            size,
            rng() * 5.8,
            0.64 + rng() * 0.6,
          );
        }
      }
      if (falls) {
        const z = TILE * j + 16 + sin(j * 2) * 67,
          sign = j % 2 === 0 ? 1 : -1;
        const x = courseX(z, c) + sign * 101;
        if (abs(x / TILE - i) < 0.5) {
          // Falling sheet pouring over a rock lip into the narrower side channel.
          const h = 66 + 18 * sin(z * 0.003),
            width = 32 + rng() * 17;
          for (let k = 0; k < 7; k++)
            put(
              rocks,
              x + sign * (20 + rng() * 3),
              h * 0.34 - 4,
              z + (k - 3) * 8,
              24,
              h * (0.65 + rng() * 0.16),
              16,
              rng() * 0.3,
              0.84,
            );
          for (let k = -1; k <= 1; k++)
            put(falls, x - sign * (3 + abs(k)), h * 0.5 - 2, z + k * 11, width * 0.48, h + 5 + k, 1, -sign * 1.57);
        }
      }
    }
    region.userData.close = close;
    group.add(region);
    return region;
  }
  function remove(key) {
    const part = pieces.get(key);
    if (!part) return;
    part.children.forEach((mesh) => mesh.dispose());
    group.remove(part);
    pieces.delete(key);
  }
  let lastX, lastZ;
  function move(ix, iz, initial) {
    if (lastX !== ix || lastZ !== iz) {
      uniforms.center.value.set(ix * TILE, iz * TILE);
      lastX = ix;
      lastZ = iz;
      const reach = structures ? 4 : 2,
        active = new Set();
      pending.length = 0;
      for (let ring = 0; ring <= reach; ring++)
        for (let dz = -ring; dz <= ring; dz++)
          for (let dx = -ring; dx <= ring; dx++) {
            if (max(abs(dx), abs(dz)) !== ring) continue;
            const i = ix + dx,
              j = iz + dz,
              key = i + ',' + j,
              close = trees && ring === 0;
            active.add(key);
            if (pieces.get(key)?.userData.close !== close || !pieces.has(key)) pending.push({ i, j, key, close });
          }
      for (const key of pieces.keys()) if (!active.has(key)) remove(key);
    }
    for (let b = initial ? pending.length : 1; b > 0 && pending.length; b--) {
      const e = pending.shift();
      remove(e.key);
      pieces.set(e.key, add(e.i, e.j, e.close));
    }
  }
  function release() {
    for (const k of pieces.keys()) remove(k);
    assets.forEach((a) => {
      a.geo.dispose();
      a.mat.dispose();
    });
    if (!trees) colorful.dispose();
  }
  return { group, move, release };
}

export function createLandscape(scene, config) {
  const c = { quality: 1, world: 0, seed: 724, weather: 0, mode: 0, shadow: 0, ...config };
  const w = c.world,
    q = c.quality,
    weather = c.weather | 0;
  const cold = weather === 5 || weather === 6,
    night = weather === 10 || w === 11 || w === 13;
  const dusk = !night && (weather === 8 || weather === 9),
    dust = !night && weather === 11,
    thunder = weather === 4;
  const cloudy = night ? 0 : ([0, 0.92, 0.19, 0.83, 0.98, 0.66, 1, 0.87, 0.11, 0.18, 0, 0.5][weather] ?? 0);
  const day = w === 13 ? 0.83 : w === 11 ? 0.44 : night ? 0.31 : dusk ? 0.8 : 1 - cloudy * 0.43;
  const hue = (hex) => new T.Color(hex);
  const skyColor = hue(
    w === 13
      ? 0x010209
      : w === 11
        ? 0x16263d
        : night
          ? 0x071332
          : dusk
            ? 0x3d5489
            : dust
              ? 0xa17455
              : w === 10
                ? 0x472b40
                : 0x095bc1,
  ).lerp(hue(0x727d8a), cloudy);
  const horizon = hue(
    w === 13
      ? 0x02030b
      : w === 11
        ? 0x142240
        : night
          ? 0x324563
          : dusk
            ? 0xff9567
            : dust
              ? 0xe49951
              : w === 10
                ? 0xdb5832
                : 0x9bd3ff,
  ).lerp(hue(0xbec6ce), cloudy);
  const mist = hue(
    w === 13
      ? 0x151627
      : w === 11
        ? 0x274051
        : night
          ? 0x2d4164
          : dusk
            ? 0xf29c78
            : dust
              ? 0xc98050
              : w === 10
                ? 0xcd6047
                : 0xb6d2ed,
  ).lerp(hue(thunder ? 0x727e94 : 0xc4d1dd), cloudy * 0.85);
  const solar = hue(
    w === 11 ? 0x71caff : night && w !== 13 ? 0x91baff : dusk ? 0xffab6a : dust ? 0xffb27b : 0xffefd4,
  );
  const sunDir = new T.Vector3(
    weather === 8 ? -0.43 : dusk ? 0.43 : weather === 10 ? -0.31 : 0.91,
    dusk ? 0.22 : weather === 10 ? 0.302 : 0.69,
    dusk || weather === 10 ? -0.83 : -0.22,
  ).normalize();
  const radius = [4, 5, 6, 7, 8][c.draw ?? q] ?? 5;
  const density =
    (1.78 / (TILE * radius)) * ([1, 1.22, 1.05, 1.85, 2.1, 1.8, 4, 3.55, 1.16, 1.12, 1.16, 2.8][weather] ?? 1);
  const groundShade = new T.DataTexture(new Uint8Array(640 * 640), 640, 640, T.RedFormat);
  // One small compute job per new region. Core WebGL shading remains available
  // if the worker, adapter, shader pipeline or readback is unavailable.
  const terrainLight = new T.DataTexture(new Uint8Array(160 * 160), 160, 160, T.RedFormat);
  terrainLight.minFilter = terrainLight.magFilter = T.LinearFilter;
  terrainLight.needsUpdate = true;
  let baker = null,
    busy = false,
    baked = -1,
    accelerated = false;
  function stopBaker() {
    baker?.terminate();
    baker = null;
    accelerated = false;
    terrainLight.image.data.fill(0);
    terrainLight.needsUpdate = true;
  }
  if (q >= 1 && c.shadow > 0 && globalThis.navigator?.gpu && globalThis.Worker && c.compute !== false) {
    try {
      baker = new Worker(new URL('./horizon-worker.js', import.meta.url));
      baker.onerror = stopBaker;
      baker.onmessage = ({ data }) => {
        busy = false;
        if (!data) {
          stopBaker();
          return;
        }
        accelerated = true;
        if (baked === skyline.version) {
          terrainLight.image.data.set(data);
          terrainLight.needsUpdate = true;
        }
      };
    } catch {
      stopBaker();
    }
  }
  const skyline = new T.DataTexture(new Uint8Array(160 * 160), 160, 160, T.RedFormat);
  skyline.minFilter = skyline.magFilter = T.LinearFilter;
  groundShade.minFilter = groundShade.magFilter = T.LinearFilter;
  const env = {
    fissures: stoneAtlas(c.texture ?? q),
    terrainLight,
    groundShade,
    skyline,
    mirrors: c.reflection ?? q,
    center: new T.Vector2(),
    atlas: noiseAtlas(c.texture ?? q),
    seconds: 0,
    day,
    solar: solar.clone().multiplyScalar(day),
    sunDir,
    topSky: skyColor,
    horizon,
    atmosphericFade: mist,
    world: w,
    storm: 0,
    cloud: cloudy,
    haze: thunder ? 2.6 : weather === 2 ? 1.9 : 1,
    ripple: 0.33 + 0.32 * (c.water ?? q),
    fogTint: mist,
    mist: density,
    baseRock: hue(palettes[w][0]),
    capRock: hue(palettes[w][1]),
    soil: hue(palettes[w][2]),
    rain: weather === 3 || thunder ? 1 : 0,
    snowing: cold ? 1 : 0,
  };
  const uniform = Object.fromEntries(Object.keys(env).map((k) => [k, { value: env[k] }]));
  const skydome = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      uniforms: uniform,
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: T.BackSide,
      depthWrite: false,
    }),
  );
  skydome.renderOrder = 9999;
  skydome.frustumCulled = false;
  const light = new T.DirectionalLight(solar, (w === 13 ? 4.4 : 3.22) * day * (1 - 0.73 * cloudy));
  const lightBase = light.intensity;
  const fill = new T.HemisphereLight(
    night ? 0x96bcfa : 0xc7dfff,
    w === 0 ? 0xffbb8e : 0x929599,
    (w === 13 ? 0.66 : 1.46) * day,
  );
  if (c.shadow > 0) {
    light.castShadow = true;
    const extent = c.shadow < 2 ? 29 : 49;
    Object.assign(light.shadow.camera, {
      left: -extent,
      right: extent,
      bottom: -extent,
      top: extent,
      near: 1,
      far: 260,
    });
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.normalBias = 0.022;
    light.shadow.bias = -0.00018;
    light.shadow.mapSize.setScalar([0, 512, 1024, 1536, 2048][c.shadow] || 1024);
  }
  const fog = new T.FogExp2(mist, density);
  scene.fog = fog;
  const decor = decorLayer(c, uniform);
  const root = new T.Group(),
    tiles = new Map();
  const geology = rockMaterial(uniform);
  const liquid = new T.ShaderMaterial({
    uniforms: uniform,
    vertexShader: waterVert,
    fragmentShader: waterFrag + end,
    side: T.DoubleSide,
  });
  root.add(skydome, light, light.target, fill, decor.group);
  scene.add(root);
  let roof;
  if (w === 11) {
    const g = new T.PlaneGeometry(3500, 3500, 60, 60).rotateX(Math.PI * 0.5);
    const v = g.attributes.position;
    for (let i = 0; i < v.count; i++)
      v.setY(i, (c.mode === 8 ? 875 : 452) + n(v.getX(i) * 0.004, v.getZ(i) * 0.004) * 181);
    g.computeVertexNormals();
    roof = new T.Mesh(g, new T.MeshLambertMaterial({ color: 0x304969, emissive: 0x0c1525 }));
    root.add(roof);
  }
  function drop(tile) {
    root.remove(tile);
    tile.traverse((obj) => obj.geometry?.dispose());
  }
  const terrain = c.terrain ?? q,
    near = [48, 72, 96, 112, 128][terrain] ?? 72;
  let lastX,
    lastZ,
    queue = [];
  function stream(camera) {
    const ix = Math.round(camera.position.x / TILE),
      iz = Math.round(camera.position.z / TILE);
    const initial = lastX === undefined || abs(lastX - ix) + abs(lastZ - iz) > 2;
    if (ix !== lastX || iz !== lastZ) {
      lastX = ix;
      lastZ = iz;
      const visible = new Set();
      queue = [];
      for (let r = 0; r <= radius; r++)
        for (let dz = -r; dz <= r; dz++)
          for (let dx = -r; dx <= r; dx++) {
            if (max(abs(dx), abs(dz)) !== r || hypot(dx, dz) > radius + 0.5) continue;
            const x = ix + dx,
              z = iz + dz,
              key = x + ',' + z;
            visible.add(key);
            const N =
              r === 0
                ? near
                : r === 1
                  ? floor(near * 0.69)
                  : r === 2
                    ? floor(near * 0.37)
                    : r === 3
                      ? floor(near * 0.24)
                      : floor(near * 0.135) + 2;
            if (tiles.get(key)?.userData.segments !== N) queue.push({ x, z, key, N });
          }
      for (const [key, tile] of tiles)
        if (!visible.has(key)) {
          drop(tile);
          tiles.delete(key);
        }
    }
    decor.move(ix, iz, initial);
    // Rebuild the center patch immediately. Stream less urgent changes in small batches.
    for (let budget = initial ? queue.length : 2; budget > 0 && queue.length; budget--) {
      const { x, z, key, N } = queue.shift();
      const tile = tileMesh(x, z, N, c, geology, liquid);
      if (tiles.has(key)) drop(tiles.get(key));
      tiles.set(key, tile);
      tile.userData.segments = N;
      root.add(tile);
    }
  }
  function update(camera, seconds) {
    uniform.seconds.value = seconds;
    const flash = thunder ? max(0, sin(seconds * 0.94) - 0.98) * 50 * (0.54 + 0.46 * sin(seconds * 52)) : 0;
    uniform.storm.value = flash;
    light.intensity = lightBase + flash * 3.3;
    light.target.position.copy(camera.position);
    light.target.position.y -= 8;
    light.position.copy(light.target.position).addScaledVector(sunDir, 128);
    if (roof) roof.position.set(camera.position.x, 0, camera.position.z);
    stream(camera);
    if (baker && !busy && !queue.length && baked !== skyline.version) {
      busy = true;
      baked = skyline.version;
      const h = hypot(sunDir.x, sunDir.z);
      baker.postMessage({ field: skyline.image.data, light: [sunDir.x / h, sunDir.z / h, sunDir.y / h] });
    }
  }
  function dispose() {
    scene.remove(root);
    if (scene.fog === fog) scene.fog = null;
    for (const tile of tiles.values()) drop(tile);
    tiles.clear();
    queue = [];
    decor.release();
    light.dispose();
    stopBaker();
    terrainLight.dispose();
    skyline.dispose();
    groundShade.dispose();
    skydome.geometry.dispose();
    skydome.material.dispose();
    geology.dispose();
    liquid.dispose();
    roof?.geometry.dispose();
    roof?.material.dispose();
  }
  return {
    update,
    dispose,
    get accelerated() {
      return accelerated;
    },
  };
}
