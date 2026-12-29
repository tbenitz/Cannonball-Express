import * as T from './vendor/three.module.min.js';
import { ground, water, courseX } from './landscape.js';
import { spec, makeBody, launch, step, aimFor, pilot, predict, launchInfo } from './physics.js';
import { buffs, rad, clamp, recordKey, clock } from './data.js';
const V = T.Vector3,
  dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const rack = [0, 1, 3, 4, 11, 6, 9, 7, 10, 2, 5, 8];
const degrees = [24, 27, 29, 25, 25, 5, 26, 5, 48, 2, 25, 25];
export const floorAt = (x, z, c) => Math.max(ground(x, z, c), water(x, z, 0, c));
const fresh = () => ({
  score: 0,
  launches: 0,
  peakSpeed: 0,
  launchSpeed: 0,
  altitude: 0,
  airtime: 0,
  totalAir: 0,
  bounces: 0,
  bestChain: 0,
  skips: 0,
  longSkip: 0,
  rings: 0,
  flips: 0,
  broken: 0,
  damage: 0,
  stations: 0,
  longest: 0,
  distance: 0,
  initial: 0,
  travel: 0,
  ground: 0,
  pins: 0,
  accuracy: null,
  place: 0,
});
function driver(b, ai = -1) {
  return {
    b,
    ai,
    phase: 'ready',
    index: 0,
    charge: 0,
    aim: null,
    wait: ai < 0 ? 0 : 0.56 + ai * 0.26,
    stall: 0,
    age: 0,
    catchTime: 0,
    finish: 0,
    help: 0,
  };
}
export class Run {
  constructor(c, notify = () => {}) {
    this.c = c;
    this.notify = notify;
    this.m = c.mode;
    this.time = 0;
    this.started = false;
    this.over = false;
    this.stats = fresh();
    this.nodes = [];
    this.rings = [];
    this.colliders = [];
    this.pins = [];
    this.moving = [];
    this.entries = [];
    this.nextId = 0;
    this.combo = 1;
    this.timer = 0;
    this.coast = 0;
    this.air = 0;
    this.firstHit = false;
    this.chain = 0;
    this.boosted = false;
    this.history = [];
    this.bookmarks = [];
    this.removed = [];
    this.bookTimer = 0;
    this.noFire = 0;
    this.single = [1, 2, 5, 7, 9].includes(this.m);
    this.endless = [10, 11].includes(this.m);
    this.station(0, 66.45, 0, c.launcher || 0);
    if (this.m === 2) this.station(0, 28, -365, 1, true);
    else if (!this.single) {
      if (this.m === 11 && c.custom) {
        for (const e of c.edits
          .filter((e) => ['launcher', 'checkpoint'].includes(e.kind))
          .sort((a, b) => b.z - a.z))
          this.station(e.x, floorAt(e.x, e.z, c) + e.height + 1.45, e.z, e.type || 0);
        this.last = this.nodes.length - 1;
      }
      if (!this.last) for (let i = 1; i <= 5; i++) this.extend(i);
      this.last = this.nodes.length - 1;
    }
    if (!this.single && !this.endless) this.nodes.at(-1).finish = true;
    if (this.m === 11 && c.custom) this.customize();
    if (this.m === 5) this.bowl();
    if (this.m === 7) for (let i = 0; i < 4; i++) this.wall((i % 2) * 5 - 2, 63, -94 - i * 46, 7, 4 + (i % 2), i);
    const start = this.nodes[0].p;
    this.me = driver(makeBody(spec(c.pod, c.surface, c.mods), start.clone()));
    this.drivers = [this.me];
    if (!this.single && !(this.m === 11 && c.custom))
      for (let i = 0; i < this.nodes.length - 1; i++) this.segment(i);
    if (this.m === 0)
      for (let i = 0; i < c.ai; i++) {
        let x = (i % 2 ? 1 : -1) * (7.7 + Math.floor(i / 2) * 3.5);
        const d = driver(makeBody(spec([2, 0, 3, 6, 10, 5, 1][i], 0, {}), start.clone().add(new V(x, 0, 0))), i);
        this.drivers.push(d);
      }
    for (const d of this.drivers) this.aim(d);
    this.refresh();
    this.sample();
  }
  object(kind, props) {
    let e = { kind, id: this.nextId++, ...props };
    this.entries.push(e);
    return e;
  }
  box(x, y, z, w, h, d, mat, kind = 'block', extra = {}) {
    const e = this.object(kind, { x, y, z, w, h, d, mat, active: true, ...extra });
    this.colliders.push(e);
    return e;
  }
  station(x, y, z, type, target = false) {
    const p = new V(x, y, z),
      i = this.nodes.length;
    const n = this.object('station', { p, type, i, target });
    this.nodes.push(n);
    if (i > 0) {
      const size = target ? 66 : this.m === 4 ? 34 : 60;
      n.deck = this.box(x, y - 2.45, z, size, 2, size, 'metal', 'deck', { station: n });
      if (target) this.moving.push({ e: n.deck, origin: x, range: 22, rate: 0.42 });
    } else
      this.box(
        x,
        y - 2.45,
        z,
        this.c.mode === 0 ? Math.max(16, 19 + 7 * Math.floor((this.c.ai - 1) / 2)) : 14,
        2,
        13,
        'metal',
        'deck',
        { station: n },
      );
    return n;
  }
  extend(i) {
    const c = this.c,
      z = -i * (this.m === 8 ? 195 : 420),
      x = courseX(z, c);
    let y = this.m === 8 ? 66.45 + i * 90 : Math.max(9, floorAt(x, z, c) + 8);
    // Check the full footprint so a ledge near the deck never intercepts a departure.
    if (this.m !== 8)
      for (let dx = -30; dx <= 30; dx += 10)
        for (let dz = -30; dz <= 30; dz += 10) y = Math.max(y, ground(x + dx, z + dz, c) + 5.5);
    this.station(x, y, z, this.m === 8 ? 8 : rack[(i + (this.m === 10 ? c.world : 0)) % rack.length]);
  }
  hoop(x, y, z, r, kind = 'ring', extra = {}) {
    const e = this.object(kind, { x, y, z, r, hit: false, ...extra });
    this.rings.push(e);
    return e;
  }
  segment(i) {
    const c = this.c,
      n = this.nodes[i],
      a = n.p,
      b = this.nodes[i + 1].p;
    const ref = makeBody(spec(0, 0, {}), a.clone());
    const aim = aimFor(
      ref,
      b,
      {
        type: n.type,
        time: 0,
        spin: 0,
        power: 0.68,
        angle: (this.m === 8 ? 51 : i === 0 ? 17 : 24) * rad,
        yaw: 0,
        incoming: 0,
      },
      c,
      1,
      2,
    );
    const pts = predict(ref, aim, c, []);
    const at = (f) => {
      const z = a.z + (b.z - a.z) * f;
      let p = pts.find((p) => p.z <= z);
      if (!p)
        p = a
          .clone()
          .lerp(b, f)
          .add(new V(0, 4 * f * (1 - f) * (this.m === 8 ? 64 : 45), 0));
      return p.clone();
    };
    for (let j = 0; j < (this.m === 6 ? 5 : 3); j++) {
      const p = at(this.m === 6 ? 0.14 + j * 0.17 : 0.18 + j * 0.275);
      const h = this.hoop(p.x, p.y, p.z, j === 0 ? 11 : 14, 'ring', { leg: i });
      if ((i + j) % 4 === 3) {
        h.move = 8;
        h.origin = p.x;
      }
    }
    if (c.powerups && c.physics !== 2) {
      const p = at(0.33);
      this.hoop(
        p.x + ([0, 1, 3, 4, 5, 6, 8, 9, 14].includes((i * 7 + c.seed + 7) % 20) ? 16 : 0),
        p.y,
        p.z,
        6,
        'power',
        { buff: (i * 7 + c.seed + 7) % 20, leg: i },
      );
    }
    if (i % 2 === 1 || this.m === 6) {
      const p = at(0.57);
      this.hoop(p.x + (i % 2 ? -26 : 25), p.y - 6, p.z, 13, 'boost', { leg: i });
    }
    if (this.m === 8) return;
    const z = a.z - 224,
      x = courseX(z, c),
      h = floorAt(x, z, c);
    if (i % 3 === 0) {
      this.box(x, h + 14, z, 262, 3, 13, 'metal', 'bridge');
      for (let side of [-1, 1]) this.box(x + side * 58, h - 4, z, 8, 40, 11, 'concrete', 'pier');
    }
    if (i % 3 === 1 || c.world === 5 || c.world === 12) {
      const p = at(0.61);
      const e = this.box(p.x + 26, p.y, p.z, 8, 56, 6, 'metal', 'gate');
      this.moving.push({ e, origin: e.x, range: 18, rate: 1.2 });
    }
    const rx = x + 29,
      rz = z - 58,
      ry = floorAt(rx, rz, c);
    this.box(rx, ry + 1.8, rz, 28, 2, 30, 'rubber', 'ramp', { ramp: 8 });
    if (i % 2 === 0) this.wall(x - 31, h + 0.8, z + 54, 3, 2, i / 2);
    if (i === 2 || i === 4) {
      const k = at(0.46),
        u = k.x;
      for (const side of [-1, 1]) this.box(u + side * 30, k.y - 34, k.z, 16, 106, 26, 'rock', 'stone');
      this.box(u, k.y + 22, k.z, 84, 18, 31, 'rock', 'stone');
    }
  }
  wall(x, y, z, n = 5, rows = 3, mat = 0) {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < rows; j++) {
        const m = (mat + Math.floor(i / 3) + j) % 4;
        this.box(
          x + (i - (n - 1) / 2) * 5,
          y + 2.5 + j * 5,
          z,
          4.99,
          4.99,
          4.8,
          ['wood', 'glass', 'metal', 'wood'][m],
          'crate',
          { breakable: [8, 4, 23, 10][m] },
        );
      }
  }
  customize() {
    for (const a of this.c.edits) {
      const { kind, x, z, radius: r, height } = a,
        y = floorAt(x, z, this.c) + height;
      if (kind === 'ring') this.hoop(x, y, z, r);
      if (kind === 'wall') this.wall(x, y, z, Math.min(12, Math.ceil(r * 0.4)), 4);
      if (kind === 'ramp') this.box(x, y + 2, z, r * 2, 2, r * 2, 'metal', 'ramp', { ramp: r * 0.5 });
      if (kind === 'gate') {
        let e = this.box(x, y, z, 6, r * 2, 6, 'metal', 'gate');
        this.moving.push({ e, origin: x, range: r, rate: 1.1 });
      }
      if (['platform', 'bounce', 'target'].includes(kind)) {
        const e = this.box(x, y - 1, z, r * 2, 2, r * 2, kind === 'bounce' ? 'rubber' : 'metal', kind);
        if (kind === 'target') this.moving.push({ e, origin: x, range: r * 0.75, rate: 0.6 });
      }
    }
  }
  bowl() {
    const style = this.c.seed % 3;
    for (let row = 0; row < 4; row++)
      for (let j = 0; j <= row; j++) {
        const p = new V(
          (j - row * 0.5) * (style === 2 ? 5.9 : 5.2) + (style === 0 ? Math.sin(row) * 3 : 0),
          63,
          -120 - row * (style === 2 ? 6 : 5.1),
        );
        this.pins.push(this.object('pin', { p, v: new V(), lean: 0, w: 0, axis: new V(1, 0, 0), down: false }));
      }
  }
  pinStep(dt) {
    const b = this.me.b,
      s = this.stats;
    for (let i = 0; i < this.pins.length; i++) {
      const e = this.pins[i],
        p = e.p;
      const hit = (q, v, r, other) => {
        const dir = new V(p.x - q.x, 0, p.z - q.z),
          l = dir.length();
        if (l > r || l < 0.001) return;
        dir.multiplyScalar(1 / l);
        const speed = dir.dot(v) - dir.dot(e.v);
        if (speed < 0.3) return;
        const push = speed * (other ? 0.69 : 1.1);
        e.v.addScaledVector(dir, push);
        v.addScaledVector(dir, -push * (other ? 1 : 0.16));
        e.w += push * 0.23;
        e.axis.set(dir.z, 0, -dir.x);
        if (other) {
          other.w += push * 0.08;
          other.axis.copy(e.axis);
        }
        if (speed > 4) this.notify('impact', { speed, mat: 'metal', p: p.clone() });
      };
      if (b.p.y < 74 && b.p.y > 61) hit(b.p, b.v, 3.8);
      for (let j = 0; j < i; j++) {
        const o = this.pins[j];
        hit(o.p, o.v, 4.5, o);
      }
      p.addScaledVector(e.v, dt);
      e.v.multiplyScalar(Math.exp(-dt * 1.75));
      e.w += (e.lean > 0.32 ? 2.8 : -2) * dt;
      e.lean = clamp(e.lean + e.w * dt, 0, 1.54);
      if (e.lean === 0 || e.lean === 1.54) e.w = 0;
      if (!e.down && e.lean > 0.8) {
        e.down = true;
        s.pins++;
        this.award(100, 'Pin down');
      }
    }
  }
  get b() {
    return this.me.b;
  }
  get next() {
    return this.nodes[this.me.index + 1];
  }
  aim(d = this.me, force = false) {
    const c = this.c,
      t = this.nodes[d.index + 1],
      type = this.nodes[d.index].type;
    const a = {
      yaw: 0,
      angle: (!d.index && !this.single && this.m !== 8 ? 17 : degrees[this.m]) * rad,
      power: 0.77,
      spin: 0,
      type,
      incoming: d.incoming || 0,
      time: this.time,
    };
    if (this.m === 5 || this.m === 7) Object.assign(a, { angle: 0, power: 0.88 });
    if (this.m === 9) Object.assign(a, { angle: 2 * rad, power: 0.99 });
    if (this.m === 1) Object.assign(a, { angle: 36 * rad, power: 1 });
    if (this.m === 8) a.angle = 55 * rad;
    if (t) a.yaw = Math.atan2(t.p.x - d.b.p.x, d.b.p.z - t.p.z);
    d.aim =
      t && (force || d.ai >= 0 || c.auto)
        ? aimFor(d.b, t.p, a, c, d.ai < 0 ? 1 : d.ai, d.ai < 0 ? 2 : c.difficulty, d.ai < 0 ? [] : this.colliders)
        : a;
    if (d === this.me) this.dirty = true;
  }
  refresh() {
    const d = this.me;
    d.aim.time = this.time;
    this.preview = predict(d.b, d.aim, this.c, this.colliders);
    this.info = launchInfo(d.b, d.aim, this.c);
    this.dirty = false;
  }
  fire(d = this.me) {
    if (d.phase !== 'ready' || this.over) return;
    d.phase = 'charge';
    d.charge = 0;
    if (d === this.me) {
      this.started = true;
      this.notify('charge', d.aim.type);
      this.mark('Charge');
    }
  }
  mark(name) {
    if (this.time - this.bookTimer < 0.2 && this.bookmarks.length) return;
    this.bookTimer = this.time;
    this.bookmarks.push([this.time, name]);
    if (this.bookmarks.length > 64) this.bookmarks.shift();
  }
  release(d) {
    const b = d.b;
    d.aim.time = this.time;
    launch(b, d.aim, this.c);
    d.phase = 'fly';
    d.age = d.stall = d.help = 0;
    if (d !== this.me) return;
    this.notify('launch', d.aim.type);
    this.mark('Launch');
    this.firstHit = false;
    this.air = 0;
    this.coast = 0;
    this.origin = b.p.clone();
    this.lastWater = null;
    this.stats.launches++;
    this.stats.peakSpeed = Math.max(this.stats.peakSpeed, b.v.length());
    this.stats.launchSpeed = Math.max(this.stats.launchSpeed, b.v.length());
    this.timer = Math.max(12, this.timer);
  }
  award(points, label, add = false) {
    const n = Math.round(points * this.combo * (this.b.buffs[18] > this.time ? 2 : 1));
    this.stats.score += n;
    if (add) {
      this.combo = Math.min(this.combo + 1, 12);
      this.timer = 10;
    }
    if (label) this.notify('award', { label, n });
  }
  recover(d = this.me, penalty = true) {
    if (this.over) return;
    if (d === this.me && this.single && this.started) {
      this.finish('Attempt complete', false);
      return;
    }
    const p = this.nodes[d.index].p;
    d.b = makeBody(d.b.spec, p.clone());
    d.phase = 'ready';
    d.charge = d.stall = d.incoming = d.age = 0;
    d.wait = 1.4;
    this.aim(d);
    if (d === this.me) {
      this.combo = 1;
      this.timer = 0;
      this.chain = 0;
      this.noFire = 1;
      this.mark('Recovery');
      if (penalty && this.started && this.m === 4) this.stats.launches++;
      this.notify('recover', penalty ? 'Checkpoint restored' : 'Second chance');
    }
  }
  endScore() {
    const s = this.stats;
    return [
      s.place ? '#' + s.place + '  ·  ' + clock(this.time) : clock(this.time),
      Math.round(s.distance) + ' m',
      s.score + ' pts',
      s.bestChain + ' in a row',
      s.launches + ' shots',
      s.pins + ' / 10 pins',
      s.rings + ' rings',
      s.broken + ' smashed',
      Math.round(s.altitude) + ' m',
      s.skips + ' skips',
      Math.round(s.distance) + ' m',
      s.score + ' pts',
    ][this.m];
  }
  finish(label, won = true) {
    if (this.over) return;
    this.over = true;
    this.stats.time = this.time;
    this.stats.won = won;
    this.mark('Finish');
    this.sample();
    this.notify('finish', { label, won });
  }
  saveResult(store) {
    const s = this.stats,
      c = this.c,
      k = recordKey(c, this.boosted || c.pod !== 0 || c.surface !== 0 || Object.values(c.mods).some(Boolean));
    let r = store.records[k] || { runs: 0 };
    for (const [key, n] of Object.entries(s)) {
      if (n == null || typeof n !== 'number' || key === 'time' || key === 'place' || key === 'launches') continue;
      r[key] = key === 'accuracy' ? Math.min(r[key] ?? Infinity, n) : Math.max(r[key] || 0, n);
    }
    if (s.won) {
      r.time = Math.min(r.time || Infinity, this.time);
      r.launches = Math.min(r.launches || Infinity, s.launches);
      if (s.place) r.place = Math.min(r.place || Infinity, s.place);
      if (s.place === 1) r.wins = (r.wins || 0) + 1;
      store.completions[c.mode + '-' + c.world] = true;
    }
    r.runs++;
    store.records[k] = r;
    const xp =
      this.m === 11
        ? 0
        : Math.min(650, Math.round(s.stations * 55 + s.rings * 15 + s.score / 50 + (s.won ? 160 : 10)));
    store.xp += xp;
    return xp;
  }
  event(kind, data) {
    const s = this.stats,
      b = this.b,
      p = b.p;
    if (kind === 'break') {
      const o = data.collider;
      o.active = false;
      this.removed.push([o.id, this.time]);
      s.broken++;
      this.award(o.mat === 'metal' ? 140 : 70, 'Breakthrough');
      this.notify('break', { ...data, p: new V(o.x, o.y, o.z) });
      this.mark('Smash');
      return;
    }
    if (kind === 'flip' || kind === 'roll') {
      s.flips++;
      this.award(230, kind === 'roll' ? 'Barrel roll' : data.sign > 0 ? 'Front flip' : 'Backflip', true);
      return;
    }
    if (!['impact', 'splash', 'skip'].includes(kind)) return;
    if (data.speed > 3 || kind !== 'impact') this.notify(kind, { ...data, p: p.clone() });
    if (!this.firstHit && this.origin) {
      this.firstHit = true;
      const len = dist(this.origin, p);
      s.longest = Math.max(s.longest, len);
      if (s.launches === 1) s.initial = len;
      this.mark('Touchdown');
      if (this.m === 2) {
        const miss = dist(this.next.p, p),
          upright = (Math.cos(b.rot.z) + Math.cos(b.rot.x) + 2) / 4;
        s.accuracy = miss;
        s.score = Math.round(
          10000 *
            Math.exp(-miss / 35) *
            (0.5 + 0.5 * upright) *
            clamp(b.hp * 0.01) *
            Math.exp(-Math.max(0, data.speed - 8) / 105 - this.time / 80),
        );
        this.finish(miss < 9 ? 'Bullseye' : miss < 34 ? 'On target' : 'Outside the deck', miss < 34);
        return;
      }
    }
    if (kind === 'skip') {
      s.skips++;
      s.longSkip = Math.max(s.longSkip, dist(this.lastWater || this.origin, p));
      this.lastWater = p.clone();
      this.award(180, 'Water skip', true);
      this.chain++;
      this.mark('Skip');
    } else if (kind === 'impact' && data.speed > 3 && this.air > 0.22) {
      this.chain++;
      s.bounces++;
      this.award(
        40 + this.air * 12,
        Math.abs(data.normal?.y ?? 1) < 0.45 ? 'Wall rebound' : this.air > 4 ? 'Long airtime' : 'Bounce',
        true,
      );
      if (data.speed > 15) this.mark('Impact');
    }
    s.bestChain = Math.max(s.bestChain, this.chain);
    if (data.damage) s.damage += data.damage;
    this.air = 0;
  }
  collect(e) {
    const b = this.b;
    e.hit = true;
    this.removed.push([e.id, this.time]);
    if (e.kind === 'ring') {
      this.stats.rings++;
      this.award(150, 'Ring', true);
      this.notify('ring');
      this.mark('Ring');
    } else if (e.kind === 'boost') {
      b.v.multiplyScalar(1.29);
      this.award(80, 'Boost gate', true);
      this.notify('buff');
    } else {
      const i = e.buff;
      b.buffs[i] = this.time + (i === 0 ? 0.55 : i === 19 ? 90 : i === 12 ? 2.5 : 8);
      if (i === 11) b.energy = 100;
      this.notify('buff', buffs[i]);
      this.mark(buffs[i]);
    }
  }
  catch(d, n) {
    d.phase = 'dock';
    d.incoming = d.b.v.length();
    d.catchTime = 0;
    d.index = n.i;
    if (d === this.me) {
      if (!this.firstHit && this.origin) {
        const len = dist(this.origin, d.b.p);
        this.stats.longest = Math.max(this.stats.longest, len);
        if (this.stats.launches === 1) this.stats.initial = len;
        this.firstHit = true;
      }
      this.stats.stations++;
      this.chain++;
      this.stats.bestChain = Math.max(this.stats.bestChain, this.chain);
      this.award(Math.max(100, 450 - dist(d.b.p, n.p) * 8), 'Station linked', true);
      this.mark('Receiver');
      this.notify('ring');
      if (n.finish) {
        if (this.m === 0) this.stats.place = 1 + this.drivers.filter((o) => o.finish).length;
        this.finish(this.m === 0 && this.stats.place === 1 ? 'Race won' : 'Course complete');
      }
    } else if (n.finish) {
      d.finish = this.time;
      d.phase = 'finished';
    }
    if (this.endless && d === this.me && d.index >= this.nodes.length - 2 && !(this.m === 11 && this.c.custom)) {
      this.extend(this.nodes.length);
      this.segment(this.nodes.length - 2);
      const limit = n.p.z + 1050;
      this.removed = this.removed.slice(-180);
      this.entries = this.entries.filter((e) => (e.p?.z ?? e.z) < limit);
      this.colliders = this.colliders.filter((e) => e.z < limit);
      this.moving = this.moving.filter((m) => m.e.z < limit);
      this.rings = this.rings.filter((e) => e.z < limit);
    }
  }
  tick(d, dt, input) {
    const is = d === this.me,
      b = d.b,
      c = this.c,
      t = this.time,
      n = this.nodes[d.index],
      next = this.nodes[d.index + 1];
    if (d.phase === 'finished') return;
    if (d.phase === 'ready') {
      if (!is && this.started && t > 0 && (d.wait -= dt) <= 0) {
        this.aim(d);
        this.fire(d);
      }
      if (is && c.autoFire && d.index > 0 && this.noFire <= 0) this.fire(d);
      return;
    }
    if (d.phase === 'charge') {
      const duration = ((is && c.autoFire) || !is ? 0.29 : 0.53) + (d.aim.type === 2 ? 0.42 : 0);
      d.charge += dt / duration;
      if (d.charge >= 1) this.release(d);
      return;
    }
    if (d.phase === 'dock') {
      d.catchTime += dt;
      // The receiver's damped magnetic cradle catches the capsule before the clamp closes.
      const delta = n.p.clone().sub(b.p);
      b.v.addScaledVector(delta, 72 * dt).multiplyScalar(Math.exp(-15 * dt));
      b.p.addScaledVector(b.v, dt);
      b.omega.multiplyScalar(0.95);
      b.rot.addScaledVector(b.omega, dt);
      // A live receiving channel transfers the stored approach energy back
      // into the moving capsule while the magnetic field still guides it.
      if (
        is &&
        c.autoFire &&
        d.incoming > 18 &&
        next &&
        this.m !== 4 &&
        delta.length() < 5.5 &&
        b.p.y >= n.p.y - 1
      ) {
        this.aim(d, true);
        b.energy = Math.min(100, b.energy + 55);
        this.release(d);
        this.award(220, 'Flying transfer', true);
        return;
      }
      if (delta.length() < 0.14 || d.catchTime > 1.7) {
        b.p.copy(n.p);
        b.v.setScalar(0);
        b.energy = 100;
        b.hp = Math.min(100, b.hp + (c.damage >= 3 ? 5 : 25));
        d.phase = 'ready';
        d.charge = 0;
        d.wait = 0.21 + d.ai * 0.04;
        this.aim(d);
        if (is) {
          this.noFire = 0.22;
          this.notify('dock', d.index);
        }
      }
      return;
    }
    const s = this.stats;
    d.age += dt;
    const prev = b.p.clone();
    if (!is) {
      if (!next) return;
      if (!d.controls || d.think <= 0) {
        d.controls = pilot(b, next.p, c, t, d.ai, c.difficulty, this.colliders);
        d.think = 0.04 + (2 - c.difficulty) * 0.045;
      }
      d.think -= dt;
      input = { ...d.controls, target: next.p };
    } else {
      input.target = next?.p;
      if (input.boost || b.gear) this.boosted = true;
      if (this.m === 1 && (b.grounded || b.wet) && this.firstHit) input = { ...input, pitch: 0, boost: false };
      if (
        c.assists &&
        next &&
        this.m !== 2 &&
        c.physics < 2 &&
        d.age > 1 &&
        dist(b.p, next.p) < 70 &&
        Math.abs(b.p.y - next.p.y) < 37
      ) {
        b.v.x += (next.p.x - b.p.x) * dt * 0.62;
        b.v.y += (next.p.y - b.p.y) * dt * 0.36;
      }
    }
    step(
      b,
      input,
      c,
      t,
      dt,
      this.colliders,
      is
        ? (k, o) => this.event(k, o)
        : (k, o) => {
            if (k === 'break') o.collider.active = false;
          },
    );
    if (this.over) return;

    if (b.hp <= 0 || !Number.isFinite(b.p.lengthSq()) || b.p.y < -90) {
      if (is && b.buffs[19] > t) this.recover(d, false);
      else if (is && c.damage === 4) this.finish('Hull breached', false);
      else this.recover(d);
      return;
    }
    const speed = b.v.length(),
      rest = (b.grounded || b.wet) && speed < 3;
    d.stall = rest ? d.stall + dt : 0;
    if (is) {
      const length = dist(prev, b.p);
      s.travel += length;
      if (b.grounded || b.wet) s.ground += length;
      else {
        this.air += dt;
        s.totalAir += dt;
      }
      s.airtime = Math.max(s.airtime, this.air);
      s.altitude = Math.max(s.altitude, b.p.y);
      s.peakSpeed = Math.max(s.peakSpeed, speed);
      s.distance = Math.max(s.distance, Math.hypot(b.p.x, b.p.z));
      for (const e of this.rings) {
        if (e.hit || Math.abs(e.z - b.p.z) > e.r + 4) continue;
        const r = Math.hypot(b.p.x - e.x, b.p.y - e.y);
        if (e.kind === 'power') {
          if (Math.hypot(r, b.p.z - e.z) < e.r) this.collect(e);
        } else if ((prev.z - e.z) * (b.p.z - e.z) <= 0) {
          if (r < e.r) this.collect(e);
          else if (r < e.r + 2.6 && !e.near) {
            e.near = true;
            this.award(35, 'Near miss');
          }
        }
      }
      if (this.m === 5) this.pinStep(dt);
      if (this.m === 4 && ((b.wet && this.firstHit) || Math.abs(b.p.x - courseX(b.p.z, c)) > 230)) {
        this.recover();
        return;
      }
      if (this.m === 4 && d.stall > 0.38) {
        d.phase = 'ready';
        d.incoming = 0;
        b.v.setScalar(0);
        this.aim(d);
        this.notify('recover', 'Shoot from the lie');
        return;
      }
      if (this.m === 3 && this.timer <= 0 && this.firstHit) {
        this.finish('Chain ended');
        return;
      }
      if (this.single) {
        if (this.m === 5 && (-b.p.z > 160 || d.age > 6)) this.coast += dt;
        else if (this.m === 7 && (-b.p.z > 266 || d.age > 9)) this.coast += dt;
        else if (this.m === 9 && b.wet && this.firstHit) this.coast += dt;
        if (d.stall > 1.8 || this.coast > 1.9 || d.age > 60 || (this.m === 1 && this.firstHit && speed < 5)) {
          this.finish('Attempt complete');
          return;
        }
      }
    }
    if (next && this.m !== 2) {
      const radius = this.m === 4 ? 17 : c.assists ? 31 : 23;
      if (
        dist(b.p, next.p) < radius &&
        Math.abs(b.p.y - next.p.y) < (this.m === 4 ? 7 : c.assists ? 17 : 10) &&
        d.age > 0.6
      ) {
        this.catch(d, next);
        return;
      }
      if (!is && (d.stall > 2 || d.age > (c.world === 13 ? 42 : 19) || b.p.z < next.p.z - 155)) this.recover(d);
      if (is && c.assists && this.m !== 4 && (d.stall > 6 || b.p.z < next.p.z - 210) && this.m !== 11)
        this.recover(d);
    }
  }
  update(dt, input) {
    if (this.over) return;
    if (this.started) this.time += dt;
    this.noFire -= dt;
    if (
      this.m === 3 &&
      this.timer > 0 &&
      this.timer <= dt &&
      this.started &&
      this.stats.stations > 0 &&
      this.me.phase === 'ready'
    ) {
      this.finish('Chain expired');
      return;
    }
    this.timer -= dt;
    if (this.timer <= 0) {
      this.combo = 1;
      this.chain = 0;
    }
    for (const { e, origin, range, rate } of this.moving) {
      e.x = origin + Math.sin(this.time * rate) * range;
      e.vx = Math.cos(this.time * rate) * rate * range;
      if (e.station) e.station.p.x = e.x;
    }
    for (const e of this.rings) if (e.move) e.x = e.origin + Math.sin(this.time * 1.2) * e.move;
    if (this.started)
      for (const d of this.drivers) {
        this.tick(d, dt, input);
        if (this.over) break;
      }
    if (this.started && this.time - (this.history.at(-1)?.[0] ?? 0) > 0.049) this.sample();
  }
  sample() {
    const b = this.b;
    const q = (n) => Math.round(n * 100) / 100;
    const { aim, phase } = this.me;
    const row = [
      this.time,
      ...b.p.toArray(),
      ...b.rot.toArray(),
      ...b.v.toArray(),
      +b.gear,
      b.hp,
      this.me.index,
      this.me.charge,
      aim.yaw,
      aim.angle,
      aim.power,
      b.energy,
    ].map((x) => Math.round(x * 1000) / 1000);
    row.push(phase);
    if (this.m === 0)
      row.push(
        this.drivers
          .slice(1)
          .map((d) => [...d.b.p.toArray().map(q), ...d.b.rot.toArray().map(q), d.phase === 'finished' ? 1 : 0]),
      );
    else if (this.m === 5)
      row.push(this.pins.map((e) => [q(e.p.x), q(e.p.z), q(e.lean), q(e.axis.x), q(e.axis.z)]));
    this.history.push(row);
    if (this.history.length > 4800) this.history.splice(0, 300);
  }
  movie() {
    return {
      frames: this.history.slice(),
      removed: this.removed.slice(),
      marks: this.bookmarks.filter((x) => x[0] >= this.history[0][0]),
      config: structuredClone(this.c),
    };
  }
}
