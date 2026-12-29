// Optional developer checks. The browser game does not load this file.
// From the repository root, run with Node 22.7+ using node tests/flight.mjs
import assert from 'node:assert/strict';
import { Vector3 } from '../vendor/three.module.min.js';
import { defaults, modes, worlds } from '../data.js';
import { spec, makeBody, launch, gravity, predict, step } from '../physics.js';
import { Run } from '../run.js';

const dt = 1 / 90;
const config = (overrides) => ({ ...structuredClone(defaults), ...overrides });
const setup = (index = 0) => makeBody(spec(index), new Vector3(0, 440, 0));
const aim = { angle: Math.PI / 6, yaw: 0, power: 0.7, type: 0 };
const still = config({ wind: 0, physics: 2 });
const vacuum = config({ world: 13, physics: 2 });
const scout = launch(setup(), aim, vacuum);
const heavy = launch(setup(1), aim, vacuum);
assert.equal(scout.launchEnergy, heavy.launchEnergy);
assert.ok(Math.abs(scout.launchEnergy - 0.5 * scout.spec.mass * scout.v.lengthSq()) < 1e-6);
assert.ok(heavy.v.length() < scout.v.length(), 'identical work must launch a heavier hull more slowly');

const air = launch(setup(), aim, still);
const fast = launch(setup(2), aim, still);
fast.v.copy(air.v);
const launchVelocity = scout.v.clone();
for (let i = 0; i < 90; i++) {
  step(scout, {}, vacuum, i * dt, dt);
  step(air, {}, still, i * dt, dt);
  step(fast, {}, still, i * dt, dt);
}
assert.ok(Math.abs(scout.p.y - (440 + launchVelocity.y - gravity(vacuum) / 2)) < 1e-6);
assert.ok(Math.abs(scout.p.z - launchVelocity.z) < 1e-6);
assert.ok(scout.p.z < fast.p.z && fast.p.z < air.p.z, 'drag should shorten range');

const wall = { x: 0, y: 440, z: -4, w: 10, h: 10, d: 0.01, mat: 'metal', active: true };
const bullet = setup();
bullet.v.z = -450;
step(bullet, {}, still, 0, 1 / 30, [wall]);
assert.ok(bullet.p.z > wall.z && bullet.v.z > 0, 'thin obstacle must intercept a high-speed capsule');

const held = makeBody(spec(), new Vector3(0, 66.45, 0));
const path = predict(held, aim, still);
assert.equal(held.v.length(), 0, 'trajectory previews must leave the held capsule untouched');
launch(held, aim, still);
for (let i = 0; i < 1800; i++) {
  step(held, {}, still, i * dt, dt);
  if (held._contact) break;
}
assert.ok(held.p.distanceTo(path.at(-1)) < 2, 'preview should match unassisted first contact');

function play(mode, world = 0, ai = 0) {
  const run = new Run(config({ mode, world, ai }));
  const label = modes[mode][0] + ' / ' + worlds[world];
  for (let frame = 0; frame < 90 * 110 && !run.over; frame++) {
    if (run.me.phase === 'ready') run.fire();
    run.update(dt, { heading: run.me.aim.yaw, stabilize: true });
    assert.ok(Number.isFinite(run.b.p.lengthSq()), label);
    if (run.endless && run.stats.stations >= 6) break;
  }
  if (run.endless) assert.ok(run.stats.stations >= 6, label);
  else assert.ok(run.over, label);
  if (!run.single && !run.endless) assert.equal(run.stats.stations, 5, label);
  return run;
}

const race = play(0, 0, 3);
assert.ok(
  race.drivers.slice(1).some((d) => d.index >= 4),
  'AI must traverse successive stations',
);
assert.ok(race.stats.rings >= 12);
assert.ok(
  race.stats.initial > 355 && race.stats.longest >= race.stats.initial,
  'direct catches count towards distance',
);
assert.ok(race.stats.peakSpeed >= race.stats.launchSpeed);
const chain = new Run(config({ autoFire: true, ai: 0 }));
chain.fire();
for (let i = 0; i < 6000 && !chain.over; i++) chain.update(dt, { stabilize: true, heading: chain.me.aim.yaw });
assert.ok(
  chain.over && chain.stats.stations === 5 && chain.stats.launches === 5,
  'magnetic transfer should finish on one fire command',
);
const snapshot = JSON.parse(JSON.stringify(race.movie()));
assert.ok(snapshot.frames.length > 250 && snapshot.frames.length <= 4800 && snapshot.frames.at(-1)[12] === 5);
assert.ok(snapshot.frames.at(-1)[19].length === 3);
const editor = new Run(
  config({
    mode: 11,
    custom: true,
    edits: [
      { kind: 'launcher', x: 14, z: -340, height: 19, type: 1 },
      { kind: 'bounce', x: 3, z: -67, height: 12, radius: 9 },
      { kind: 'ring', x: 10, z: -120, height: 52, radius: 15 },
    ],
  }),
);
assert.equal(editor.next.type, 1);
assert.equal(editor.rings.length, 1);
assert.ok(editor.colliders.some((o) => o.mat === 'rubber' && o.z === -67));
for (let world = 1; world < worlds.length; world++) play(0, world);
assert.ok(play(1).stats.distance > 420);
assert.ok(play(2).stats.accuracy < 34);
assert.ok(play(3).stats.bestChain > 1);
assert.ok(play(4).stats.launches >= 5);
assert.ok(play(5).stats.pins >= 1);
assert.ok(play(6).stats.rings >= 20);
assert.ok(play(7).stats.broken >= 1);
assert.ok(play(8).stats.altitude > 450);
assert.ok(play(9).stats.skips >= 2);
play(10);
play(11);
console.log('Passed flight, contact, AI, ' + worlds.length + ' worlds and ' + modes.length + ' modes.');
