// SI units, right-handed, +Y up, course heading zero along -Z.
// A sphere has scalar inertia, so angular impulses can be integrated in world
// axes. The cockpit is stabilized separately from the shell in the renderer.
import * as T from './vendor/three.module.min.js';
import { ground, water, material, buildingAt } from './landscape.js';

const V = T.Vector3;
const { PI, sin, cos, abs, min, max, sqrt, exp, atan2, hypot } = Math;
const R = 1.45,
  AREA = PI * R * R,
  TAU = PI * 2;
const clamp = (x, lo, hi) => min(hi, max(lo, x));
const limit = (x) => clamp(x, -1, 1);
const toRadians = (deg) => (deg * PI) / 180;
const idle = () => {};

// Mass (kg), clean Cd, grip, restitution multiplier, protection,
// control authority, planing, lift coefficient, electric drive.
const hulls = [
  [1060, 0.34, 1.0, 1.0, 1.0, 1.0, 1.0, 0.08, 1.0], // Scout
  [1660, 0.396, 0.95, 0.9, 2.25, 0.84, 0.81, 0.06, 0.9], // Juggernaut
  [990, 0.192, 0.78, 0.84, 0.82, 1.09, 0.98, 0.1, 1.14], // Velocity
  [1120, 0.376, 1.11, 1.41, 1.12, 0.93, 1.07, 0.08, 1.06], // Springback
  [980, 0.293, 0.87, 1.03, 0.9, 1.08, 1.66, 0.11, 0.95], // Skipper
  [938, 0.232, 0.76, 0.83, 0.78, 1.16, 1.14, 0.35, 0.82], // Glider
  [820, 0.237, 0.8, 0.86, 0.68, 1.32, 0.98, 0.09, 1.38],
  [1320, 0.361, 1.6, 0.77, 1.3, 1.02, 0.86, 0.06, 1.55],
  [1020, 0.269, 0.61, 0.94, 0.93, 0.98, 1.26, 0.09, 1.08],
  [1800, 0.427, 1.38, 0.68, 2.01, 0.81, 0.75, 0.04, 1.23],
  [1140, 0.301, 1.16, 0.63, 1.1, 1.41, 1.07, 0.17, 1.01],
  [1730, 0.368, 1.12, 0.86, 1.95, 0.76, 0.76, 0.04, 0.97],
  [1080, 0.349, 1.18, 1.13, 1.61, 1.13, 1.13, 0.09, 1.01],
  [1290, 0.282, 1.06, 0.96, 1.29, 1.16, 0.97, 0.11, 1.03],
  [1180, 0.314, 0.89, 0.95, 0.99, 1.68, 0.94, 0.13, 1.07],
];
// Added mass, grip, rebound, protection, Cd and planing multipliers.
const skins = [
  [0, 0.84, 1.0, 1.07, 1.0, 1.0],
  [63, 1.33, 1.19, 1.06, 1.06, 1.01],
  [-77, 0.95, 0.97, 1.04, 0.96, 1.01],
  [51, 1.16, 0.78, 1.39, 1.08, 0.95],
  [52, 1.47, 0.87, 1.01, 1.12, 0.94],
  [34, 0.64, 0.97, 0.96, 1.02, 1.09],
  [40, 0.76, 0.95, 0.91, 0.98, 1.43],
  [122, 1.61, 0.82, 1.16, 1.14, 0.81],
  [236, 1.13, 0.79, 1.75, 1.09, 0.77],
];

export function spec(index = 0, surface = 0, mods = {}) {
  const [kg, cd, mu, e, plate, jets, hull, wing, drive] = hulls[index] || hulls[0];
  const [extra, grip, spring, armor, rough, skim] = skins[surface] || skins[0];
  const {
    frame = 0,
    ballast = 0,
    shock = 0,
    padding = 0,
    roll = 0,
    gyro = 0,
    thruster = 0,
    fins = 0,
    wings = 0,
    brake = 0,
    recovery = 0,
  } = mods;
  const mass =
    kg +
    extra +
    ballast +
    43 * frame +
    19 * shock +
    25 * padding +
    18 * roll +
    15 * gyro +
    29 * thruster +
    11 * fins +
    31 * wings +
    14 * brake +
    21 * recovery;
  return {
    index,
    surface,
    mass,
    drag: cd * rough * (1 - 0.067 * fins + 0.027 * wings + 0.02 * roll),
    grip: mu * grip * (1 + 0.12 * roll),
    bounce: e * spring * (1 - 0.083 * shock - 0.03 * padding),
    armor: plate * armor * (1 + 0.22 * frame + 0.17 * padding + 0.16 * shock),
    ski: index === 8 || surface === 5,
    thrust: jets * (1 + 0.23 * thruster + 0.09 * fins),
    lift: wing + 0.079 * wings + 0.017 * fins,
    drive: drive * (1 + 0.23 * roll) * (surface === 7 ? 1.24 : 1),
    gyro: (index === 10 ? 1.5 : 1) + 0.28 * gyro + 0.09 * fins,
    brake: 1 + 0.34 * brake + (index === 10 ? 0.29 : 0),
    skip: hull * skim,
    recovery: 1 + 0.27 * recovery,
    inertia: clamp(0.61 - 0.00049 * ballast + 0.011 * frame, 0.44, 0.67),
    magnet: index === 13,
    crush: index === 11 ? 1.5 : index === 9 ? 1.21 : 1,
  };
}

