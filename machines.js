/**
 * Cannonball Express | field hardware
 * Dimensions in metres. Each independently moving assembly is baked to one
 * indexed mesh per finish, including its piping, placards and fasteners.
 */
import * as T from './vendor/three.module.min.js';

const PI = Math.PI,
  TAU = PI * 2,
  H = PI / 2,
  sin = Math.sin,
  cos = Math.cos,
  V = T.Vector3,
  iron = 0x435469,
  tyre = 0x111822,
  dark = 0x1e2936,
  chrome = 0xc2d1da,
  titanium = 0x8795a3,
  white = 0xf7f5e7,
  amber = 0xffaf19,
  caution = 0xf98910,
  hot = 0xff521d,
  ice = 0x5bfbff,
  glass = 0x0f324e;
const unit = new V(0, 1, 0),
  unitBox = new T.BoxGeometry(),
  unitTubes = new Map();
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}
// Packed roughness, metalness and brushed grain. Repeat on individual plates.
function finishMaps() {
  let seed = 8912;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const n = 128,
    a = new Uint8Array(n * n * 4),
    b = a.slice();
  for (let y = 0; y < n; y++) {
    let streak = 12 * random();
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4,
        chip = random() > 0.998,
        r = chip ? 85 : random() * 22 + streak;
      a[i] = a[i + 3] = b[i + 2] = b[i + 3] = 255;
      a[i + 1] = 161 + r;
      a[i + 2] = 224 - r;
      b[i] = 127 + (random() - 0.5) * 19;
      b[i + 1] = 127 + (random() - 0.5) * 26 + streak - 6;
    }
  }
  const map = (data) => {
    const m = new T.DataTexture(data, n, n);
    m.wrapS = m.wrapT = T.RepeatWrapping;
    m.generateMipmaps = true;
    m.magFilter = T.LinearFilter;
    m.minFilter = T.LinearMipmapLinearFilter;
    m.needsUpdate = true;
    return m;
  };
  const grain = map(a);
  return { normalMap: map(b), normalScale: new T.Vector2(0.34, 0.34), roughnessMap: grain, metalnessMap: grain };
}
export function batch(lod) {
  const finishes = {},
    queue = new Map(),
    scratch = new T.Matrix4(),
    quat = new T.Quaternion(),
    color = new T.Color(),
    euler = new T.Euler();
  let maps;
  function finish(f) {
    if (lod && f !== 'light') f = 'metal';
    if (finishes[f]) return finishes[f];
    const options =
      f === 'glass'
        ? { roughness: 0.105, metalness: 0.48, envMapIntensity: 1.6 }
        : f === 'paint'
          ? { roughness: 0.48, metalness: 0.28 }
          : f === 'rubber'
            ? { roughness: 0.77, metalness: 0.05 }
            : { roughness: 0.6, metalness: lod ? 0.29 : 0.68 };
    if (!lod && f !== 'glass' && f !== 'light') Object.assign(options, (maps ??= finishMaps()));
    return (finishes[f] =
      f === 'light'
        ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
        : new T.MeshStandardMaterial({ ...options, vertexColors: true }));
  }
  function add(parent, g, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, f = 'metal', sx = 1, sy = 1, sz = 1) {
    const material = finish(f);
    let list = queue.get(parent);
    if (!list) queue.set(parent, (list = new Map()));
    let dst = list.get(material);
    if (!dst) list.set(material, (dst = { p: [], n: [], uv: [], c: [], i: [] }));
    const base = dst.p.length / 3;
    if (rx?.isQuaternion) quat.copy(rx);
    else quat.setFromEuler(euler.set(rx, ry, rz));
    const m = scratch.makeRotationFromQuaternion(quat).elements;
    color.set(c);
    const a = g.attributes,
      v = a.position.array,
      n = a.normal.array,
      uv = a.uv.array;
    // Transform directly into the batch. Unit boxes and straight cylinders
    // only ever scale parallel to or perpendicular to their face normals.
    for (let i = 0, k = 0; i < v.length; i += 3, k += 2) {
      const X = v[i] * sx,
        Y = v[i + 1] * sy,
        Z = v[i + 2] * sz,
        N = n[i],
        M = n[i + 1],
        L = n[i + 2];
      dst.p.push(
        m[0] * X + m[4] * Y + m[8] * Z + x,
        m[1] * X + m[5] * Y + m[9] * Z + y,
        m[2] * X + m[6] * Y + m[10] * Z + z,
      );
      dst.n.push(m[0] * N + m[4] * M + m[8] * L, m[1] * N + m[5] * M + m[9] * L, m[2] * N + m[6] * M + m[10] * L);
      dst.uv.push(uv[k], uv[k + 1]);
      dst.c.push(color.r, color.g, color.b);
    }
    if (g.index) for (const i of g.index.array) dst.i.push(base + i);
    else for (let i = 0; i < a.position.count; i++) dst.i.push(base + i);
  }
  function bake() {
    for (const [parent, groups] of queue)
      for (const [mat, d] of groups) {
        const g = new T.BufferGeometry();
        for (const [name, a, size] of [
          ['position', d.p, 3],
          ['normal', d.n, 3],
          ['uv', d.uv, 2],
          ['color', d.c, 3],
        ])
          g.setAttribute(name, new T.Float32BufferAttribute(a, size));
        g.setIndex(d.i);
        const mesh = new T.Mesh(g, mat);
        mesh.castShadow = mesh.receiveShadow = !lod && !mat.isMeshBasicMaterial;
        parent.add(mesh);
      }
    queue.clear();
  }
  function box(p, c, w, h, l, x, y, z, rx = 0, ry = 0, rz = 0, f) {
    add(p, unitBox, c, x, y, z, rx, ry, rz, f, w, h, l);
  }
  function cyl(p, c, r, l, x, y, z, rx = 0, ry = 0, rz = 0, f, n = lod ? 10 : r < 0.15 ? 10 : 20, r2 = r) {
    if (r2 !== r) return add(p, new T.CylinderGeometry(r, r2, l, n), c, x, y, z, rx, ry, rz, f);
    if (!unitTubes.has(n)) unitTubes.set(n, new T.CylinderGeometry(1, 1, 1, n));
    add(p, unitTubes.get(n), c, x, y, z, rx, ry, rz, f, r, l, r);
  }
  function ring(p, c, r, t, x, y, z, rx = 0, ry = 0, rz = 0, f, n = lod ? 20 : r < 0.32 ? 22 : 40, arc = TAU) {
    add(p, new T.TorusGeometry(r, t, lod ? 4 : t < 0.045 ? 5 : 7, n, arc), c, x, y, z, rx, ry, rz, f);
  }
  function shaft(p, c, r, a, b, f, n = 10) {
    a = new V(...a);
    b = new V(...b);
    const mid = a.clone().lerp(b, 0.5),
      q = new T.Quaternion().setFromUnitVectors(unit, b.clone().sub(a).normalize());
    cyl(p, c, r, a.distanceTo(b), mid.x, mid.y, mid.z, q, 0, 0, f, n);
  }
  function cable(p, c, r, points, f, n = 22) {
    const line = new T.CatmullRomCurve3(points.map((v) => new V(...v)));
    add(p, new T.TubeGeometry(line, n, r, 6, false), c, 0, 0, 0, 0, 0, 0, f);
  }
  function coil(p, c, x, y, z, r, t, length, turns) {
    const n = turns * 12,
      points = [];
    for (let i = 0; i <= n; i++) {
      const a = (TAU * i) / 12;
      points.push([x + r * cos(a), y + r * sin(a), z - (length * i) / n]);
    }
    cable(p, c, t, points, 'paint', n);
  }
  function plate(p, c, xy, z, depth, f = 'paint', bevel = 0.03) {
    const shape = new T.Shape(xy.map(([x, y]) => new T.Vector2(x, y)));
    add(
      p,
      new T.ExtrudeGeometry(shape, { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 }),
      c,
      0,
      0,
      z,
      0,
      0,
      0,
      f,
    );
  }
  // Spherical-sector armour with true radial normals. Polar axis is aft.
  function shell(p, c, r, t1, t2, a1, a2, f = 'paint', n = 12, m = 8) {
    const g = new T.BufferGeometry(),
      v = [],
      uv = [],
      ind = [];
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const t = t1 + ((t2 - t1) * i) / n,
          a = a1 + ((a2 - a1) * j) / m;
        v.push(sin(t) * cos(a), sin(t) * sin(a), cos(t));
        uv.push(i / n, j / m);
        if (j < m && i < n) {
          const k = (n + 1) * j + i;
          ind.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1);
        }
      }
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        v.map((u) => u * r),
        3,
      ),
    );
    g.setAttribute('normal', new T.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(ind);
    add(p, g, c, 0, 0, 0, 0, 0, 0, f);
  }
  return { bake, add, box, cyl, ring, shaft, cable, plate, coil, shell };
}

