// Race hardware and obstacles. All coordinates are relative to the collider,
// so the same assembly follows a moving target, pin or gate without resampling.
import * as T from './vendor/three.module.min.js';
import { batch } from './machines.js';
import { ground } from './landscape.js';

const pi = Math.PI,
  H = pi / 2,
  turn = 2 * pi,
  sin = Math.sin,
  cos = Math.cos;
const navy = 0x243242,
  iron = 0x435367,
  chrome = 0xb9c5c9,
  rubber = 0x15222e,
  amber = 0xff9514,
  flame = 0xf76018,
  white = 0xfffcdf,
  mint = 0x53ffdb,
  cyan = 0x35ecff,
  light = 'light',
  sides = [-1, 1];
const templates = new Map();
function template(key, build) {
  if (!templates.has(key)) {
    const model = build();
    model.traverse((o) => {
      if (o.isMesh) o.userData.sharedProp = true;
    });
    templates.set(key, model);
  }
  return templates.get(key).clone();
}
// A small shared atlas is drawn once per cargo material. Each destructible
// object remains a single draw so dense practice walls are affordable.
function crate(mat) {
  const metal = mat === 'metal',
    glass = mat === 'glass';
  const material = new T.MeshStandardMaterial({
    color: metal ? 0x667686 : glass ? 0x65bad8 : 0xb17741,
    metalness: metal ? 0.5 : glass ? 0.36 : 0.05,
    roughness: metal ? 0.43 : glass ? 0.16 : 0.82,
  });
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    let seed = 392901;
    const rnd = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    function rect(c, x, y, w, h) {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
    }
    function bolt(x, y, r = 3.6) {
      ctx.fillStyle = '#222931';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, turn);
      ctx.fill();
      ctx.fillStyle = '#b8c4c5';
      ctx.beginPath();
      ctx.arc(x - 0.6, y - 0.78, r * 0.57, 0, turn);
      ctx.fill();
    }
    function grain(x, y, w, h) {
      for (let i = 0; i < 162; i++) {
        const px = x + rnd() * w;
        rect(
          rnd() > 0.4 ? '#3b241622' : '#ffd9942e',
          px,
          y + rnd() * h,
          Math.min(rnd() * 89, w + x - px),
          0.45 + rnd() * 1.5,
        );
      }
    }
    rect('#252f39', 0, 0, 256, 256);
    if (glass) {
      const pane = ctx.createLinearGradient(50, 0, 158, 213);
      pane.addColorStop(0, '#e5fbff');
      pane.addColorStop(0.42, '#579bc2');
      pane.addColorStop(1, '#27496a');
      rect(pane, 7, 7, 242, 242);
      ctx.save();
      ctx.translate(137, 132);
      ctx.rotate(0.56);
      for (const x of [-99, -89, -26, 10, 78]) rect('#effbff4a', x, -202, x === -26 ? 28 : 7, 404);
      ctx.restore();
      for (const x of [0, 123, 246]) {
        rect('#172632', x, 0, 10, 256);
        rect('#d6e3e6', x + 1, 0, 6, 256);
        rect('#172632', 0, x, 256, 10);
        rect('#d6e3e6', 0, x + 1, 256, 6);
      }
      material.transparent = true;
      material.opacity = 0.71;
      material.depthWrite = false;
    } else if (metal) {
      rect('#334453', 8, 8, 240, 240);
      for (let x = 12; x < 242; x += 19) {
        rect('#8996a3', x, 11, 14, 235);
        rect('#677e8d', x + 3, 11, 11, 235);
        rect('#4e5963', x + 10, 11, 4, 235);
      }
      for (const x of [5, 226]) {
        rect('#0b151c', x, 5, 24, 247);
        rect('#f38e22', x + 2, 5, 20, 247);
        for (let y = 9; y < 248; y += 23) {
          ctx.beginPath();
          ctx.moveTo(x + 2, y);
          ctx.lineTo(x + 22, y + 9);
          ctx.lineTo(x + 22, y + 20);
          ctx.lineTo(x + 2, y + 11);
          ctx.fillStyle = '#25252a';
          ctx.fill();
        }
      }
      for (const y of [16, 219]) {
        rect('#1b262f', 0, y, 256, 21);
        rect('#9babba', 0, y + 1, 256, 3);
        rect('#536a7b', 0, y + 4, 256, 12);
      }
      for (const x of [47, 191]) {
        rect('#16212a', x, 24, 16, 209);
        rect('#b5c4c6', x + 2, 24, 8, 209);
        rect('#637585', x + 9, 24, 4, 209);
        for (const y of [35, 120, 205]) rect('#212b34', x - 3, y, 22, 13);
      }
    } else {
      for (let y = 2; y < 250; y += 36) {
        rect(rnd() > 0.4 ? '#b17c4b' : '#9f673d', 0, y, 256, 34);
        rect('#efbf83', 0, y, 256, 1.7);
        grain(0, y, 256, 34);
      }
      for (const sign of sides) {
        ctx.save();
        ctx.translate(128, 128);
        ctx.rotate(sign * pi * 0.25);
        rect('#493427', -163, -12, 326, 30);
        rect('#d6a264', -163, -14, 326, 26);
        rect('#ffda95', -163, -14, 326, 2);
        grain(-158, -12, 316, 22);
        ctx.restore();
      }
      for (let i = 0; i < 4; i++) {
        rect('#4d3927', 0, 0, 256, 25);
        rect('#ce9b61', 2, 2, 252, 20);
        rect('#efbe8b', 2, 2, 252, 2);
        grain(0, 2, 256, 18);
        for (const x of [45, 127, 210]) bolt(x, 12, 3);
        ctx.translate(256, 0);
        ctx.rotate(H);
      }
    }
    for (let i = 0; i < 4; i++) {
      rect('#253039', 1, 1, 33, 33);
      rect('#657282', 3, 3, 29, 29);
      rect('#c4c7c3', 3, 3, 29, 3);
      bolt(16, 16, 6);
      ctx.translate(256, 0);
      ctx.rotate(H);
    }
    rect('#171e27', 86, 82, 84, 92);
    rect('#e6952d', 90, 86, 76, 84);
    rect('#131e26', 93, 89, 70, 78);
    ctx.fillStyle = '#fff9e6';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(metal ? 'M–3' : glass ? 'G–1' : 'W–2', 128, 149);
    for (const x of [111, 143]) {
      rect('#fff9e6', x - 4, 108, 8, 17);
      ctx.beginPath();
      ctx.moveTo(x - 12, 111);
      ctx.lineTo(x, 96);
      ctx.lineTo(x + 12, 111);
      ctx.fill();
    }
    for (let i = 0; i < 1200; i++)
      rect(rnd() > 0.48 ? '#1c1b2128' : '#fff8ea28', rnd() * 256, rnd() * 256, 2.4 * rnd(), 1);
    material.color.set(0xffffff);
    material.map = new T.CanvasTexture(canvas);
    material.map.colorSpace = T.SRGBColorSpace;
    material.map.anisotropy = 2;
  }
  const mesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), material);
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}
function hoop(boost) {
  const g = new T.Group(),
    { bake, box, ring } = batch(true);
  const band = boost ? 0x145fa5 : flame,
    primary = boost ? cyan : 0xffad19,
    core = boost ? 0xf0ffff : 0xffec80;
  ring(g, band, 1.057, 0.081, 0, 0, 0, 0, 0, 0, undefined, 60);
  ring(g, primary, 1.018, 0.051, 0, 0, 0.029, 0, 0, 0, light, 60);
  ring(g, core, 0.98, 0.014, 0, 0, 0.054, 0, 0, 0, light, 60);
  ring(g, primary, 1.129, 0.011, 0, 0, 0, 0, 0, 0, light, 60);
  if (boost) {
    ring(g, cyan, 1.031, 0.03, 0, 0, -0.286, 0, 0, 0, light, 50);
    ring(g, navy, 1.069, 0.044, 0, 0, -0.289, 0, 0, 0, undefined, 50);
  }
  const count = boost ? 6 : 8;
  for (let i = 0; i < count; i++) {
    const a = (i * turn) / count,
      c = cos(a),
      s = sin(a),
      r = 1.062;
    box(g, rubber, 0.2, 0.238, 0.202, c * r, s * r, 0, 0, 0, a);
    box(g, iron, 0.164, 0.213, 0.038, c * r, s * r, 0.115, 0, 0, a);
    if (boost) {
      box(g, navy, 0.113, 0.207, 0.312, c * r, s * r, -0.19, 0, 0, a);
      for (const sign of sides) {
        box(
          g,
          cyan,
          0.061,
          0.127,
          0.061,
          c * 1.044 - sign * s * 0.048,
          s * 1.044 + sign * c * 0.048,
          0.147,
          0,
          0,
          a - sign * 0.61,
          light,
        );
      }
    } else {
      for (const k of [-1, 0, 1]) {
        box(
          g,
          k === 0 ? white : primary,
          0.119,
          0.027,
          0.049,
          c * r - s * k * 0.058,
          s * r + c * k * 0.058,
          0.136,
          0,
          0,
          a + 0.24,
          light,
        );
      }
    }
  }
  bake();
  return g;
}
function power(id) {
  const face = new T.Group(),
    { bake, cyl, ring, box, plate } = batch(true);
  const tint = [0xb8ff48, 0xfa77ed, 0x73f8ff, 0x9affdc, 0xff7933][id % 5];
  cyl(face, rubber, 0.624, 0.206, 0, 0, 0, H, 0, 0, undefined, 8);
  cyl(face, 0x243345, 0.574, 0.238, 0, 0, 0, H, 0, 0, undefined, 8);
  ring(face, tint, 0.628, 0.041, 0, 0, 0, 0, 0, 0, light, 8);
  ring(face, white, 0.489, 0.015, 0, 0, 0.138, 0, 0, 0, light, 8);
  plate(
    face,
    tint,
    [
      [-0.31, -0.086],
      [0.032, 0.413],
      [0.262, 0.413],
      [0.086, 0.093],
      [0.304, 0.093],
      [-0.169, -0.41],
      [-0.062, -0.086],
    ],
    0.128,
    0.07,
    light,
    0.008,
  );
  for (let j = 0; j < 8; j++) {
    const a = (j * turn) / 8;
    box(face, tint, 0.065, 0.14, 0.261, 0.735 * cos(a), 0.735 * sin(a), 0, 0, 0, a, light);
  }
  bake();
  return face;
}
function pin() {
  const g = new T.Group(),
    { bake, add, cyl } = batch(true);
  const profile = [
    [0, 0],
    [1.26, 0],
    [1.476, 0.143],
    [1.813, 0.725],
    [2.107, 1.51],
    [2.239, 2.34],
    [2.196, 3.077],
    [1.996, 3.785],
    [1.53, 4.836],
    [1.042, 5.863],
    [0.862, 6.64],
    [0.843, 7.137],
    [0.899, 7.62],
    [1.144, 8.251],
    [1.309, 8.824],
    [1.342, 9.502],
    [1.164, 10.104],
    [0.821, 10.465],
    [0.407, 10.625],
    [0, 10.68],
  ];
  add(
    g,
    new T.LatheGeometry(
      profile.map(([x, y]) => new T.Vector2(x, y)),
      24,
    ),
    0xf5f3e9,
  );
  cyl(g, 0xe12621, 0.886, 0.379, 0, 6.691, 0, 0, 0, 0, undefined, 24, 0.964);
  cyl(g, 0xe12621, 0.923, 0.361, 0, 7.386, 0, 0, 0, 0, undefined, 24, 0.862);
  cyl(g, iron, 1.516, 0.142, 0, 0.093, 0, 0, 0, 0, undefined, 24);
  bake();
  g.children[0].castShadow = true;
  return g;
}
function deck(g, e, c) {
  const { bake, box, ring, shaft, cyl } = batch(true);
  const first = e.station?.i === 0,
    finish = e.station?.finish,
    target = e.kind === 'target' || e.station?.target;
  const bounce = e.kind === 'bounce',
    w = first ? 14 : e.w,
    d = first ? 13 : e.d,
    y = first ? 0.45 : 0.868;
  const edge = bounce ? 0xc2ff41 : target ? 0xff5b31 : mint;
  box(g, navy, w, 1.54, d, 0, y - 0.79, 0);
  box(g, iron, w * 0.946, 0.38, d * 0.945, 0, y - 0.184, 0);
  const sink = Math.min(135, Math.max(3, e.y - ground(e.x, e.z, c) + 2));
  const span = Math.min(w, d);
  if (first) {
    const n = c.mode === 0 ? c.ai : 0;
    for (let i = 0; i < n; i++) {
      const x = (i % 2 ? 1 : -1) * (7.7 + Math.floor(i / 2) * 3.5);
      box(g, navy, 3.46, 0.938, 10.56, x, 0.301, 0);
      box(g, iron, 3.21, 0.141, 10.3, x, 0.818, 0);
      cyl(g, rubber, 1.48, 0.13, x, 0.931, 0, 0, 0, 0, undefined, 20);
      ring(g, cyan, 1.292, 0.047, x, 1.019, 0, H, 0, 0, light, 24);
      for (const s of sides) {
        box(g, rubber, 0.203, 0.572, 10, x + s * 1.551, 1.018, 0);
        box(g, amber, 0.198, 0.113, 9.68, x + s * 1.553, 1.334, 0);
        box(g, cyan, 0.06, 0.063, 9.6, x + s * 1.52, 1.41, 0, 0, 0, 0, light);
        for (let k = 0; k < 4; k++) {
          box(g, chrome, 0.594, 0.038, 0.208, x + s * 0.28, 0.932, -2.25 - k * 0.73, 0, -s * 0.631);
        }
      }
      box(g, iron, 3.55, 1.22, 2.442, x, -0.472, 1.53);
      shaft(g, iron, 0.278, [x, -0.441, -1], [0, -6.3, 0]);
    }
  } else {
    // Concentric fiducials remain legible from the apex of a launch.
    const r = span * 0.407;
    for (let j = 0; j < 6; j++) {
      cyl(
        g,
        j % 2 ? (target ? 0xed472a : navy) : target ? 0xffe7cb : 0x576c77,
        r * (1 - j * 0.156),
        0.106,
        0,
        y + 0.01 * j,
        0,
        0,
        0,
        0,
        undefined,
        40,
      );
    }
    for (const f of [1, 0.683, 0.354])
      ring(g, f === 0.683 ? white : edge, r * f, r * 0.012, 0, y + 0.109, 0, H, 0, 0, light, 48);
    for (const s of sides) {
      for (const k of sides) {
        box(g, amber, w * 0.145, 0.181, d * 0.038, w * 0.359 * s, y, d * 0.399 * k);
        box(g, amber, w * 0.038, 0.183, d * 0.115, w * 0.413 * s, y, d * 0.331 * k);
        for (let j = 0; j < 4; j++)
          box(
            g,
            navy,
            w * 0.013,
            0.082,
            d * 0.042,
            w * (0.307 + 0.032 * j) * s,
            y + 0.099,
            d * 0.399 * k,
            0,
            0.4 * s * k,
          );
        box(g, iron, w * 0.061, 1.57, d * 0.061, w * 0.472 * s, y - 0.477, d * 0.472 * k);
        box(g, edge, w * 0.043, 0.318, d * 0.043, w * 0.472 * s, y + 0.336, d * 0.472 * k, 0, 0, 0, light);
      }
      box(g, edge, w, 0.3, 0.37, 0, y - 0.392, d * 0.496 * s, 0, 0, 0, light);
      box(g, edge, 0.37, 0.3, d, w * 0.496 * s, y - 0.392, 0, 0, 0, 0, light);
      box(g, edge, w, 0.067, 0.33, 0, y + 0.021, d * 0.475 * s, 0, 0, 0, light);
      box(g, edge, 0.33, 0.067, d, w * 0.475 * s, y + 0.021, 0, 0, 0, 0, light);
      if (finish && !target) {
        for (let i = 0; i < 14; i++)
          for (let row = 0; row < 2; row++) {
            box(
              g,
              (i + row) % 2 ? white : rubber,
              w * 0.0358,
              0.068,
              d * 0.036,
              w * (i - 6.5) * 0.0357,
              y + 0.067,
              d * (0.436 - 0.036 * row) * s,
            );
          }
      }
    }
  }
  for (const s of sides)
    for (const k of sides) {
      const x = s * w * 0.243,
        z = k * d * 0.234;
      box(g, iron, span * 0.082, sink, span * 0.082, x, -sink / 2, z);
      box(g, chrome, span * 0.032, sink, span * 0.029, x + s * span * 0.031, -sink / 2, z + k * span * 0.031);
      shaft(g, iron, span * 0.023, [x, -Math.min(sink, span * 0.35), z], [s * w * 0.456, -0.55, k * d * 0.435]);
      shaft(g, navy, span * 0.019, [x, -Math.min(sink, span * 0.42), z], [-x, -1.05, z]);
    }
  bake();
}
function obstacle(g, e) {
  const { w, h, d, kind } = e,
    { bake, add, box, shaft } = batch(true);
  if (kind === 'ramp') {
    const angle = Math.atan2(e.ramp, d),
      l = Math.hypot(d, e.ramp);
    box(g, navy, w, h, l, 0, h * 0.5 * (1 - cos(angle)), 0, angle);
    for (const s of sides) {
      box(g, amber, w * 0.061, 0.14, l, w * 0.443 * s, h * 0.5 + 0.012, 0, angle);
      box(g, mint, w * 0.023, 0.12, l, w * 0.399 * s, h * 0.5 + 0.018, 0, angle, 0, 0, light);
      for (let j = -2; j <= 2; j++) {
        const z = j * d * 0.18;
        box(
          g,
          white,
          w * 0.296,
          0.16,
          w * 0.041,
          s * w * 0.121,
          h * 0.5 - (z * e.ramp) / d + 0.052,
          z,
          angle,
          -s * 0.49,
        );
      }
    }
  } else if (kind === 'bridge') {
    box(g, navy, w, h, d, 0, 0, 0);
    box(g, 0x4d5154, w, 0.17, d * 0.922, 0, h * 0.5, 0);
    for (const s of sides) {
      box(g, amber, w, 0.228, 0.304, 0, h * 0.51, d * 0.465 * s);
      box(g, iron, w, 0.45, 0.412, 0, -h * 0.595, d * 0.45 * s);
      box(g, chrome, w, 0.35, 0.324, 0, h * 0.18, d * 0.493 * s);
      for (let j = 0; j < 32; j++) {
        const x = w * ((j + 0.5) / 32 - 0.5);
        box(g, iron, 0.43, h * 0.825, 0.23, x, -h * 0.137, d * 0.496 * s, 0, 0, j % 2 ? 0.774 : -0.774);
        if (j % 2) box(g, white, 0.333, 0.226, 0.337, x, 0.475, d * 0.5 * s, 0, 0, 0, light);
      }
    }
    for (let i = 0; i < 43; i++) box(g, white, 3, 0.073, 0.174, w * ((i + 0.5) / 43 - 0.5), h * 0.5 + 0.11, 0);
  } else if (kind === 'pier') {
    box(g, 0x777775, w * 0.744, h, d * 0.812, 0, 0, 0);
    box(g, iron, w, h * 0.122, d, 0, h * 0.434, 0);
    for (const s of sides) {
      box(g, 0xaca592, w * 0.252, h, d * 0.951, w * 0.331 * s, 0, 0);
      box(g, 0xe58c34, w * 0.269, h * 0.032, d * 0.969, w * 0.331 * s, h * 0.282, 0);
    }
  } else if (kind === 'stone') {
    const colors = [0xae643d, 0x965239, 0xb87651, 0x965535];
    for (let k = 0; k < 5; k++) {
      const b = new T.DodecahedronGeometry(1, 0);
      b.scale(w * 0.595, h * 0.178, d * 0.608);
      add(
        g,
        b,
        colors[(k + e.id) % 4],
        ((k % 2) - 0.5) * w * 0.067,
        (k - 2) * h * 0.181,
        0,
        0,
        sin(k + e.id) * 0.163,
      );
    }
  } else {
    box(g, navy, w, h, d, 0, 0, 0);
    for (const s of sides) {
      box(g, flame, w * 0.174, h, d * 1.03, w * 0.393 * s, 0, 0);
      box(g, 0xff4940, w * 0.057, h * 0.948, d * 1.055, w * 0.318 * s, 0, 0, 0, 0, 0, light);
      for (let k = -3; k <= 3; k++) {
        box(
          g,
          k === 0 ? white : amber,
          w * 0.347,
          h * 0.025,
          0.208,
          s * w * 0.118,
          h * 0.119 * k,
          d * 0.514,
          0,
          0,
          s * 0.417,
        );
      }
    }
  }
  bake();
  g.children[0].receiveShadow = true;
}
export function makeProp(e, c) {
  const g = new T.Group(),
    kind = e.kind;
  g.name = kind;
  if (e.p) g.position.copy(e.p);
  else g.position.set(e.x, e.y, e.z);
  if (kind === 'ring' || kind === 'boost') {
    const boost = kind === 'boost';
    const m = template(kind, () => hoop(boost));
    m.scale.setScalar(e.r);
    g.add(m);
    g.userData.tick = (t) => {
      m.rotation.z = t * (boost ? -0.493 : 0.174) + 0.24 * e.id;
    };
  } else if (kind === 'power') {
    const m = template('power' + (e.buff % 5), () => power(e.buff));
    g.add(m);
    g.userData.tick = (t) => {
      m.rotation.y = 0.85 * sin(2.91 * t + e.id);
      m.rotation.z = 0.148 * cos(3.53 * t + e.id);
      m.scale.setScalar(e.r * (1 + 0.06 * sin(4.36 * t)));
    };
    g.userData.tick(0);
  } else if (kind === 'pin') {
    g.add(template('pin', pin));
  } else if (kind === 'crate') {
    const mesh = template('crate' + e.mat, () => crate(e.mat));
    mesh.scale.set(e.w - 0.034, e.h - 0.034, e.d - 0.034);
    g.add(mesh);
  } else if (['deck', 'bounce', 'target', 'platform'].includes(kind)) deck(g, e, c);
  else obstacle(g, e);
  return g;
}