export function makeBody(specification, position) {
  return {
    spec: specification,
    p: new V().copy(position),
    v: new V(),
    rot: new V(),
    omega: new V(),
    energy: 100,
    hp: 100,
    wet: false,
    grounded: false,
    gear: false,
    buffs: {},
    surface: 'air',
    age: 0,
    airtime: 0,
    accel: 0,
    launchSpeed: 0,
    launchEnergy: 0,
    _flip: 0,
    _roll: 0,
    _hop: 0,
    _skip: 0,
    _hit: 0,
    _axis: new V(0, 1, 0),
    _spin: false,
    _contact: false,
  };
}
export function gravity(c) {
  if (c.physics === 3) return clamp(c.gravity ?? 9.81, 0.2, 40);
  if (c.world === 13) return 1.62;
  return c.physics === 0 ? 9.1 : c.physics === 1 ? 8.65 : 9.81;
}
const weatherWind = [2.8, 5, 19, 7.5, 18, 5, 23, 1.8, 1.9, 3.9, 2.4, 21];
const air = [1.11, 0.93, 1.2, 1.07, 1.16, 1.19, 1.27, 1.12, 1.09, 1.13, 0.93, 1.02, 1.17, 0];
function wind(out, p, c, t) {
  const factor =
    (weatherWind[c.weather] ?? 2.8) * (c.wind ?? 1) * (c.world === 13 ? 0 : c.world === 11 ? 0.18 : 1);
  if (!factor) return out.set(0, 0, 0);
  const band = sin(0.0028 * p.z + 0.017 * (c.seed | 0));
  const gust = sin(0.71 * t + 0.031 * p.x + 0.018 * p.z);
  const v = factor * (1 + 0.21 * gust + 0.18 * band + clamp(p.y * 0.0007, 0, 0.34));
  const yaw = 0.54 * band + 0.32 * gust + sin(t * 0.13 + 0.29 * (c.seed | 0)) * 0.81;
  return out.set(v * cos(yaw), factor * (0.055 * gust + 0.09 * sin(t * 0.23 + 0.021 * p.z)), v * sin(yaw));
}
export function windAt(p, c, t = 0) {
  return wind(new V(), p, c, t);
}
const buff = (b, id, t) => (b.buffs[id] ?? -Infinity) > t;
const massAt = (b, t) => b.spec.mass * (buff(b, 3, t) ? 0.7 : 1);

// Fictional stored work (MJ), efficiency. Momentum systems feed back a
// fraction of kinetic energy received on arrival. Tension follows x squared.
const work = [8.9, 9.6, 9.2, 10.8, 10.4, 5.1, 9.4, 7.9, 12.3, 9.8, 8.4, 13.1];
const eta = [0.87, 0.964, 0.89, 0.84, 0.88, 0.91, 0.81, 0.88, 0.89, 0.85, 0.89, 0.942];
export function launchInfo(b, a, c) {
  const type = a.type ?? 0,
    t = a.time ?? 0,
    p = clamp(a.power ?? 0.75, 0, 1);
  const m = massAt(b, t),
    incoming = clamp(a.incoming ?? 0, 0, 200);
  const angle = a.angle ?? toRadians(24);
  const yaw = (a.yaw || 0) + (type === 9 ? 0.133 * sin(t * 1.31) : type === 2 ? 0.021 * sin(t * 2.76) : 0);
  const tap = type === 3 ? p * p : type === 2 ? p ** 1.15 : type === 6 ? p ** 0.85 : p;
  let energy = work[type] * 1e6 * tap * eta[type];
  const feedback = type === 7 ? 0.83 : type === 10 ? 0.67 : type === 11 ? 0.9 : type === 5 ? 0.56 : 0;
  energy += feedback * 0.5 * m * incoming ** 2 * p;
  if (type === 5) energy += m * gravity(c) * 253 * p; // height difference of the feed ramp
  if (type === 8) energy *= 0.79 + 0.29 * sin(angle);
  if (type === 10) energy *= 0.94 + 0.11 * cos(angle);
  energy *=
    (1 - 0.037 * sin(angle) ** 2) * (c.physics === 3 ? clamp(c.energy ?? 1, 0.05, 10) : c.physics === 1 ? 1.1 : 1);
  return { energy, speed: sqrt((2 * energy) / m), yaw, angle };
}

export function launch(b, a, c) {
  const { speed, energy, yaw, angle } = launchInfo(b, a, c);
  const f = speed * cos(angle),
    spin = (a.spin || 0) * 5.8;
  b.v.set(f * sin(yaw), speed * sin(angle), -f * cos(yaw));
  const kick = [-0.52, -0.13, -0.44, -0.64, -0.41, -1.96, -0.24, -1.03, -0.06, -0.73, -2.54, -0.19][a.type ?? 0];
  b.omega.set(
    kick * cos(yaw) + spin * sin(yaw),
    a.type === 2 ? 4.1 : a.type === 9 ? 1.7 : 0,
    kick * sin(yaw) - spin * cos(yaw),
  );
  b._spin = abs(spin) > 0.05;
  b.launchSpeed = speed;
  b.launchEnergy = energy;
  b.age = b.airtime = b._flip = b._roll = b._hop = b._hit = b._skip = 0;
  b.wet = b.grounded = b._contact = false;
  b.surface = 'air';
  return b;
}

const flow = new V(),
  acc = new V(),
  relative = new V(),
  magnus = new V();