export function makePod(index = 0, paint = '#ff581b', light = '#68fbff', surface = 0, lod = false) {
  const root = group(),
    frame = group(root),
    hull = group(frame),
    engine = group(frame),
    wheel = group(frame);
  root.name = 'Capsule ' + String(index + 1).padStart(2, '0');
  const { bake, add, box, cyl, ring, shaft, cable, shell, plate } = batch(lod);
  const freight = [1, 9, 11].includes(index),
    racing = [2, 6].includes(index),
    soft = [3, 12].includes(index);
  const rubber = surface === 1 || surface === 3 || soft,
    cleats = surface === 7 || index === 7;
  const trim = [chrome, tyre, dark, 0x586d78, iron, 0xb6daee, white, 0x283945, titanium][surface] ?? chrome;
  const skin = surface === 0 ? 'paint' : rubber ? 'rubber' : surface === 8 ? 'metal' : 'paint';
  const nozzle =
    [0.59, 0.52, 0.65, 0.5, 0.51, 0.43, 0.63, 0.45, 0.54, 0.53, 0.38, 0.55, 0.45, 0.49, 0.44][index] || 0.59;
  const sides = [-1, 1],
    blades = [],
    jet = group(engine),
    rotor = group(engine),
    scars = group(hull),
    cracks = group(hull);
  engine.rotation.x = -0.13;
  engine.position.y = 0.015;
  if (lod) {
    add(hull, new T.SphereGeometry(1.37, 19, 13), paint);
    for (const s of sides) {
      ring(wheel, dark, 1.067, 0.134, 0.82 * s, 0, 0, 0, H);
      ring(wheel, white, 1.214, 0.064, 0.63 * s, 0, 0, 0, H);
      cyl(wheel, iron, 0.911, 0.193, s * 1.042, 0, 0, 0, 0, H, undefined, 18);
      cyl(wheel, rubber ? tyre : dark, 0.823, 0.247, s * 1.05, 0, 0, 0, 0, H, undefined, 18);
      ring(wheel, light, 0.704, 0.031, s * 1.195, 0, 0, 0, H, 0, 'light');
      for (let j = 0; j < 8; j++) {
        const a = (j * TAU) / 8;
        box(wheel, paint, 0.126, 0.399, 0.207, s * 1.213, 0.551 * cos(a), 0.551 * sin(a), a);
      }
      cyl(hull, chrome, 0.422, 0.241, s * 1.237, 0, 0, 0, 0, H, undefined, 16);
      cyl(hull, dark, 0.322, 0.259, s * 1.259, 0, 0, 0, 0, H, undefined, 14);
      cyl(hull, paint, 0.203, 0.299, s * 1.277, 0, 0, 0, 0, H);
    }
    cyl(engine, dark, 0.69, 0.17, 0, 0, 1.18, H);
    ring(engine, light, 0.52, 0.075, 0, 0, 1.28, 0, 0, 0, 'light');
    cyl(jet, light, 0.1, 2, 0, 0, 2.25, H, 0, 0, 'light', 8, 0.45);
  } else {
    add(hull, new T.SphereGeometry(1.296, 40, 26), dark);
    // A smooth blue pressure vessel under the separated shell sections.
    shell(hull, glass, 1.333, 1.22, PI, -0.16, PI + 0.16, 'glass', 24, 32);
    shell(hull, iron, 1.319, 1.52, PI, PI + 0.16, TAU - 0.16, 'metal', 16, 24);
    const count = freight ? 12 : 8,
      step = TAU / count;
    for (let i = 0; i < count; i++) {
      const a = i * step - H,
        b = a - step * 0.5,
        d = a + step * 0.5,
        r = freight ? 1.396 : 1.38;
      const gap = 0.013,
        edge = i === count / 2 ? 1.38 : i === 0 ? 1.92 : 1.68;
      const t = 0.491 + 0.085 * sin(a);
      shell(hull, iron, 1.353, t, edge + 0.04, b + 0.003, d - 0.003, 'metal');
      shell(hull, paint, r, t + 0.016, edge, b + gap, d - gap, skin);
      shell(hull, trim, r + 0.009, t + 0.024, t + 0.079, b + gap + 0.01, d - gap - 0.01, 'metal', 2);
      // Paired ceramic stripes, inspection marks and recessed fasteners.
      if (i === count / 2 || i === 0) {
        shell(hull, white, r + 0.009, t + 0.081, edge - 0.025, a - 0.202, a - 0.14, 'paint', 12, 3);
        shell(hull, white, r + 0.009, t + 0.081, edge - 0.025, a + 0.14, a + 0.202, 'paint', 12, 3);
        if (i === count / 2) {
          // Enamel stencil follows the curved armour instead of floating over it.
          const mask = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
          const line = [
            [0, 2, 1.6, 0.33],
            [0.78, 1, 0.33, 1.6],
            [0.78, -1, 0.33, 1.6],
            [0, -2, 1.6, 0.33],
            [-0.78, -1, 0.33, 1.6],
            [-0.78, 1, 0.33, 1.6],
            [0, 0, 1.6, 0.33],
          ];
          for (let k = 0; k < 2; k++) {
            const num = k ? (index + 1) % 10 : Math.floor((index + 1) / 10);
            line.forEach(([x, y, w, h], l) => {
              if (mask[num] & (1 << l)) {
                const phi = a - (x + 2.32 * (k - 0.5)) * 0.051,
                  theta = 0.916 + y * 0.041;
                shell(
                  hull,
                  white,
                  r + 0.013,
                  theta - h * 0.0205,
                  theta + h * 0.0205,
                  phi - w * 0.0255,
                  phi + w * 0.0255,
                  'paint',
                  2,
                  2,
                );
              }
            });
          }
        }
      } else {
        for (const k of [-1, 1]) {
          const phi = a + k * (step * 0.5 - 0.074),
            theta = t + 0.16;
          const x = sin(theta) * cos(phi),
            y = sin(theta) * sin(phi),
            z = cos(theta);
          const q = new T.Quaternion().setFromUnitVectors(unit, new V(x, y, z));
          cyl(hull, tyre, 0.035, 0.02, x * r, y * r, z * r, q, 0, 0, 'metal', 10);
          cyl(hull, chrome, 0.021, 0.024, x * r, y * r, z * r, q, 0, 0, 'metal', 6);
        }
      }
      if (i % 2 === 1) {
        for (let j = 0; j < 4; j++) {
          const v = t + 0.235 + j * 0.065;
          shell(hull, tyre, r + 0.012, v, v + 0.036, a - 0.14, a + 0.14, 'rubber', 2, 6);
          shell(hull, titanium, r + 0.015, v + 0.033, v + 0.042, a - 0.14, a + 0.14, 'metal', 1, 6);
        }
      }
    }
    // Upper inspection lights and double mullions on the panoramic windshield.
    for (const s of sides) {
      const a = H + s * 0.66;
      shell(hull, tyre, 1.35, 1.4, 2.29, a - 0.064, a + 0.064, 'rubber', 12, 2);
      shell(hull, titanium, 1.363, 1.4, 2.29, a - 0.03, a + 0.03, 'metal', 12, 2);
      const b = s === 1 ? 0 : PI;
      shell(hull, paint, 1.37, 1.7, 2.64, b - 0.19, b + 0.19, skin);
      shell(hull, light, 1.379, 2.23, 2.55, b - 0.064, b + 0.064, 'light');
      // Side raceways are mechanically independent of the pressure vessel.
      const x = 0.918 * s,
        rr = 1.014;
      ring(wheel, dark, rr, 0.13, x, 0, 0, 0, H, 0, 'rubber');
      ring(wheel, trim, rr, 0.062, x + s * 0.085, 0, 0, 0, H, 0, 'metal');
      ring(wheel, rubber ? tyre : paint, rr + 0.059, 0.078, x - s * 0.072, 0, 0, 0, H, 0, skin);
      cyl(wheel, iron, 0.937, 0.14, s * 1.02, 0, 0, 0, 0, H, 'metal', 40);
      cyl(wheel, tyre, 0.854, 0.15, s * 1.083, 0, 0, 0, 0, H, 'rubber', 40, 0.94);
      ring(wheel, titanium, 0.792, 0.044, s * 1.16, 0, 0, 0, H);
      ring(wheel, light, 0.7, 0.022, s * 1.204, 0, 0, 0, H, 0, 'light');
      const spokeCount = freight ? 10 : soft ? 6 : 8;
      for (let k = 0; k < 3; k++) {
        const a = (k * TAU) / 3 + 0.165;
        ring(wheel, white, rr + 0.059, 0.081, x - s * 0.072, 0, 0, 0, H, a, 'paint', 4, 0.237);
      }
      for (let j = 0; j < spokeCount; j++) {
        const a = (j * TAU) / spokeCount;
        box(
          wheel,
          paint,
          0.115,
          0.394,
          freight ? 0.36 : 0.245,
          s * 1.208,
          0.567 * cos(a),
          0.567 * sin(a),
          a,
          0,
          0,
          skin,
        );
        cyl(wheel, chrome, 0.045, 0.026, s * 1.277, 0.661 * cos(a), 0.661 * sin(a), 0, 0, H, 'metal', 6);
        if (freight || cleats || rubber || surface === 4 || surface === 8) {
          const blocks = cleats ? 3 : 2;
          for (let k = 0; k < blocks; k++) {
            const b = a + (k * TAU) / (blocks * spokeCount);
            box(
              wheel,
              freight ? trim : tyre,
              0.34,
              cleats ? 0.145 : 0.095,
              (cleats ? 4.8 : 5.55) / (blocks * spokeCount),
              0.755 * s,
              1.177 * cos(b),
              1.177 * sin(b),
              b,
              0,
              0,
              freight ? 'metal' : 'rubber',
            );
          }
        }
      }
      cyl(wheel, trim, 0.453, 0.177, s * 1.271, 0, 0, 0, 0, H, 'metal', 40);
      cyl(wheel, dark, 0.371, 0.203, s * 1.285, 0, 0, 0, 0, H);
      cyl(hull, paint, 0.27, 0.18, s * 1.327, 0, 0, 0, 0, H, skin);
      ring(hull, light, 0.215, 0.024, s * 1.419, 0, 0, 0, H, 0, 'light');
      cyl(hull, iron, 0.137, 0.14, s * 1.366, 0, 0, 0, 0, H, 'metal', 8);
      // Exposed suspension spring, axle clevis and fuel line.
      const z = 0.86;
      shaft(hull, titanium, 0.071, [0.96 * s, 0.74, z], [1.05 * s, -0.68, z]);
      shaft(hull, dark, 0.098, [0.96 * s, 0.74, z], [1.012 * s, 0.08, z]);
      for (let i = 0; i < 7; i++)
        ring(hull, caution, 0.089, 0.02, s * (1 + 0.004 * i), 0.047 - 0.07 * i, z, H, 0, 0, 'paint', 12);
      cable(
        hull,
        tyre,
        0.037,
        [
          [0.93 * s, 0.62, z],
          [1.14 * s, 0.37, z],
          [1.15 * s, -0.35, 0.75],
          [0.96 * s, -0.6, z],
        ],
        'rubber',
        10,
      );
      // Folding aerofoil with stepped root and a visibly swept leading edge.
      const wing = group(frame, 1.08 * s, 0.06, 0.03),
        span = index === 5 ? 2.42 : racing ? 1.5 : 1.15;
      blades.push({ wing, s });
      const panel = group(wing);
      panel.rotation.x = H;
      panel.scale.x = s;
      plate(
        panel,
        dark,
        [
          [0, -0.59],
          [span, 0.31],
          [span, 0.59],
          [0.38, 0.51],
          [0, 0.64],
        ],
        -0.055,
        0.11,
        'metal',
        0.028,
      );
      plate(
        panel,
        paint,
        [
          [0, -0.555],
          [span - 0.15, 0.29],
          [span - 0.15, 0.52],
          [0.4, 0.453],
          [0, 0.574],
        ],
        0.054,
        0.015,
        skin,
        0.009,
      );
      plate(
        panel,
        white,
        [
          [span - 0.44, 0.192],
          [span - 0.29, 0.258],
          [span - 0.29, 0.506],
          [span - 0.44, 0.498],
        ],
        0.075,
        0.01,
        'paint',
        0.006,
      );
      box(panel, light, 0.045, 0.276, 0.145, span, 0.45, 0, 0, 0, 0, 'light');
      cyl(wing, iron, 0.17, 1.13, 0, 0, 0, H);
      if (racing || index === 5 || surface === 5 || index === 8) {
        const fin = group(hull, 0.81 * s, 0.59, 0.2);
        fin.rotation.y = H;
        plate(
          fin,
          paint,
          [
            [-0.71, -0.047],
            [0.8, -0.15],
            [-0.57, 0.65],
            [-0.87, 0.65],
          ],
          -0.035,
          0.07,
          skin,
        );
        box(fin, light, 0.31, 0.05, 0.105, -0.72, 0.655, 0, 0, 0, 0, 'light');
      }
    }
    if ([4, 8, 12].includes(index) || [5, 6].includes(surface)) {
      for (const s of sides) {
        shaft(hull, trim, 0.135, [s * 0.59, -1.097, -0.91], [s * 0.59, -1.097, 0.96], 'metal', 14);
        shaft(hull, paint, 0.141, [s * 0.59, -1.097, -0.81], [s * 0.59, -1.097, 0.69], skin, 14);
      }
      ring(hull, tyre, 1.16, 0.12, 0, -0.771, 0, H, 0, 0, 'rubber');
    }
    if ([10, 13, 14].includes(index)) {
      const n = index === 14 ? 6 : 4;
      for (let j = 0; j < n; j++) {
        const a = (j * TAU) / n + PI / n;
        const x = 0.91 * cos(a),
          y = 0.91 * sin(a);
        cyl(hull, iron, 0.183, 0.372, x, y, 1.057, H);
        cyl(hull, dark, 0.147, 0.38, x, y, 1.063, H);
        ring(hull, light, 0.109, 0.024, x, y, 1.258, 0, 0, 0, 'light', 20);
      }
      if (index === 13) ring(wheel, light, 1.402, 0.034, 0, 0, 0, 0, H, 0, 'light');
    }
    // Aft bell, turbine, composite fan and spaced ceramic mounting shoes.
    const b = nozzle,
      lip = 1.37;
    cyl(engine, dark, b + 0.143, 0.258, 0, 0, 1.167, H, 0, 0, 'metal', 56, b + 0.201);
    ring(engine, chrome, b + 0.14, 0.028, 0, 0, 1.282, 0, 0, 0, 'metal', 56);
    cyl(engine, iron, b + 0.082, 0.121, 0, 0, 1.325, H, 0, 0, 'metal', 56, b + 0.125);
    ring(engine, tyre, b + 0.009, 0.089, 0, 0, lip, 0, 0, 0, 'rubber', 56);
    ring(engine, light, b + 0.013, 0.047, 0, 0, lip + 0.05, 0, 0, 0, 'light', 64);
    ring(engine, chrome, b - 0.075, 0.022, 0, 0, lip + 0.034);
    for (let i = 0; i < 16; i++) {
      const a = (TAU * i) / 16;
      const r = b + 0.137;
      box(
        engine,
        i % 4 === 0 ? white : trim,
        0.088,
        0.105,
        0.09,
        r * cos(a),
        r * sin(a),
        1.322,
        0,
        0.12,
        a,
        'metal',
      );
      cyl(engine, tyre, 0.023, 0.027, r * cos(a), r * sin(a), 1.372, H, 0, 0, 'metal', 6);
      const v = (b - 0.056) * 0.585;
      // Vertices are transformed into the rotor before baking to keep one draw.
      const q = new T.Quaternion().setFromEuler(new T.Euler(0.46, 0, a + 0.42, 'ZXY'));
      add(
        rotor,
        new T.BoxGeometry((b - 0.07) * 0.8, 0.13, 0.029),
        i % 2 ? dark : titanium,
        v * cos(a),
        v * sin(a),
        1.393,
        q,
      );
    }
    cyl(rotor, dark, b * 0.42, 0.105, 0, 0, 1.403, H);
    ring(rotor, light, b * 0.295, 0.019, 0, 0, 1.458, 0, 0, 0, 'light', 28);
    cyl(rotor, chrome, b * 0.17, 0.075, 0, 0, 1.434, H, 0, 0, 'metal', 10);
    cyl(jet, light, 0.035, 2.5, 0, 0, 2.71, H, 0, 0, 'light', 16, b - 0.088);
    for (let j = 0; j < 7; j++) {
      const a = (j * TAU) / 7;
      cyl(jet, white, 0.023, 1.89, cos(a) * b * 0.47, sin(a) * b * 0.47, 2.417, H, 0, 0, 'light', 8, 0.084);
    }
    // Fixed fracture paths appear as armour and canopy integrity decline.
    for (let k = 0; k < 16; k++) {
      const a = k * 3.9,
        t = 0.73 + 0.22 * sin(k * 31);
      const points = [];
      for (let j = 0; j < 4; j++) {
        const u = t + j * 0.072,
          v = a + j * 0.055 + 0.02 * sin(j * 7 + k);
        points.push([1.408 * sin(u) * cos(v), 1.408 * sin(u) * sin(v), 1.408 * cos(u)]);
      }
      cable(scars, k % 2 ? iron : chrome, 0.008, points, 'metal', 4);
    }
    for (let k = 0; k < 7; k++) {
      const points = [];
      for (let j = 0; j < 6; j++) {
        const t = 2.11 + 0.105 * j * cos(0.87 * k) + 0.024 * sin(3 * j + k),
          a = 1.72 + 0.125 * j * sin(0.87 * k) + 0.03 * cos(k + j * 5);
        points.push([1.344 * sin(t) * cos(a), 1.344 * sin(t) * sin(a), 1.344 * cos(t)]);
      }
      cable(cracks, chrome, 0.006, points, 'metal', 6);
    }
  }
  bake();
  let spread = 0,
    thrust = 0,
    spin = 0;
  const alignment = new T.Quaternion();
  root.userData.update = (dt, r, wings = false, boost = false, damage = 0, heading = 0, install = 0) => {
    const blend = 1 - Math.exp(-Math.min(0.12, dt) * 12);
    spread += ((wings ? 1 : 0) - spread) * blend;
    thrust += ((boost ? 1 : 0) - thrust) * blend;
    spin += dt * (2 + thrust * 30);
    // Axis angles come from the contact solver. The gimbal keeps the aft
    // nozzle oriented against travel while the drive spools up.
    frame.rotation.set(r?.x || 0, (r?.y || 0) - heading, r?.z || 0, 'YXZ');
    frame.quaternion.slerp(alignment.setFromAxisAngle(unit, -heading), thrust);
    wheel.rotation.x = (r?.x || 0) * thrust;
    wheel.rotation.y = 0.085 * Math.sin(r?.y || 0) * thrust;
    rotor.rotation.z = spin;
    engine.position.z = 0.144 * thrust + 0.47 * install;
    wheel.scale.setScalar(1 + 0.18 * install);
    hull.scale.z = 1 - 0.062 * Math.max(0, damage - 0.18);
    for (const { wing, s } of blades) {
      wing.scale.x = 0.008 + spread * (s === 1 ? 1 : 1 - 0.46 * damage);
      wing.visible = spread > 0.04;
      wing.rotation.z = s * (0.12 + 1.02 * (1 - spread)) - (s === 1 ? 0.05 : 0.59) * damage;
    }
    jet.visible = thrust > 0.065;
    jet.scale.z = 0.7 + thrust * (0.31 + 0.13 * Math.sin(spin * 7));
    jet.position.z = (1 - jet.scale.z) * 1.46;
    scars.visible = damage > 0.16;
    cracks.visible = damage > 0.44;
  };
  root.userData.update(0);
  return root;
}

