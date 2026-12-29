import { View } from './view.js';
import { Run } from './run.js';
import { Sound } from './audio.js';
import { load, save, writeMovie, readMovie } from './storage.js';
import { profile, defaults, clamp, rad, cameras } from './data.js';
import { $, initHud, hud, soundIcon, toast } from './hud.js';
import { Panel } from './panel.js';
import { Film } from './film.js';

const result = await load(),
  store = Object.assign(profile(), result.profile || {});
let g,
  c,
  paused = false,
  last = 0,
  t = 0,
  acc = 0,
  drawAvg = 0,
  drawCount = 0,
  fps = 60,
  lastAim = 0,
  lastSave = 0,
  boost = false;
let movie = await readMovie(),
  drag = null,
  stamp = 0;
const view = new View($('game')),
  music = new Sound(store.config),
  held = new Set(),
  padButtons = new Set(),
  analog = {};
const film = new Film(view, () => {
  view.load(g);
  open(g.over ? 'result' : 'menu');
});
function persist() {
  save(store).catch(() => {
    if (result.persistent) toast('Save unavailable · session only');
  });
}
function keep() {
  if (g.history.length < 3) return;
  movie = g.movie();
  lastSave = g.time;
  writeMovie(movie).catch(() => toast('Replay available this session only'));
}
const panel = new Panel(store, view, {
  start,
  close,
  persist,
  open,
  playMovie,
  hasFilm: () => g.history.length > 4 || !!movie,
  storage: result.persistent,
});
function begin(next) {
  c = structuredClone(next);
  if (!c.custom) c.edits = [];
  g = new Run(c, notify);
  music.c = c;
  store.config = structuredClone(c);
  persist();
  view.load(g);
  initHud(c);
  lastSave = acc = 0;
  panel.g = g;
  stamp = performance.now();
}
function start(next) {
  if (g?.history.length > 4 && !g.over) keep();
  begin(next);
  close();
}
function open(tab) {
  paused = true;
  held.clear();
  drag = null;
  panel.open(tab);
  $('hud').hidden = true;
}
function close() {
  if (panel.tab === 'garage') view.replacePod(c);
  if (g.over) {
    if (panel.tab !== 'result') open('result');
    else start(c);
    return;
  }
  panel.close();
  paused = false;
  last = performance.now();
  acc = 0;
  $('hud').hidden = false;
  view.snap = true;
  initHud(c);
}
function notify(k, d) {
  if (k === 'finish') {
    const old = store.xp;
    const xp = g.saveResult(store);
    persist();
    keep();
    music.effect('win');
    panel.summary = { ...d, xp, old };
    open('result');
    return;
  }
  if (k === 'award') toast(d.label + '  +' + d.n, 1100);
  else if (k === 'dock') toast('Station ' + (d + 1) + ' · Ready', 1250);
  else if (k === 'recover') {
    toast(d);
    view.snap = true;
  } else if (k === 'impact' || k === 'break' || k === 'splash' || k === 'skip') {
    music.effect(k, d.speed, d.mat);
    view.fx.burst(k, d);
    view.shake = Math.min(1.6, (d.speed || 0) / 24);
  } else {
    if (k === 'launch') view.shake = 0.95;
    if (k === 'buff' && d) toast(d);
    music.effect(k, typeof d === 'number' ? d : 1);
  }
}
function playMovie() {
  const clip = g.history.length > 4 ? g.movie() : movie;
  if (!clip) return;
  if (g.history.length > 4) keep();
  paused = true;
  held.clear();
  panel.close();
  $('hud').hidden = true;
  film.start(clip);
}
function adjust(yaw, pitch, power, spin) {
  if (g.me.phase !== 'ready' || paused) return;
  const a = g.me.aim;
  a.yaw += yaw;
  a.angle = clamp(a.angle + pitch, -5 * rad, 85 * rad);
  a.power = clamp(a.power + power, 0.001, 1);
  a.spin = clamp(a.spin + spin, -1, 1);
  if (a.yaw > Math.PI) a.yaw -= Math.PI * 2;
  if (a.yaw < -Math.PI) a.yaw += Math.PI * 2;
  g.dirty = true;
}
function act(key) {
  music.enable();
  if (film.active) {
    if (key === 'pause' || key === 'replay') film.stop();
    if (key === 'launch') film.toggle();
    if (key === 'camera') film.angle();
    return;
  }
  if (key === 'pause') {
    paused ? close() : open('menu');
    return;
  }
  if (key === 'map') {
    paused && panel.tab === 'map' ? close() : open('map');
    return;
  }
  if (key === 'replay') {
    if (g.history.length > 4 || movie) playMovie();
    else toast('Launch first to record a replay');
    return;
  }
  if (paused) return;
  const b = g.b;
  switch (key) {
    case 'menu':
    case 'garage':
    case 'events':
      open(key);
      break;
    case 'launch':
      g.fire();
      break;
    case 'recover':
      if (g.started) g.recover();
      else {
        b.gear = false;
        g.aim();
        toast('Launch settings reset');
      }
      break;
    case 'target':
      if (g.me.phase === 'ready') {
        g.aim(g.me, true);
        toast('Trajectory aligned');
      }
      break;
    case 'gear':
      b.gear = !b.gear;
      g.dirty = true;
      toast(b.gear ? 'Airfoils extended' : 'Airfoils retracted');
      break;
    case 'camera':
      c.camera = (c.camera + 1) % cameras.length;
      toast(cameras[c.camera]);
      break;
    case 'sound':
      c.sound = !c.sound;
      store.config.sound = c.sound;
      music.enable();
      soundIcon(c);
      persist();
      break;
    case 'display':
      c.telemetry = !c.telemetry;
      store.config.telemetry = c.telemetry;
      persist();
      break;
  }
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  music.enable();
  if (film.active) film.action(action);
  else if (paused) panel.action(action, btn);
  else act(action);
  btn.blur();
});
document.addEventListener('pointerdown', (e) => {
  music.enable();
  const btn = e.target.closest('[data-hold]');
  if (!btn) return;
  held.add(btn.dataset.hold);
  const a = btn.dataset.hold;
  adjust(
    (a === 'left' ? -0.5 : a === 'right' ? 0.5 : 0) * rad,
    (a === 'pitch' ? 0.5 : a === 'dive' ? -0.5 : 0) * rad,
    a === 'powerUp' ? 0.01 : a === 'powerDown' ? -0.01 : 0,
    0,
  );
});
$('powerSlider').oninput = (e) => {
  g.me.aim.power = +e.target.value / 1000;
  g.dirty = true;
};
$('game').onpointerdown = (e) => {
  if (paused && !film.active) return;
  drag = {
    x: e.clientX,
    y: e.clientY,
    orbit: e.button === 2 || g.me.phase !== 'ready' || c.camera === 6 || film.active,
  };
  if (drag.orbit) {
    if (film.active) film.setCam(6);
    else c.camera = 6;
  }
  e.target.setPointerCapture(e.pointerId);
};
$('game').oncontextmenu = (e) => e.preventDefault();
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (drag.orbit) {
    view.orbit[0] -= x * 0.008;
    view.orbit[1] = clamp(view.orbit[1] + y * 0.006, -1.15, 1.4);
  } else adjust(x * 0.0019, -y * 0.0019, 0, 0);
});
function releasePointer() {
  drag = null;
  for (const e of document.querySelectorAll('[data-hold]')) held.delete(e.dataset.hold);
}
window.addEventListener('pointerup', releasePointer);
window.addEventListener('pointercancel', releasePointer);
$('game').addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (film.active || c.camera === 6) view.orbit[2] = clamp(view.orbit[2] + e.deltaY * 0.025, 3.3, 120);
    else adjust(0, 0, -e.deltaY * 0.00025, 0);
  },
  { passive: false },
);
const codeToAction = (code) => Object.keys(c.bindings).find((k) => c.bindings[k] === code);
window.addEventListener('keydown', (e) => {
  if (paused && panel.binding) {
    e.preventDefault();
    panel.bind(e.code);
    return;
  }
  if (e.metaKey || e.altKey) return;
  if (paused && e.code !== 'Escape' && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (paused && e.code !== 'Escape' && e.code !== c.bindings.pause && e.code !== c.bindings.map && !film.active)
    return;
  const key = e.code === 'Escape' ? 'pause' : codeToAction(e.code);
  if (!key) return;
  e.preventDefault();
  if (e.repeat) return;
  held.add(key);
  if (!paused) {
    const tap = {
      left: [-0.22, 0, 0, 0],
      right: [0.22, 0, 0, 0],
      pitch: [0, 0.22, 0, 0],
      dive: [0, -0.22, 0, 0],
      powerUp: [0, 0, 0.005, 0],
      powerDown: [0, 0, -0.005, 0],
      spinL: [0, 0, 0, -0.03],
      spinR: [0, 0, 0, 0.03],
    }[key];
    if (tap) adjust(tap[0] * rad, tap[1] * rad, tap[2], tap[3]);
  }
  act(key);
});
window.addEventListener('keyup', (e) => held.delete(codeToAction(e.code)));
window.addEventListener('blur', () => {
  held.clear();
  releasePointer();
  if (g?.started && !paused) open('menu');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && g?.started) {
    if (!paused) open('menu');
    if (g.time - lastSave > 2) keep();
  }
});
window.addEventListener('resize', () => view.resize());
const down = (k) => held.has(k) || padButtons.has(k);
function gamepad() {
  const p = navigator.getGamepads?.()?.[0],
    old = new Set(padButtons);
  padButtons.clear();
  const axis = (n) => (Math.abs(p?.axes[n] || 0) > 0.15 ? p.axes[n] : 0);
  analog.x = axis(0);
  analog.y = -axis(1);
  analog.roll = axis(2);
  analog.power = -axis(3);
  if (!p) return;
  const fields = [
    'launch',
    'recover',
    'gear',
    'camera',
    'brake',
    'boost',
    'brake',
    'boost',
    'map',
    'pause',
    '',
    '',
    'powerUp',
    'powerDown',
    'left',
    'right',
  ];
  fields.forEach((k, i) => {
    if (k && p.buttons[i]?.pressed) {
      padButtons.add(k);
      if (!old.has(k)) act(k);
    }
  });
}
function process(dt) {
  const turn = clamp(+down('right') - down('left') + analog.x, -1, 1),
    pitch = clamp(+down('pitch') - down('dive') + analog.y, -1, 1);
  const power = +down('powerUp') - down('powerDown') + analog.power,
    roll = clamp(+down('spinR') - down('spinL') + analog.roll, -1, 1);
  if (turn || pitch || roll || power)
    adjust(turn * dt * 0.58, pitch * dt * 0.49, power * dt * 0.29, roll * dt * 0.96);
  if (g.me.phase === 'ready' && (g.dirty || (g.started && t - lastAim > 0.24))) {
    g.refresh();
    lastAim = t;
  }
  boost = down('boost') && g.me.phase === 'fly' && g.b.energy > 0;
  const grounded = g.b.grounded || g.b.wet;
  const keys = {
    turn,
    pitch,
    roll,
    boost,
    brake: down('brake'),
    stabilize: c.stabilize,
    heading: grounded ? view.h : g.me.aim.yaw,
  };
  const fixed = 1 / [60, 90, 120][c.precision];
  acc += dt * (g.b.buffs[12] > g.time ? 0.42 : 1);
  while (acc >= fixed && !paused) {
    g.update(fixed, keys);
    acc -= fixed;
  }
  if (g.started && g.time - lastSave > 24) keep();
  if (g.dirty) g.refresh();
}
function animate(now) {
  const wall = Math.max(0.001, (now - last) / 1000);
  last = now;
  const dt = Math.min(wall, 0.105);
  gamepad();
  if (film.active) {
    film.draw(dt);
    music.update(g.b, false, true);
  } else if (!paused || panel.tab === 'garage') {
    t += dt;
    if (!paused) process(dt);
    const garage = paused && panel.tab === 'garage';
    if (view.needsSize) {
      view.resize();
      view.needsSize = false;
    }
    view.render(dt, t, { cam: c.camera, boost, garage });
    if (!paused) hud(g, view, fps);
    music.update(g.b, boost, paused);
    if (!paused && now - stamp > 1600) {
      drawAvg += wall;
      drawCount++;
      if (drawAvg > 1.45) {
        fps = drawCount / drawAvg;
        if (c.adaptive && g.started) {
          const v = clamp(view.scale + (fps < 27 ? -0.09 : fps > 53 ? 0.04 : 0), 0.62, 1);
          if (v !== view.scale) {
            view.scale = v;
            view.needsSize = true;
          }
        }
        drawAvg = drawCount = 0;
      }
    }
  } else music.update(g.b, false, true);
  requestAnimationFrame(animate);
}
begin({
  ...defaults,
  ...store.config,
  bindings: { ...defaults.bindings, ...store.config.bindings },
  mods: { ...defaults.mods, ...store.config.mods },
});
view.render(0, 0, { cam: c.camera });
hud(g, view, 60);
$('load').hidden = true;
if (!result.persistent) toast('Saving unavailable · session only', 4000);
requestAnimationFrame(animate);