const normal = new V(),
  travel = new V(),
  slip = new V(),
  impulse = new V(),
  arm = new V(),
  oldP = new V();

// Shared by the playable solver, trajectory overlay and numerical target solver.
function integrate(b, u, c, t, h, emit) {
  const { p, v, omega: w, spec: s, rot } = b;
  const mode = c.physics,
    realistic = mode === 2;
  const m = massAt(b, t),
    g = gravity(c) * (buff(b, 4, t) ? 0.67 : 1);
  const support = b.grounded || b.wet;
  const health = (c.damage ?? 2) < 2 ? 1 : 0.52 + 0.48 * clamp(b.hp * 0.014, 0, 1);
  const pitch = limit(u.pitch || 0),
    turn = limit(u.turn || 0),
    roll = limit(u.roll || 0);
  const hd = u.heading || 0,
    sn = sin(hd),
    cs = cos(hd);
  const boost = (u.boost && b.energy > 0.8) || buff(b, 0, t);
  const brake = u.brake ? s.brake * (buff(b, 5, t) ? 2.45 : 1) : 0;
  const damp = u.stabilize !== false || buff(b, 7, t) || buff(b, 16, t);
  const glide = b.gear || buff(b, 6, t);
  const jets = ((mode === 0 ? 1.32 : realistic ? 0.53 : 1) * s.thrust * health * 1060) / m;
  const autorotate = buff(b, 7, t) || buff(b, 16, t);
  const trim = 1 + 0.12 * (1 - cos(rot.x) * cos(rot.z)) + 0.04 * abs(sin(rot.y));
  const rho = (air[c.world] ?? 1.11) * exp(-clamp(p.y, -250, 15000) / 8650);
  wind(flow, p, c, t);
  if (buff(b, 15, t)) flow.multiplyScalar(0.1);
  relative.subVectors(v, flow);
  const va = relative.length();
  const cd = s.drag * trim + (glide ? 0.108 : 0) + brake * (realistic ? 0.94 : 1.94);
  const load = (0.5 * rho * AREA * va) / m;
  acc.copy(relative).multiplyScalar(-load * cd);
  acc.y -= g;
  if (glide) {
    // Finite lift, perpendicular to the relative airflow.
    const lift = min(
      0.84 * g,
      load * hypot(relative.x, relative.z) * (s.lift + (buff(b, 6, t) ? 0.25 : 0)) * health,
    );
    const f = 1 / max(1, va * va);
    acc.x -= lift * relative.x * relative.y * f;
    acc.y += lift * (1 - relative.y * relative.y * f);
    acc.z -= lift * relative.z * relative.y * f;
  }
  if (!support) {
    magnus.crossVectors(w, relative);
    acc.addScaledVector(magnus, (0.0031 * rho) / max(1, w.length() * 0.21));
  }
  const planar = hypot(v.x, v.z);
  let strafe = 0,
    driveForce = 0;
  let drain = 0;
  if (support) {
    const ice = b.surface === 'ice';
    const grip = b.wet ? 0.69 : ice ? (s.ski ? 0.76 : 0.22) : clamp(0.64 + s.grip * 0.36, 0.7, 1.3);
    const power = grip * s.drive * (buff(b, 14, t) ? 1.95 : 1) * (buff(b, 10, t) ? 1.65 : 1);
    const drive = b.wet ? 12 : 15;
    const throttle = clamp((41 * sqrt(power) - planar) * 0.1, 0.08, 1);
    strafe = turn * 13 * power;
    driveForce = pitch * drive * power * throttle;
    if (brake) {
      const braking = min(1 / h, (brake * grip * 30) / max(1, planar));
      acc.x -= v.x * braking;
      acc.z -= v.z * braking;
      w.multiplyScalar(exp(-5 * h * brake));
    }
    if (b.wet) {
      const depth = clamp((water(p.x, p.z, t, c) + R - p.y) / R, 0, 2);
      const volume = depth * depth * (3 - depth) * 0.25;
      w.multiplyScalar(exp(-h * min(7, depth * 4.5)));
      const float = buff(b, 17, t) ? 2.1 : b.gear ? 1.29 : 1;
      acc.y += (g * volume * 1000 * ((4 * PI * R ** 3) / 3) * float * (0.55 + 0.45 * health)) / m;
      // Quadratic immersion drag plus surface damping, bounded for stability.
      const wet = min(0.55 / h, (volume * (0.87 + 0.12 * planar)) / s.skip);
      acc.x -= v.x * wet;
      acc.z -= v.z * wet;
      acc.y -= v.y * min(0.63 / h, (3.3 + 0.57 * abs(v.y)) * min(1, depth * 1.9));
    }
  } else {
    const available = b.energy > 0 ? 1 : realistic ? 0 : 0.28;
    strafe = available * jets * (turn * 10.4 + roll * 1.75);
    driveForce = pitch * 2.66 * available * jets;
    acc.y += pitch * 4.8 * available * jets;
    if (brake) acc.addScaledVector(v, -0.092 * brake);
    drain = (abs(turn) + abs(pitch)) * (realistic ? 10.5 : 3.1);
    // Gyro applies bounded torques and releases on the axis commanded by
    // the pilot. Initial spin remains free for a short stunt window.
    const damping = damp ? 2.36 * s.gyro * health * (autorotate ? 3.3 : 1) : 0.067;
    const acceleration = (realistic ? 5.3 : 11.1) * s.thrust * health;
    let wx = w.x * cs + w.z * sn,
      wr = w.x * sn - w.z * cs;
    const freeRoll = b._spin && b.age < 2.6;
    wx = wx * exp(-h * (pitch ? 0.98 : damping)) + pitch * acceleration * h;
    wr = wr * exp(-h * (roll ? 1.05 : freeRoll ? 0.16 : damping)) + roll * acceleration * h;
    if (damp && (!pitch || !roll)) {
      // Restore the nearest upright attitude with finite torque. Project
      // onto the pilot's local pitch and roll axes, leaving active axes free.
      const rx = atan2(sin(rot.x), cos(rot.x)),
        rz = atan2(sin(rot.z), cos(rot.z));
      const gain = min(18, damping * damping * 0.25) * h;
      if (!pitch) wx -= (rx * cs + rz * sn) * gain;
      if (!roll && !freeRoll) wr -= (rx * sn - rz * cs) * gain;
    }
    wx = clamp(wx, -12, 12);
    wr = clamp(wr, -12, 12);
    w.set(
      wx * cs + wr * sn,
      w.y * exp(-h * (turn ? 1.74 : damping)) - turn * acceleration * 0.62 * h,
      wx * sn - wr * cs,
    );
    b._flip += wx * h;
    b._roll += wr * h;
    if (abs(b._flip) >= TAU) {
      const sign = Math.sign(b._flip);
      b._flip -= sign * TAU;
      emit('flip', { sign: -sign, speed: abs(wx) });
    }
    if (abs(b._roll) >= TAU) {
      const sign = Math.sign(b._roll);
      b._roll -= sign * TAU;
      emit('roll', { sign, speed: abs(wr) });
    }
  }
  if (boost) {
    const thrust = clamp(jets, 0.38, 1.92) * (realistic ? 16.4 : 24.2);
    if (support && b.age >= b._hop && b.energy >= 10) {
      v.y = max(v.y, 6.4 * s.recovery);
      b._hop = b.age + 1.5;
      b.energy -= 7 / s.recovery;
    }
    strafe += turn * thrust * 0.66;
    driveForce += thrust * (1 - 0.31 * max(0, pitch));
    acc.y += thrust * (0.33 + 0.57 * pitch + (support ? 0.6 : 0));
    if (!buff(b, 0, t)) drain += (realistic ? 47 : 29) / s.recovery;
  }
  acc.x += cs * strafe + sn * driveForce;
  acc.z += sn * strafe - cs * driveForce;
  const target = u.target || b.target;
  if (target && (s.magnet || buff(b, 9, t) || buff(b, 16, t))) {
    const dist = travel.subVectors(target, p).length();
    if (dist < 115 && dist > 0.01)
      acc.addScaledVector(travel, ((1 - dist / 115) * (buff(b, 9, t) ? 46 : 15)) / dist);
  }
  b.energy = clamp(
    b.energy + (drain > 0 ? -drain : (support ? 18 : realistic ? 2 : 5.4) * s.recovery) * h,
    0,
    100,
  );
  p.addScaledVector(v, h).addScaledVector(acc, 0.5 * h * h);
  v.addScaledVector(acc, h);
  rot.addScaledVector(w, h);
  b.age += h;
  b.airtime += h;
}