// The deck datum is one capsule radius below zero. The throat and its
// trunnions are separate from the rotating release assembly.
export function makeStation(type = 0, lod = false) {
  const root = group(),
    { bake, box, cyl, ring, shaft, cable, coil, plate } = batch(lod);
  const accent =
    [amber, 0x46bcf1, hot, 0xee4d27, 0xf3a325, white, 0x7dcbbf, 0x4486e7, 0xff6e23, 0x76d198, 0xedb737, 0xc182f8][
      type
    ] || amber;
  const signal = type === 11 ? 0xf5a0ff : type === 7 ? 0x86fbae : ice;
  const sides = [-1, 1],
    deck = -1.45;
  root.name = 'Booster ' + String(type + 1).padStart(2, '0');
  cyl(root, iron, 6.8, 0.68, 0, -2.44, -0.8, 0, 0, 0, 'metal', 16, 5.6);
  cyl(root, dark, 5.69, 0.36, 0, -2.95, -0.8, 0, 0, 0, 'metal', 16);
  ring(root, signal, 6.32, 0.068, 0, -2.326, -0.8, H, 0, 0, 'light', lod ? 18 : 48);
  box(root, iron, 5.24, 0.72, 15.92, 0, deck - 0.518, -3.26);
  if (lod) {
    for (const s of sides) {
      box(root, accent, 1.18, 1.25, 16.3, s * 2.86, -0.956, -3.51);
      box(root, signal, 0.32, 0.055, 15, s * 2.63, -0.292, -3.51, 0, 0, 0, 'light');
      box(
        root,
        iron,
        0.91,
        type === 8 ? 14 : 4.5,
        s === 1 ? 1.15 : 1.1,
        s * 4.85,
        type === 8 ? 4.95 : 0.07,
        -5.12,
      );
    }
    if (type === 1 || type === 11) ring(root, signal, 4.91, 0.42, 0, 1.76, -6.1, 0, 0, 0, 'light', 18);
    bake();
    root.userData.update = () => {};
    return root;
  }
  const guide = group(root),
    throat = group(root),
    sled = group(root),
    jaws = [];
  const piston = group(root),
    spring = group(root),
    status = group(root),
    gauge = group(root);
  const track = group(root),
    carriage = group(root),
    rotor = group(root),
    cables = [];
  // Circular slewing bearing and anchored outriggers.
  cyl(root, dark, 6.54, 0.17, 0, -2.026, -0.8, 0, 0, 0, 'metal', 40);
  ring(root, titanium, 6.35, 0.113, 0, -1.946, -0.8, H, 0, 0, 'metal', 44);
  for (let j = 0; j < 36; j++) {
    const a = (TAU * j) / 36;
    box(
      root,
      j % 3 === 0 ? accent : iron,
      0.76,
      0.17,
      0.59,
      5.98 * cos(a),
      -1.894,
      5.98 * sin(a),
      0,
      -a,
      0,
      'paint',
    );
    cyl(root, titanium, 0.096, 0.215, 5.859 * cos(a), -1.884, 5.859 * sin(a), 0, 0, 0, 'metal', 6);
  }
  box(root, tyre, 2.84, 0.135, 15.95, 0, deck - 0.147, -3.26);
  for (let j = 0; j < 29; j++) {
    const z = 4.42 - 0.55 * j;
    box(root, j % 4 === 0 ? iron : 0x384351, 2.605, 0.102, 0.513, 0, deck - 0.068, z);
    for (const s of sides) {
      box(root, dark, 0.405, 0.067, 0.539, 1.054 * s, deck - 0.005, z);
      box(root, titanium, 0.265, 0.036, 0.081, 1.054 * s, deck + 0.028, z - 0.188);
      if (j % 4 === 2) box(root, white, 0.185, 0.037, 1.006, s * 0.376, deck + 0.001, z, 0, s * 0.976, 0, 'paint');
    }
  }
  // Sliding launch shuttle, spindle and recessed centering cushion.
  box(sled, tyre, 3.05, 0.19, 2.91, 0, deck + 0.003, 0);
  cyl(sled, dark, 1.37, 0.081, 0, deck + 0.132, 0, 0, 0, 0, 'metal', 28);
  ring(sled, signal, 1.28, 0.036, 0, deck + 0.178, 0, H, 0, 0, 'light');
  ring(sled, chrome, 1.395, 0.061, 0, deck + 0.162, 0, H);
  for (const s of sides) {
    // Parallel runners with replaceable friction strips, ribbed access covers,
    // tapered support webs and a continuous blue guide light.
    box(root, dark, 0.557, 0.212, 16.25, 1.58 * s, deck - 0.05, -3.318);
    box(root, chrome, 0.171, 0.191, 16.24, 1.451 * s, deck + 0.035, -3.318);
    box(root, signal, 0.062, 0.047, 15.972, 1.611 * s, deck + 0.063, -3.318, 0, 0, 0, 'light');
    box(root, tyre, 0.945, 0.72, 16.05, 2.21 * s, -1.463, -3.267);
    box(root, accent, 0.46, 0.044, 15.89, 2.258 * s, -1.097, -3.248, 0, 0, 0, 'paint');
    for (let j = 0; j < 44; j++) {
      const z = 4.474 - 0.36 * j;
      box(root, dark, 0.179, 0.033, 0.512, 2.259 * s, -1.073, z, 0, s * 0.942, 0);
    }
    for (let j = 0; j < 13; j++) {
      const z = 4.065 - 1.212 * j;
      box(root, iron, 0.118, 0.072, 1.184, 1.956 * s, -1.11, z);
      box(root, chrome, 0.063, 0.054, 0.701, 1.956 * s, -1.067, z);
      cyl(root, tyre, 0.042, 0.043, s * 1.955, -1.061, z - 0.48, 0, 0, 0, 'metal', 6);
      cyl(root, tyre, 0.042, 0.043, s * 1.955, -1.061, z + 0.48, 0, 0, 0, 'metal', 6);
    }
    box(root, dark, 0.51, 0.57, 15.6, 2.81 * s, -1.74, -3.252);
    box(root, iron, 0.22, 0.24, 12.39, 3.76 * s, -1.71, -3.25);
    for (let j = 0; j < 8; j++) {
      const z = 2.16 - 1.46 * j;
      box(root, titanium, 1.15, 0.115, 0.16, 3.218 * s, -1.702, z);
      box(root, iron, 0.08, 0.09, 1.729, 3.241 * s, -1.682, z - 0.73, 0, 0.552 * (j % 2 ? -s : s), 0);
    }
    // Telescoping clamp arms pivot out of the way just before release.
    const jaw = group(throat, 1.658 * s, -1.143, 0.008);
    jaw.scale.x = s;
    jaws.push(jaw);
    plate(
      jaw,
      dark,
      [
        [-0.269, -0.175],
        [0.245, -0.149],
        [0.428, 0.435],
        [0.285, 1.268],
        [-0.062, 1.442],
        [-0.215, 1.018],
        [-0.173, 0.522],
      ],
      -0.343,
      0.686,
      'metal',
      0.067,
    );
    plate(
      jaw,
      accent,
      [
        [-0.132, 0.092],
        [0.184, 0.042],
        [0.331, 0.446],
        [0.215, 1.131],
        [-0.017, 1.281],
        [-0.112, 1.045],
        [0.006, 0.491],
      ],
      0.408,
      0.064,
      'paint',
      0.022,
    );
    box(jaw, tyre, 0.202, 0.452, 0.819, -0.167, 1.136, 0.008, 0, 0, 0.116, 'rubber');
    cyl(jaw, chrome, 0.259, 0.942, 0, 0.079, 0.032, H, 0, 0, 'metal', 18);
    cyl(jaw, dark, 0.198, 0.986, 0, 0.079, 0.032, H, 0, 0, 'metal', 18);
    cyl(jaw, titanium, 0.116, 1.009, 0, 0.079, 0.032, H, 0, 0, 'metal', 6);
    cyl(jaw, iron, 0.159, 0.993, 0.04, 1.038, 0.008, H, 0, 0, 'metal', 12);
    cyl(jaw, signal, 0.086, 1.023, 0.04, 1.038, 0.008, H, 0, 0, 'light', 12);
    shaft(jaw, titanium, 0.097, [0.239, 0.346, 0.4], [0.126, 0.878, 0.4]);
    // Outboard recoil cylinders and charged coil assembly.
    let x = 3.174 * s;
    cyl(root, tyre, 0.477, 2.265, x, -0.725, 2.565, H);
    cyl(root, accent, 0.572, 1.879, x, -0.725, 2.561, H, 0, 0, 'paint');
    cyl(root, iron, 0.401, 0.286, x, -0.725, 3.661, H);
    cyl(root, tyre, 0.315, 0.3, x, -0.725, 3.703, H);
    ring(root, signal, 0.235, 0.043, x, -0.725, 3.841, 0, 0, 0, 'light', 24);
    cyl(root, titanium, 0.13, 0.228, x, -0.725, 3.777, H, 0, 0, 'metal', 8);
    for (let j = 0; j < 5; j++) box(root, dark, 0.242, 0.054, 0.078, x, -0.157, 1.947 + j * 0.168, 0.28);
    cyl(root, chrome, 0.304, 9.17, x, -0.725, -2.562, H);
    for (const z of [3.482, 3.047, 1.672, 1.292, -6.81, -7.1]) {
      cyl(root, iron, 0.626, 0.233, x, -0.725, z, H);
      ring(root, titanium, 0.614, 0.051, x, -0.725, z + 0.095, 0, 0, 0, 'metal', 24);
    }
    if (type === 0 || type === 5 || type === 10) {
      coil(spring, accent, x, -0.725, 0, 0.454, 0.114, 7.803, type === 0 ? 12 : 8);
    } else {
      cyl(root, dark, 0.461, 6.787, x, -0.725, -2.776, H);
      for (let k = 0; k < 6; k++) {
        cyl(root, accent, 0.504, 0.112, x, -0.725, 0.23 - k * 1.23, H, 0, 0, 'paint');
        ring(root, signal, 0.455, 0.025, x, -0.725, 0.44 - k * 1.23, 0, 0, 0, 'light', 24);
      }
    }
    cyl(piston, iron, 0.626, 0.38, x, -0.725, -6.612, H);
    cyl(piston, signal, 0.545, 0.049, x, -0.725, -6.394, H, 0, 0, 'light');
    cyl(piston, titanium, 0.26, 4.47, x, -0.725, -8.989, H);
    box(piston, iron, 0.875, 0.322, 1.102, s * 2.871, -0.639, -6.482);
    // Directional shoes and luminous gauge travel on the side rails.
    box(guide, iron, 0.27, 0.519, 9.325, s * 2.492, -0.788, -5.801);
    box(guide, tyre, 0.145, 0.189, 9.325, s * 2.458, -0.523, -5.801);
    box(guide, accent, 0.076, 0.072, 9.325, s * 2.451, -0.41, -5.801, 0, 0, 0, 'paint');
    for (const z of [-1.33, -4.25, -7.21, -10.11]) {
      cyl(guide, chrome, 0.081, 2.277, s * 2.492, -2.064, z);
      cyl(root, iron, 0.127, 0.873, s * 2.492, -1.565, z);
      box(guide, iron, 0.367, 0.527, 0.271, s * 2.492, -0.833, z);
      cyl(guide, titanium, 0.107, 0.417, s * 2.492, -0.842, z, 0, 0, H, 'metal', 8);
    }
    for (let j = 0; j < 13; j++) {
      const z = -1.63 - j * 0.704;
      box(guide, signal, 0.111, 0.064, 0.457, s * 2.449, -0.393, z, 0, 0, 0, 'light');
    }
    box(gauge, signal, 0.076, 0.062, 6.51, s * 1.788, -1.217, -3.255, 0, 0, 0, 'light');
    for (let j = 0; j < 4; j++) {
      box(status, white, 0.124, 0.057, 0.706, s * 0.282, -1.33, -0.881 * j, 0, s * 0.878, 0, 'light');
    }
    // Reinforced fin towers double as tether anchors for the sling and boom.
    const mast = group(root, 4.646 * s, -1.865, -5.64);
    mast.scale.x = s;
    plate(
      mast,
      iron,
      [
        [-0.76, 0],
        [0.684, 0],
        [0.796, 2.87],
        [0.363, 3.646],
        [-0.318, 3.646],
        [-0.69, 2.373],
      ],
      -0.718,
      1.436,
      'metal',
      0.093,
    );
    plate(
      mast,
      accent,
      [
        [-0.6, 0.26],
        [0.539, 0.26],
        [0.668, 2.78],
        [0.285, 3.46],
        [-0.239, 3.46],
        [-0.57, 2.344],
      ],
      0.822,
      0.148,
      'paint',
      0.046,
    );
    plate(
      mast,
      dark,
      [
        [-0.41, 0.582],
        [0.384, 0.582],
        [0.412, 2.565],
        [0.199, 2.995],
        [-0.257, 2.995],
        [-0.398, 2.409],
      ],
      1.006,
      0.075,
      'metal',
      0.024,
    );
    for (let j = 0; j < 6; j++) box(mast, titanium, 0.578, 0.087, 0.186, -0.019, 0.837 + j * 0.202, 1.126, 0.204);
    box(mast, signal, 0.132, 0.744, 0.083, -0.052, 2.494, 1.144, 0, 0, 0, 'light');
    shaft(mast, iron, 0.115, [0.55, 0.42, 0.53], [0.55, 4.579, 0.53]);
    cyl(mast, white, 0.091, 1.694, 0.55, 4.859, 0.53);
    cyl(mast, hot, 0.155, 0.168, 0.55, 5.732, 0.53, 0, 0, 0, 'light', 12);
    shaft(root, iron, 0.181, [s * 4.646, 0.682, -5.269], [s * 4.237, -1.617, -1.284]);
    shaft(root, chrome, 0.13, [s * 4.646, 1.174, -5.269], [s * 4.237, -1.617, -1.284]);
    cable(
      root,
      tyre,
      0.086,
      [
        [s * 4.09, 0.873, -5.269],
        [s * 3.888, -0.747, -3.3],
        [s * 4.225, -1.205, 0.722],
        [s * 3.27, -0.618, 2.473],
      ],
      'rubber',
    );
    cable(
      root,
      caution,
      0.049,
      [
        [s * 4.021, 0.742, -5.269],
        [s * 3.85, -0.891, -3.3],
        [s * 4.107, -1.372, 0.722],
        [s * 3.215, -0.736, 2.473],
      ],
      'paint',
    );
    cable(
      root,
      dark,
      0.068,
      [
        [s * 4.93, 1.642, -5.269],
        [s * 4.215, -0.043, -7.859],
        [s * 2.86, -0.824, -10.57],
      ],
      'rubber',
    );
  }
  // Modules share a transfer carriage but have distinct release mechanisms.
  if (type === 1 || type === 11) {
    const gates = type === 1 ? 3 : 1,
      radius = type === 1 ? 3.924 : 4.806;
    for (let i = 0; i < gates; i++) {
      const z = -3.48 - i * 3.337;
      ring(carriage, iron, radius, 0.352, 0, 0, z);
      ring(carriage, accent, radius + 0.149, 0.191, 0, 0, z + 0.293, 0, 0, 0, 'paint');
      ring(carriage, signal, radius - 0.332, 0.079, 0, 0, z + 0.074, 0, 0, 0, 'light');
      for (let j = 0; j < 12; j++) {
        const a = (j * TAU) / 12;
        box(rotor, dark, 0.897, 0.664, 1.011, radius * cos(a), radius * sin(a), z, 0, 0, a);
        box(rotor, signal, 0.579, 0.299, 0.062, radius * cos(a), radius * sin(a), z + 0.532, 0, 0, a, 'light');
      }
    }
    carriage.add(rotor);
  } else if ([2, 7, 9].includes(type)) {
    const radius = type === 2 ? 5.43 : 4.67;
    ring(rotor, dark, radius, 0.349, 0, -1.603, 0, H);
    ring(rotor, signal, radius - 0.126, 0.058, 0, -1.271, 0, H, 0, 0, 'light');
    const count = type === 2 ? 8 : type === 7 ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const a = (i * TAU) / count;
      box(rotor, iron, radius, 0.193, 0.82, 0.5 * radius * cos(a), -1.671, 0.5 * radius * sin(a), 0, -a);
      box(rotor, accent, 1.71, 0.86, 0.918, radius * cos(a), -1.271, radius * sin(a), 0, -a, 0, 'paint');
      if (type === 9) {
        box(rotor, iron, 0.59, 2.321, 0.652, radius * cos(a), -0.071, radius * sin(a), 0, -a);
        cyl(rotor, accent, 0.509, 1.661, radius * cos(a), 0.746, radius * sin(a), 0, 0, 0, 'paint');
      }
    }
  } else if (type === 3) {
    for (const s of sides) {
      const band = group(root, s * 4.646, 1.592, -5.62);
      box(band, tyre, 0.264, 0.219, 1, 0, 0, 0.5, 0, 0, 0, 'rubber');
      box(band, accent, 0.088, 0.237, 1, 0, 0, 0.5, 0, 0, 0, 'paint');
      cables.push({ band, s, end: new V() });
    }
  } else if (type === 4 || type === 6 || type === 8) {
    for (const s of sides) {
      const x = 3.85 * s;
      if (type === 8) {
        box(root, dark, 0.864, 18.78, 1.48, x, 7.29, -0.551);
        box(root, accent, 0.536, 18.78, 0.37, x, 7.29, 0.279, 0, 0, 0, 'paint');
        box(root, signal, 0.185, 18.32, 0.41, x, 7.29, 0.318, 0, 0, 0, 'light');
        for (let k = 0; k < 5; k++) box(root, iron, 1.49, 0.443, 2.203, x, 1.166 + k * 3.555, -0.551);
        box(carriage, iron, 1.886, 1.367, 2.318, x, 0.395, -0.551);
        box(carriage, signal, 1.213, 0.382, 0.068, x, 0.395, 0.653, 0, 0, 0, 'light');
      } else {
        const gas = type === 6;
        for (let j = 0; j < (gas ? 3 : 1); j++) {
          const z = gas ? -0.5 - j * 1.406 : -2.2;
          cyl(root, iron, 0.581, 3.119, x, -0.131, z);
          cyl(root, gas ? white : accent, 0.605, 2.39, x, -0.137, z, 0, 0, 0, 'paint');
          cyl(root, dark, 0.637, 0.203, x, 1.272, z);
          cyl(carriage, chrome, 0.364, 2.956, x, 0.401, z);
          cyl(carriage, accent, 0.536, 0.339, x, 1.796, z, 0, 0, 0, 'paint');
          ring(carriage, signal, 0.544, 0.057, x, 1.717, z, H, 0, 0, 'light', 24);
          if (gas)
            cable(
              carriage,
              iron,
              0.086,
              [
                [x, 1.976, z],
                [x + 0.68 * s, 2.427, z],
                [x + 0.903 * s, 0.34, z],
              ],
              'metal',
            );
        }
      }
    }
  } else if (type === 5 || type === 10) {
    for (let i = 0; i < 20; i++) {
      box(track, iron, 3.31, 0.163, 0.432, 0, -1.435, -1.559 - i * 0.485);
      box(
        track,
        i % 3 === 0 ? accent : titanium,
        3.282,
        0.074,
        0.087,
        0,
        -1.335,
        -1.786 - i * 0.485,
        0,
        0,
        0,
        'paint',
      );
    }
    for (const s of sides) {
      box(track, dark, 0.34, 0.52, 10.1, s * 1.76, -1.27, -6.242);
      box(track, signal, 0.09, 0.08, 9.906, s * 1.76, -0.983, -6.242, 0, 0, 0, 'light');
    }
  }
  bake();
  let prev = 0,
    fire = -10;
  root.userData.update = (time = 0, elevation = 0.4, charge = 0, power = 0.8) => {
    if (charge > 0.97 || (prev > 0.58 && charge < prev - 0.24)) fire = time;
    prev = charge;
    const recoil = time < fire ? 0 : Math.max(0, 1 - 4.6 * (time - fire));
    const release = Math.max(recoil, Math.min(1, Math.max(0, (charge - 0.67) * 3.2)));
    const compression = (1 - release) * (0.07 + 0.168 * power + 0.452 * charge);
    throat.rotation.x = 0.81 * elevation;
    guide.rotation.x = Math.max(0, Math.min(0.181, 0.32 * elevation));
    for (const j of jaws) j.rotation.z = -0.155 - 0.97 * release + 0.104 * charge;
    spring.position.z = 1.227;
    spring.scale.z = 1 - compression;
    piston.position.z = 7.803 * compression;
    sled.position.z = (1 - release) * 0.483 * charge - 1.636 * recoil;
    gauge.scale.z = 0.23 + power * 0.77;
    status.position.z = -1.27 - ((time * (1.7 + charge * 4)) % 6.358);
    if (type === 1 || type === 11) {
      carriage.rotation.x = elevation;
      rotor.rotation.z = (type === 11 ? -1 : 1) * (time * 0.61 + charge * 1.86);
    } else if (type === 2 || type === 7 || type === 9) {
      rotor.rotation.y = time * (type === 2 ? 2.76 : type === 7 ? 0.325 : 1.31);
    } else if (type === 3) {
      for (const { band, s, end } of cables) {
        end.set(1.25 * s, -0.341, 0.236 + charge * 1.65 - 5.13 * release);
        end.sub(band.position);
        band.scale.z = end.length();
        band.quaternion.setFromUnitVectors(fwd, end.normalize());
      }
    } else if (type === 4 || type === 6 || type === 8) {
      carriage.position.y =
        type === 8
          ? release * 14.63 + charge * 0.725
          : type === 4
            ? release * 2.2 + charge * 0.86
            : charge * 0.47 + 0.03 * sin(time * 8);
    } else if (type === 5) track.rotation.x = Math.min(0.397, elevation) * (0.7 + 0.3 * power) + 0.08 * charge;
    else if (type === 10) track.position.z = -((time * 2.4 + charge * 3.72) % 1.455);
  };
  root.userData.update();
  return root;
}
const fwd = new V(0, 0, 1);

