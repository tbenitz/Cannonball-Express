import { recording } from './recorder.js';
import { Run } from './run.js';
import { Vector3 } from './vendor/three.module.min.js';
import { cameras, clock, clamp } from './data.js';
import { $ } from './hud.js';
const btn = (action, label) => '<button class="act" data-action="' + action + '">' + label + '</button>';
export class Film {
  constructor(view, exit) {
    this.view = view;
    this.exit = exit;
    this.active = false;
  }
  start(movie) {
    this.active = true;
    this.movie = movie;
    const f = movie.frames;
    this.min = f[0][0];
    this.max = f.at(-1)[0];
    this.pos = this.min;
    this.rate = 0.5;
    this.cam = 7;
    this.playing = true;
    this.line = true;
    const g = (this.g = new Run(movie.config));
    this.view.load(g);
    this.removed = new Map(movie.removed || []);
    this.path = f.map((x) => new Vector3(...x.slice(1, 4)));
    $('film').hidden = false;
    $('film').innerHTML =
      '<div class="row"><strong>FLIGHT REPLAY</strong><b id="time"></b><select id="marks"><option value="">Highlights</option>' +
      movie.marks
        .map(([t, label]) => '<option value="' + t + '">' + clock(t) + ' · ' + label + '</option>')
        .join('') +
      '</select>' +
      btn('exit', 'Exit') +
      '</div><input id="timeline" aria-label="Timeline" type="range" min="' +
      this.min +
      '" max="' +
      this.max +
      '" step=".001"><div class="row">' +
      btn('prev', '−1') +
      btn('play', 'Pause') +
      btn('next', '+1') +
      '<select id="rate" aria-label="Speed">' +
      [0.1, 0.25, 0.5, 1, 2]
        .map((n) => '<option ' + (n === 0.5 ? 'selected' : '') + ' value="' + n + '">' + n + '×</option>')
        .join('') +
      '</select><select id="filmcam" aria-label="Camera">' +
      cameras.map((k, i) => '<option value="' + i + '">' + k + '</option>').join('') +
      '</select>' +
      btn('trail', 'Path on') +
      btn('shot', 'PNG') +
      (window.VideoEncoder && window.VideoFrame ? btn('webm', 'Record WebM') : '') +
      '</div>';
    $('timeline').oninput = (e) => {
      this.pos = +e.target.value;
      this.playing = false;
      this.sync();
    };
    $('marks').onchange = (e) => {
      if (e.target.value !== '') {
        this.pos = clamp(+e.target.value - 0.45, this.min, this.max);
        this.playing = true;
        this.sync();
        e.target.value = '';
      }
    };
    $('filmcam').onchange = (e) => this.setCam(+e.target.value);
    $('rate').onchange = (e) => (this.rate = +e.target.value);
    this.setCam(7);
  }
  sync() {
    document.querySelector('#film [data-action=play]').textContent = this.playing ? 'Pause' : 'Play';
  }
  setCam(i) {
    this.cam = i;
    $('filmcam').value = i;
    this.view.snap = true;
  }
  angle() {
    this.setCam((this.cam + 1) % 8);
  }
  toggle() {
    if (this.pos >= this.max) this.pos = this.min;
    this.playing = !this.playing;
    this.sync();
  }
  stop() {
    this.recordEnd();
    this.active = false;
    $('film').hidden = true;
    this.exit();
  }
  recordEnd() {
    if (this.rec) this.rec.finish();
    this.rec = null;
  }
  save(blob, ext) {
    if (!blob) return;
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = 'Cannonball-Express.' + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  action(k) {
    const el = document.querySelector('#film [data-action=' + k + ']');
    if (k === 'exit') return this.stop();
    if (k === 'play') this.toggle();
    if (k === 'trail') {
      this.line = !this.line;
      el.textContent = 'Path ' + (this.line ? 'on' : 'off');
    }
    if (k === 'shot') this.capture = true;
    if (k === 'next' || k === 'prev') {
      this.playing = false;
      this.sync();
      const f = this.movie.frames,
        i = f.findIndex((x) => x[0] >= this.pos - 0.001);
      this.pos = f[clamp(i + (k === 'next' ? 1 : -1), 0, f.length - 1)][0];
      this.view.snap = true;
    }
    if (k === 'webm') {
      if (this.rec) {
        this.recordEnd();
        el.textContent = 'Record WebM';
        return;
      }
      try {
        this.rec = recording($('game'), (blob) => {
          if (blob) this.save(blob, 'webm');
          else el.textContent = 'Encoder unavailable';
        });
        el.textContent = 'Stop recording';
        if (!this.playing) this.toggle();
      } catch {
        this.rec = null;
        el.textContent = 'Unavailable';
        el.disabled = true;
      }
    }
  }
  draw(dt) {
    if (this.rec?.failed) {
      this.recordEnd();
      return;
    }
    if (this.rec && !this.rec.ready) return;
    const recordingNow = this.rec && this.playing;
    if (recordingNow) dt = 1 / this.rec.fps;
    if (this.playing) {
      this.pos = Math.min(this.max, this.pos + dt * this.rate);
      if (this.pos >= this.max) {
        this.playing = false;
        this.sync();
        const button = $('film').querySelector('[data-action=webm]');
        if (button) button.textContent = 'Record WebM';
      }
    }
    const f = this.movie.frames;
    let lo = 0,
      hi = f.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (f[m][0] <= this.pos) lo = m;
      else hi = m;
    }
    const a = f[lo],
      b = f[hi],
      k = clamp((this.pos - a[0]) / (b[0] - a[0] || 1));
    const vec = (o, i) => o.set(...[i, i + 1, i + 2].map((n) => a[n] + (b[n] - a[n]) * k));
    const g = this.g,
      d = g.me;
    if (g.endless && !(g.m === 11 && g.c.custom))
      while (g.nodes.length <= a[12] + 1) {
        g.extend(g.nodes.length);
        g.segment(g.nodes.length - 2);
      }
    g.time = this.pos;
    for (const e of g.entries) if (this.removed.has(e.id)) e.active = this.removed.get(e.id) > this.pos;
    for (const o of g.moving) {
      o.e.x = o.origin + Math.sin(this.pos * o.rate) * o.range;
      if (o.e.station) o.e.station.p.x = o.e.x;
    }
    for (const e of g.rings) if (e.move) e.x = e.origin + Math.sin(this.pos * 1.2) * e.move;
    if (a.length >= 19) {
      Object.assign(d.aim, { yaw: a[14], angle: a[15], power: a[16] });
      d.b.energy = a[17];
      if (a[19])
        a[19].forEach((p, i) => {
          const lerp = (j) => p[j] + ((b[19]?.[i]?.[j] ?? p[j]) - p[j]) * k;
          if (g.m === 0) {
            const pilot = g.drivers[i + 1];
            pilot.b.p.set(lerp(0), lerp(1), lerp(2));
            pilot.b.rot.set(lerp(3), lerp(4), lerp(5));
            pilot.phase = p[6] ? 'finished' : 'fly';
          } else if (g.m === 5) {
            const pin = g.pins[i];
            pin.p.set(lerp(0), 63, lerp(1));
            pin.lean = lerp(2);
            pin.axis.set(p[3], 0, p[4]).normalize();
          }
        });
    }
    d.index = a[12];
    d.phase = a[18] || 'fly';
    d.charge = a[13];
    vec(d.b.p, 1);
    vec(d.b.rot, 4);
    vec(d.b.v, 7);
    d.b.gear = !!a[10];
    d.b.hp = a[11];
    this.view.render(dt, this.pos, { cam: this.cam, replay: { d, path: this.line ? this.path : null } });
    if (recordingNow) {
      this.rec.add();
      if (!this.playing) this.recordEnd();
    }
    $('timeline').value = this.pos;
    $('time').textContent = clock(this.pos) + '  /  ' + clock(this.max);
    if (this.capture) {
      this.capture = false;
      $('game').toBlob((blob) => this.save(blob, 'png'));
    }
  }
}