// Restitution, sliding friction and rolling resistance (m/s²).
const surfaces = {
  concrete: [0.51, 0.59, 0.91],
  rubber: [0.93, 0.71, 1.68],
  asphalt: [0.47, 0.68, 0.61],
  grass: [0.36, 0.52, 2.75],
  sand: [0.18, 0.61, 5.31],
  mud: [0.13, 0.75, 6.35],
  snow: [0.24, 0.49, 3.38],
  ice: [0.45, 0.046, 0.14],
  rock: [0.59, 0.57, 1.64],
  metal: [0.53, 0.38, 0.74],
  wood: [0.38, 0.48, 1.27],
  glass: [0.48, 0.23, 0.49],
};

function harm(b, c, t, speed, mat) {
  const level = c.damage ?? 2;
  if (!level || buff(b, 2, t)) return 0;
  const threshold = [0, 10, 13, 8, 4][level];
  const scale = [0, 0.066, 0.053, 0.117, 0.226][level];
  const hardness = mat === 'rubber' ? 0.14 : mat === 'snow' || mat === 'water' || mat === 'sand' ? 0.4 : 1;
  const impact = max(0, speed - threshold);
  const damage =
    ((scale * impact ** 1.57 * hardness * sqrt(massAt(b, t) / 1060)) / b.spec.armor) *
    (c.physics === 0 ? 0.57 : 1) *
    (buff(b, 13, t) ? 0.25 : 1);
  b.hp = max(level === 1 ? 1 : 0, b.hp - damage);
  return damage;
}