// Stabilized internal pressure frame. Its forward scale follows the camera's
// lens to keep both light bars in reach of the pilot's peripheral vision.
export function makeCockpit() {
  const frame = group(),
    { bake, box, shaft, plate, cyl, cable } = batch(true);
  const levels = [],
    fracture = group(frame);
  frame.name = 'Flight deck';
  for (const s of [-1, 1]) {
    const side = group(frame);
    side.scale.x = s;
    const tint = s < 0 ? ice : amber;
    const path = [
      [0.372, 0.934],
      [0.717, 0.874],
      [0.895, 0.565],
      [0.927, 0.291],
      [0.927, -0.314],
      [0.837, -0.592],
      [0.626, -0.836],
      [0.332, -0.894],
    ];
    for (let i = 1; i < path.length; i++) {
      const [x1, y1] = path[i - 1],
        [x2, y2] = path[i];
      shaft(side, tyre, 0.059, [x1, y1, -1], [x2, y2, -1]);
      shaft(side, titanium, 0.008, [x1 - 0.041, y1, -1.02], [x2 - 0.041, y2, -1.02]);
      shaft(side, iron, 0.024, [x1 - 0.033, y1, -0.985], [x2 - 0.033, y2, -0.985]);
      if (i % 2 === 1) shaft(side, tint, 0.005, [x1 - 0.025, y1, -0.949], [x2 - 0.025, y2, -0.949], 'light', 6);
      cyl(side, chrome, 0.017, 0.049, x2 - 0.031, y2, -0.942, H, 0, 0, 'metal', 8);
      cyl(side, dark, 0.009, 0.056, x2 - 0.031, y2, -0.94, H, 0, 0, 'metal', 6);
    }
    plate(
      side,
      iron,
      [
        [0.768, 0.331],
        [0.863, 0.526],
        [0.968, 0.453],
        [0.968, -0.441],
        [0.854, -0.49],
        [0.768, -0.335],
      ],
      -0.977,
      0.052,
      'metal',
      0.011,
    );
    plate(
      side,
      dark,
      [
        [0.776, 0.286],
        [0.825, 0.376],
        [0.844, 0.343],
        [0.844, -0.329],
        [0.818, -0.375],
        [0.776, -0.295],
      ],
      -0.916,
      0.013,
      'metal',
      0.004,
    );
    box(side, tyre, 0.029, 0.572, 0.014, 0.801, 0, -0.898);
    const level = group(side, 0.801, -0.283, -0.89);
    levels.push(level);
    box(level, tint, 0.019, 0.562, 0.005, 0, 0.281, 0, 0, 0, 0, 'light');
    for (let i = 0; i <= 12; i++)
      box(
        side,
        i % 3 === 0 ? chrome : iron,
        i % 3 === 0 ? 0.019 : 0.009,
        0.005,
        0.007,
        0.769,
        -0.28 + 0.0467 * i,
        -0.904,
      );
    for (let i = 0; i < 4; i++)
      box(side, amber, 0.024, 0.071, 0.016, 0.696 + i * 0.021, -0.714 + 0.028 * i, -0.943, 0, 0, -0.32, 'paint');
    plate(
      side,
      dark,
      [
        [0, -0.781],
        [0.461, -0.733],
        [0.582, -0.816],
        [0.586, -1.1],
        [0, -1.1],
      ],
      -1.055,
      0.073,
      'metal',
      0.009,
    );
    for (let j = 0; j < 7; j++)
      box(side, iron, 0.019, 0.072, 0.016, 0.302 + j * 0.025, -0.809 + j * 0.002, -0.974, 0.02, 0, 0.279);
  }
  for (let k = 0; k < 7; k++) {
    const points = [];
    for (let j = 0; j < 6; j++) {
      const a = k * 0.91 + 0.127 * sin(j * 4.1 + k);
      points.push([0.61 + 0.024 * j * cos(a), 0.397 + 0.046 * j * sin(a), -1.011]);
    }
    cable(fracture, 0xd8effa, 0.00108, points, 'light', 6);
  }
  bake();
  frame.visible = false;
  frame.userData.update = (camera, on, hp = 100, energy = 100) => {
    frame.visible = on;
    if (!on) return;
    frame.position.copy(camera.position);
    frame.quaternion.copy(camera.quaternion);
    const lens = 0.475 * Math.tan((camera.fov * PI) / 360);
    frame.scale.set(lens * camera.aspect, lens, 0.475);
    levels[0].scale.y = Math.max(0.001, energy * 0.01);
    levels[1].scale.y = Math.max(0.001, hp * 0.01);
    fracture.visible = hp < 56;
  };
  return frame;
}