// A normal impulse followed by a Coulomb-limited tangential impulse at
// the contact point. v + omega cross r is the slip velocity of the shell.
function resolve(b, c, t, h, n, depth, mat, other, emit) {
  const { v, omega: w, spec: s } = b;
  const [e, mu, rr] = surfaces[mat] || surfaces.concrete;
  relative.copy(v);
  if (other) {
    relative.x -= other.v?.x ?? other.vx ?? 0;
    relative.y -= other.v?.y ?? other.vy ?? 0;
    relative.z -= other.v?.z ?? other.vz ?? 0;
  }
  const vn = -relative.dot(n);
  if (other?.breakable > 0 && vn * s.crush * sqrt(massAt(b, t) / 1060) >= other.breakable) {
    const loss = min(0.48, 0.48 * (other.breakable / (s.crush * vn)) ** 2);
    v.addScaledVector(n, vn * loss);
    const damage = harm(b, c, t, other.breakable * 0.74, mat);
    b._contact = true;
    emit('break', { speed: vn, mat, normal: n.clone(), collider: other, damage });
    return;
  }
  b.p.addScaledVector(n, depth + 1e-5);
  if (vn < 0) return;
  const factor = c.physics === 1 ? 1.19 : c.physics === 0 ? 1.04 : 1;
  const orient = 1 - 0.031 * abs(sin(b.rot.x) * cos(b.rot.z));
  const restitution =
    vn < 1.85
      ? 0
      : clamp(
          e *
            s.bounce *
            factor *
            orient *
            (buff(b, 1, t) ? 1.57 : 1) *
            (buff(b, 13, t) ? 0.65 : 1) *
            (1060 / massAt(b, t)) ** 0.065,
          0.06,
          0.975,
        );
  const dv = vn * (1 + restitution);
  v.addScaledVector(n, dv);
  arm.copy(n).multiplyScalar(-R);
  slip.crossVectors(w, arm).add(relative).addScaledVector(n, vn);
  const friction =
    mu * s.grip * (c.weather === 3 || c.weather === 4 ? 0.68 : 1) * (mat === 'ice' && s.ski ? 0.44 : 1);
  slip.multiplyScalar(-min(s.inertia / (s.inertia + 1), (friction * dv) / max(0.0001, slip.length())));
  v.add(slip);
  w.addScaledVector(impulse.crossVectors(arm, slip), 1 / (s.inertia * R * R));
  if (n.y > 0.47 && restitution * vn < 1.1) {
    b.grounded = true;
    b.surface = mat;
    b._axis.copy(n);
    const slow = rr * (s.ski && mat === 'ice' ? 0.38 : 1) * (s.surface === 7 ? 1.16 : 1);
    const drag = max(0, 1 - (h * slow) / max(0.01, v.length()));
    v.multiplyScalar(drag);
    w.multiplyScalar(drag * exp(-0.013 * h));
  }
  b._contact = true;
  if (vn > 2.35 && b.age > b._hit) {
    b.accel = dv / (9.81 * (mat === 'rubber' ? 0.23 : 0.117));
    const damage = harm(b, c, t, vn, mat);
    b._hit = b.age + 0.052;
    emit('impact', {
      speed: vn,
      mat,
      normal: n.clone(),
      collider: other,
      damage,
      airtime: b.airtime,
      bounce: vn * restitution,
    });
  }
  b.airtime = b._flip = b._roll = 0;
  b._spin = false;
}

// Adaptive travel is shorter than one radius. Check swept intervals against
// expanded slabs as well, then refine each corner with a closest-point test.
function boxHit(b, o, c, t, h, emit) {
  if (o.active === false) return;
  const p = b.p,
    x = p.x - o.x,
    y = p.y - o.y,
    z = p.z - o.z;
  const a = o.w * 0.5,
    d = o.d * 0.5,
    k = o.h * 0.5;
  if (abs(x) > a + R * 2 || abs(z) > d + R * 2 || abs(y) > k + 2 * R + abs(o.ramp || 0) * 0.5) return;
  if (o.ramp) {
    const slope = o.ramp / o.d;
    normal.set(0, 1, slope).normalize();
    const dist = (y - k + clamp(z, -d, d) * slope) * normal.y;
    if (abs(x) <= a + R * 0.6 && abs(z) <= d + R * 0.4 && dist < R && dist > -max(2 * R, k)) {
      resolve(b, c, t, h, normal, R - dist, o.mat || 'metal', o, emit);
    }
    return;
  }
  normal.set(x - clamp(x, -a, a), y - clamp(y, -k, k), z - clamp(z, -d, d));
  const range = normal.lengthSq();
  if (range < R * R) {
    if (range > 1e-10) normal.multiplyScalar(1 / sqrt(range));
    else {
      const ax = a - abs(x),
        ay = k - abs(y),
        az = d - abs(z);
      if (ax < ay && ax < az) normal.set(x >= 0 ? 1 : -1, 0, 0);
      else if (ay < az) normal.set(0, y >= 0 ? 1 : -1, 0);
      else normal.set(0, 0, z >= 0 ? 1 : -1);
    }
    resolve(b, c, t, h, normal, R - sqrt(range), o.mat || 'concrete', o, emit);
    return;
  }
  // Both ends can miss when grazing a rounded edge. Conservative advancement
  // against the box distance field retains those contacts without inserting
  // square "invisible corners" at the expanded AABB extents.
  const dx = p.x - oldP.x,
    dy = p.y - oldP.y,
    dz = p.z - oldP.z;
  if (normal.x * dx + normal.y * dy + normal.z * dz <= 0) return;
  let f = 0;
  for (let j = 0; j < 7; j++) {
    const ox = x + dx * (f - 1),
      oy = y + dy * (f - 1),
      oz = z + dz * (f - 1);
    normal.set(ox - clamp(ox, -a, a), oy - clamp(oy, -k, k), oz - clamp(oz, -d, d));
    const dist = normal.length();
    if (dist < R - 0.001) return;
    normal.multiplyScalar(1 / dist);
    const approach = -(normal.x * dx + normal.y * dy + normal.z * dz);
    if (approach <= 0.0001) return;
    if (dist - R < 0.0001) {
      resolve(b, c, t, h, normal, approach * (1 - f), o.mat || 'concrete', o, emit);
      return;
    }
    f += (dist - R) / approach;
    if (f >= 1) return;
  }
}

function waterHit(b, c, t, h, level, wasWet, emit) {
  const { p, v, spec: s } = b;
  if (p.y - R > level) return;
  b._contact = true;
  const speed = hypot(v.x, v.z);
  if (!wasWet) {
    const dx = water(p.x + 0.5, p.z, t, c) - water(p.x - 0.5, p.z, t, c);
    const dz = water(p.x, p.z + 0.5, t, c) - water(p.x, p.z - 0.5, t, c);
    normal.set(-dx, 1, -dz).normalize();
    const entry = -v.dot(normal);
    const plane = s.skip * (b.gear ? 1.13 : 1) * (buff(b, 8, t) ? 1.59 : 1);
    const slope = entry / max(0.1, speed);
    // Dynamic lift must overcome weight AND the entry angle. Redirect
    // remaining kinetic energy into an upward and a tangential component.
    if (
      b.age > b._skip &&
      entry > 1.08 &&
      speed > 17 / sqrt(plane) &&
      slope < min(1.05, 0.45 * plane * sqrt(1060 / massAt(b, t))) * (c.physics === 2 ? 0.82 : 1)
    ) {
      const out = entry * clamp(0.49 + 0.138 * plane - 0.14 * slope, 0.38, 0.83);
      const remain = clamp(0.82 + 0.058 * plane - 0.23 * slope, 0.58, 0.956);
      v.addScaledVector(normal, entry).multiplyScalar(remain).addScaledVector(normal, out);
      p.y = level + R + 0.001;
      b.omega.x += v.z * 0.012;
      b._skip = b.age + 0.138;
      b.airtime = b._flip = b._roll = 0;
      b._spin = false;
      emit('skip', { speed, entry, mat: 'water', normal: normal.clone(), damage: 0 });
      return;
    }
    if (entry > 1.35) {
      const damage = harm(b, c, t, entry, 'water');
      emit('splash', { speed, entry, mat: 'water', normal: normal.clone(), damage, airtime: b.airtime });
    }
  }
  b.wet = true;
  b.surface = 'water';
  b.airtime = b._flip = b._roll = 0;
  b._spin = false;
}

function collide(b, c, t, h, boxes, emit) {
  const { p } = b;
  const wasWet = b.wet;
  b.wet = b.grounded = false;
  b.surface = 'air';
  // Most objects live on other legs. Reject along the course axis before
  // doing any per-shape processing, especially for long lunar previews.
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (abs(p.z - box.z) <= box.d * 0.5 + R * 2) boxHit(b, box, c, t, h, emit);
  }
  const structure = buildingAt(p.x, p.z, c);
  if (structure) boxHit(b, structure, c, t, h, emit);
  const y = ground(p.x, p.z, c),
    gap = p.y - y;
  if (gap < R + 2.8) {
    const dx = ground(p.x - 0.53, p.z, c) - ground(p.x + 0.53, p.z, c);
    const dz = ground(p.x, p.z - 0.53, c) - ground(p.x, p.z + 0.53, c);
    normal.set(dx, 1.06, dz).normalize();
    const dist = gap * normal.y;
    if (dist < R) {
      const mat = material(p.x, p.z, c);
      const sink = mat === 'mud' ? 0.24 : mat === 'snow' ? 0.17 : mat === 'sand' ? 0.09 : 0;
      if (dist < R - sink) resolve(b, c, t, h, normal, R - sink - dist, mat, null, emit);
      if (c.world === 10 && y < 4 && c.damage >= 2 && !buff(b, 2, t)) b.hp = max(0, b.hp - 7 * h);
    }
  }
  const level = water(p.x, p.z, t, c);
  if (level > y) waterHit(b, c, t, h, level, wasWet, emit);
}

const empty = [],
  strideFactors = [0.96, 0.77, 0.48];
export function step(b, controls, c, t, dt, colliders = empty, emit = idle) {
  b._contact = false;
  const stride = R * (strideFactors[c.precision] ?? 0.77);
  const n = max(1, Math.ceil((dt * b.v.length()) / stride), Math.ceil(dt * 55)),
    h = dt / n;
  for (let i = 0; i < n; i++) {
    oldP.copy(b.p);
    integrate(b, controls, c, t + i * h, h, emit);
    collide(b, c, t + (i + 1) * h, h, colliders, emit);
  }
  return b;
}

function probe(b) {
  const result = makeBody(b.spec, b.p);
  result.rot.copy(b.rot);
  result.energy = b.energy;
  result.gear = b.gear;
  result.hp = b.hp;
  result.buffs = b.buffs;
  return result;
}

// Samples in seconds; stop at first uncontrolled contact. No damage, state
// changes or object destruction can leak back to the live body/course.
export function predict(b, a, c, colliders = empty) {
  const temp = launch(probe(b), a, c),
    points = [temp.p.clone()];
  const u = { heading: a.yaw, stabilize: c.stabilize, target: a.target };
  const stop = clamp((2 * max(0, temp.v.y)) / gravity(c) + 13, 16, 140);
  const stride = stop > 45 ? 8 : 4;
  for (let i = 0; i < stop * 60; i++) {
    step(temp, u, c, (a.time || 0) + i / 60, 1 / 60, colliders);
    if (i % stride === stride - 1 || temp._contact) points.push(temp.p.clone());
    if (temp._contact) break;
  }
  return points;
}

// Find the descending crossing of the target's altitude in free flight.
// Coarse integration here is for target selection only; the launch and the
// aiming dots both go through the full contact solver above.
function crossing(b, a, c, target, along, dx, dz, hazards = null) {
  const test = launch(probe(b), a, c);
  const h = clamp(0.073 * sqrt(9.81 / gravity(c)), 0.042, 0.26);
  const u = { heading: a.yaw, stabilize: c.stabilize, target };
  const t = a.time || 0;
  let climb = -Infinity;
  for (let i = 0; i < 1200; i++) {
    const x = test.p.x,
      y = test.p.y,
      z = test.p.z;
    integrate(test, u, c, t + i * h, h, idle);
    if (hazards) {
      // Sweep the whole coarse trial segment against nearby obstacles. The
      // decision can be conservative because the real shot uses boxHit().
      const p = test.p;
      const progress = (p.x - b.p.x) * dx + (p.z - b.p.z) * dz;
      if (progress > 10 && progress < along - 24) {
        if (p.y < ground(p.x, p.z, c) + R) return { blocked: true };
        for (const o of hazards) {
          if (abs((p.z + z) * 0.5 - o.z) > R + (o.d + abs(p.z - z)) * 0.5) continue;
          if (abs((p.x + x) * 0.5 - o.x) > R + (o.w + abs(p.x - x)) * 0.5) continue;
          if (abs((p.y + y) * 0.5 - o.y) <= R + (o.h + abs(p.y - y)) * 0.5) return { blocked: true };
        }
      }
    }
    climb = max(climb, test.p.y);
    if (test.v.y < 0 && test.p.y <= target.y) {
      if (climb < target.y) return { range: 0, side: 0 };
      const f = clamp((y - target.y) / (y - test.p.y), 0, 1);
      const sx = x - b.p.x + (test.p.x - x) * f,
        sz = z - b.p.z + (test.p.z - z) * f;
      return { range: sx * dx + sz * dz, side: sz * dx - sx * dz, time: (i + f) * h };
    }
    if ((test.p.x - b.p.x) * dx + (test.p.z - b.p.z) * dz > along * 4 + 350)
      return { range: along * 4 + 350, side: 0 };
  }
  return { range: 0, side: 0 };
}

const preferences = [-6, 0, -10, -8, 10, 13, 4];
export function aimFor(b, target, aim, c, personality = 1, difficulty = 2, colliders = empty) {
  const a = { ...aim, target };
  const dx = target.x - b.p.x,
    dz = target.z - b.p.z,
    dy = target.y - b.p.y;
  const dist = max(0.001, hypot(dx, dz)),
    dir = atan2(dx, -dz);
  const x = dx / dist,
    z = dz / dist;
  const minimum = atan2(dy, dist) + toRadians(6);
  a.angle = clamp(
    max(minimum, (a.angle ?? toRadians(24)) + toRadians(preferences[personality] || 0)),
    toRadians(5),
    toRadians(83),
  );
  a.yaw = dir;
  a.yaw += dir - launchInfo(b, a, c).yaw;
  const nominal = a.yaw;
  a.power = 1;
  let high = crossing(b, a, c, target, dist, x, z);
  if (high.range < dist) {
    const best = a.angle;
    a.angle = clamp(toRadians(40) + 0.5 * atan2(dy, dist), toRadians(22), toRadians(82));
    const second = crossing(b, a, c, target, dist, x, z);
    if (second.range > high.range) high = second;
    else a.angle = best;
  }
  let lo = 0,
    hi = 1,
    left = 0,
    right = high.range;
  let best = { ...a },
    error = hypot(high.side, high.range - dist);
  const passes = difficulty === 2 ? 9 : difficulty === 1 ? 6 : 4;
  for (let i = 0; i < passes; i++) {
    const pct = clamp((dist - left) / max(0.001, right - left), 0.1, 0.985);
    a.power = lo + (hi - lo) * pct;
    const { range, side } = crossing(b, a, c, target, dist, x, z);
    const miss = hypot(range - dist, side);
    if (miss < error) {
      best = { ...a };
      error = miss;
    }
    if (miss < 0.22) break;
    if (range < dist) {
      lo = a.power;
      left = range;
    } else {
      hi = a.power;
      right = range;
    }
    if (range > dist * 0.25) a.yaw = clamp(a.yaw - atan2(side, range), nominal - 0.53, nominal + 0.53);
  }
  // Lower difficulty estimates the bearing and drive energy less precisely.
  const uncertainty = [1, 0.47, 0][difficulty] ?? 0;
  const phase = b.p.z * 0.019 + (c.seed | 0) * 0.18 + personality * 3.74 + (aim.time || 0) * 0.15;
  best.yaw += 0.058 * sin(phase) * uncertainty;
  best.power = clamp(best.power * (1 + 0.089 * cos(phase) * uncertainty), 0.001, 1);
  if (colliders.length) {
    const hazards = colliders.filter(
      (o) =>
        o.active !== false &&
        !o.station &&
        !(o.breakable && personality === 6) &&
        o.z > min(target.z, b.p.z) &&
        o.z < max(target.z, b.p.z),
    );
    const assess = (candidate) => crossing(b, candidate, c, target, dist, x, z, hazards);
    const route = assess(best);
    // A daredevil can save time by clipping the near edge of a receiver.
    // Check both clearance and predicted capture error before taking the
    // shortcut. The regular catch radius and flight physics still apply.
    if (c.mode === 0 && dist > 120 && (personality === 3 || (personality === 0 && difficulty === 2))) {
      const cut = (c.assists ? 11 : 7) * (personality === 3 ? 1 : 0.62);
      const near = new V(target.x - cut * x, target.y, target.z - cut * z);
      const shallow = max(toRadians(8), best.angle - toRadians(2 + difficulty));
      const sprint = aimFor(b, near, { ...aim, angle: shallow }, c, 1, difficulty);
      const trial = assess(sprint);
      if (
        !trial.blocked &&
        trial.time &&
        (route.blocked || trial.time < route.time * 0.977) &&
        hypot(trial.range - dist, trial.side) < (c.assists ? 22 : 15)
      )
        return sprint;
    }
    if (route.blocked || route.range < dist * 0.68) {
      // Try a flatter shot under arches or a steeper arc over barriers.
      // The recursive calls only solve energy and heading, without obstacles.
      for (const angle of [aim.angle ?? toRadians(24), toRadians(33), toRadians(16), toRadians(44)]) {
        if (abs(angle - best.angle) < 0.025) continue;
        const alternate = aimFor(b, target, { ...aim, angle }, c, 1, difficulty);
        const trial = assess(alternate);
        if (!trial.blocked && trial.range >= dist * 0.68) return alternate;
      }
    }
  }
  return best;
}

// Dead reckoning at the current drag, heading and vertical speed. Opponents
// only output pilot controls. They cannot set position, speed or contact state.
export function pilot(b, target, c, t, personality = 1, difficulty = 2, colliders = empty) {
  const { p, v, spec: s } = b;
  const dx = target.x - p.x,
    dz = target.z - p.z,
    dy = target.y - p.y;
  const distance = max(0.01, hypot(dx, dz)),
    speed = hypot(v.x, v.z);
  const toward = atan2(dx, -dz),
    forward = (v.x * dx + v.z * dz) / distance;
  const skill = [0.56, 0.78, 1][difficulty] ?? 1;
  const u = { target, heading: toward, pitch: 0, turn: 0, roll: 0, boost: false, brake: false, stabilize: true };
  const wasGrounded = b.grounded || b.wet;
  const rate = gravity(c);
  const climb = dy > 3 && distance < 72 && v.y < sqrt(2 * rate * dy) + 1;
  if (wasGrounded) {
    u.pitch = forward < 0 ? 1 : distance < 14 ? 0.45 : 1;
    u.brake = forward < -0.5 || (distance < 26 && speed > 17 && dy < 3);
    u.boost =
      !u.brake &&
      b.energy > (climb ? 9 : 47) &&
      (climb || (distance > 68 && speed < 21) || (distance > 122 && b.wet));
    return u;
  }
  if (speed > 3 && forward > 0) u.heading = atan2(v.x, -v.z);
  const eta = clamp((v.y + sqrt(max(0, v.y * v.y - 2 * rate * dy))) / rate, 0.1, 18);
  const drag = (0.5 * (air[c.world] ?? 1.1) * AREA * s.drag) / massAt(b, t);
  const run = drag > 0.00001 ? Math.log1p(drag * speed * eta) / drag : speed * eta;
  const drift = (dx * v.z - dz * v.x) / max(1, speed);
  u.turn = -limit(drift / max(4, min(56, distance * 0.14))) * skill;
  const rush = personality === 0 || personality === 3;
  const margin = personality === 4 ? 18 : rush ? 39 : 27;
  u.brake = run > distance + margin && eta < 4.8 && personality !== 2;
  u.boost = distance > run + margin && eta < 3.9 && b.energy > 10;
  if (forward < 0 && distance > 10) {
    u.heading = toward;
    u.turn = 0;
    u.brake = speed > 12;
    u.boost = !u.brake && b.energy > 7;
  }
  if (climb) {
    u.boost = b.energy > 5;
    u.pitch = 1;
    u.brake = false;
    u.heading = toward;
  }
  if (personality === 5 && eta > 2.9 && b.age < 1.55) u.roll = 1;
  // Pick a side or vault low barriers based on projected intersection.
  if (speed > 4 && forward > 0 && distance > 28)
    for (const o of colliders) {
      if (o.active === false || o.ramp || (o.breakable && personality === 6)) continue;
      const ox = o.x - p.x,
        oz = o.z - p.z;
      const at = (ox * v.x + oz * v.z) / (speed * speed);
      if (at < 0.04 || at > 1.42 * skill || at * speed >= distance - 19) continue;
      const py = p.y + v.y * at - 0.5 * rate * at * at;
      if (
        abs(ox - at * v.x) > o.w * 0.5 + 2 ||
        abs(oz - at * v.z) > o.d * 0.5 + 2 ||
        abs(o.y - py) > o.h * 0.5 + R
      )
        continue;
      if (o.y + o.h * 0.5 - py < 6 && b.energy > 17) {
        u.pitch = 1;
        u.boost = true;
      } else u.turn = ox * v.z - oz * v.x > 0 ? 1 : -1;
      break;
    }
  return u;
}
