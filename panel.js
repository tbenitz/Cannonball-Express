import {
  defaults,
  worlds,
  modes,
  pods,
  roles,
  launchers,
  weather,
  presets,
  physics,
  keys,
  edits,
  cameras,
  modLabels,
  surfaces,
  clock,
  clamp,
  pad,
  unlocks,
  rivals,
} from './data.js';
import { spec } from './physics.js';
import { ground, water, courseX } from './landscape.js';
import { $, icon, keyName } from './hud.js';
const nav = {
  menu: ['play', 'Overview'],
  events: ['flag', 'Events'],
  garage: ['garage', 'Garage'],
  map: ['map', 'Route map'],
  editor: ['edit', 'Course editor'],
  settings: ['settings', 'Settings'],
  controls: ['controls', 'Controls'],
  records: ['record', 'Records'],
  replay: ['replay', 'Replay'],
};
const clean = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const btn = (key, label, hot = false) =>
  '<button class="act ' + (hot ? 'hot' : '') + '" data-action="' + key + '">' + label + '</button>';
const field = (title, inner) => '<label class="field">' + title + inner + '</label>';
const grid = (s) => '<div class="grid">' + s + '</div>';
const metric = (label, value) =>
  '<div class="metric"><span>' + label + '</span><strong>' + value + '</strong></div>';
const metrics = (vals) =>
  '<div class="metrics">' +
  Object.entries(vals)
    .map(([a, b]) => metric(a, b))
    .join('') +
  '</div>';
const row = (s) => '<div class="row">' + s + '</div>';
const block = (tag, title, description = '') =>
  '<div class="block"><span class="tag">' + tag + '</span><h2>' + title + '</h2><p>' + description + '</p></div>';
const opt = (key, values, idx, limit = 100) =>
  '<select data-field="' +
  key +
  '" aria-label="' +
  clean(key) +
  '">' +
  values
    .map(
      (v, i) =>
        '<option value="' +
        i +
        '" ' +
        (i === idx ? 'selected' : '') +
        (i >= limit ? ' disabled' : '') +
        '>' +
        clean(v) +
        (i >= limit ? ' · Locked' : '') +
        '</option>',
    )
    .join('') +
  '</select>';
const labels = {
  pitch: 'Elevate / pitch / drive',
  dive: 'Lower / dive / reverse',
  left: 'Aim or steer left',
  right: 'Aim or steer right',
  spinL: 'Roll left',
  spinR: 'Roll right',
  powerDown: 'Decrease power',
  powerUp: 'Increase power',
  boost: 'Correction boost',
  brake: 'Air / ground brake',
  gear: 'Airfoils',
  target: 'Align to receiver',
  launch: 'Fire',
  display: 'Telemetry',
  camera: 'Camera',
  recover: 'Recover or end attempt',
  pause: 'Pause',
  map: 'Map',
  replay: 'Replay',
};
const tiers = ['Stock', 'Sport', 'Pro'];
export class Panel {
  constructor(store, view, api) {
    this.store = store;
    this.view = view;
    this.api = api;
    this.tab = '';
    this.tool = 9;
    this.range = 14;
    this.height = 65;
    this.type = 0;
    this.page = 0;
    $('page').onchange = (e) => this.change(e.target);
    $('page').oninput = (e) => {
      const el = e.target;
      if (el.type === 'range') el.previousElementSibling.querySelector('output').textContent = el.value;
    };
  }
  open(tab) {
    this.binding = null;
    if (!this.tab) {
      this.d = structuredClone(this.g.c);
      this.page = 0;
    }
    if (this.tab === 'garage' && tab !== 'garage') this.view.replacePod(this.g.c);
    this.tab = tab;
    this.show();
  }
  close() {
    this.binding = null;
    this.tab = '';
    $('modal').hidden = true;
  }
  show(keep = false) {
    const g = this.g,
      c = this.d,
      S = this.store,
      u = unlocks(S),
      tab = this.tab;
    const free = c.mode === 11 || c.free;
    const sel = (key, title, values, limit = 100) => field(title, opt(key, values, c[key], limit));
    const check = (key, title) =>
      '<label class="field check">' +
      title +
      '<input data-field="' +
      key +
      '" type="checkbox" ' +
      (c[key] ? 'checked' : '') +
      '></label>';
    const range = (key, title, min, max, step = 1, val = c[key]) =>
      field(
        '<span>' + title + '<output>' + val + '</output></span>',
        '<input type="range" data-field="' +
          key +
          '" min="' +
          min +
          '" max="' +
          max +
          '" step="' +
          step +
          '" value="' +
          val +
          '">',
      );
    const old = keep ? $('page').scrollTop : 0;
    $('modal').hidden = false;
    $('modal').className = tab;
    $('tabs').innerHTML = Object.entries(nav)
      .map(
        ([k, [i, v]]) =>
          '<button data-action="tab-' +
          k +
          '" class="' +
          (k === tab ? 'live' : '') +
          '" ' +
          (k === 'replay' && !this.api.hasFilm() ? 'disabled' : '') +
          '><i>' +
          icon(i) +
          '</i>' +
          v +
          '</button>',
      )
      .join('');
    $('level').innerHTML =
      'Pilot level ' +
      (u.level + 1) +
      ' · ' +
      S.xp +
      ' XP<b style="background:linear-gradient(to right,#ff7439 ' +
      (u.level >= 5 ? 100 : (S.xp % 250) / 2.5) +
      '%,#263f50 0)"></b><p>' +
      (this.api.storage
        ? u.level >= 5
          ? 'All equipment available'
          : 250 - (S.xp % 250) + ' XP to next level'
        : 'Session only') +
      '</p>';
    $('head').firstChild.textContent =
      tab === 'result' ? this.summary.label : tab === 'menu' ? 'Flight deck' : nav[tab][1];
    let body = '',
      actions = btn('close', g.over ? 'Return' : 'Resume', true);
    const apply = btn('start', 'Start event', true),
      back = btn('tab-menu', 'Overview');
    if (tab === 'menu') {
      const m = g.c.mode;
      body =
        block(worlds[g.c.world] + '  /  ' + physics[g.c.physics], modes[m][0], modes[m][1]) +
        metrics({
          Capsule: pods[g.c.pod],
          Distance: Math.round(g.stats.distance) + ' m',
          Score: g.stats.score.toLocaleString(),
        }) +
        '<h3>Flight plan</h3><p>Gold rings build your combo. A blue gate adds speed. Catch the turquoise deck to dock and recharge. Turn on Auto-chain for continuous launches. The dotted line predicts flight up to the first impact. Wind, controls and pickups can change the result.</p>' +
        '<h3>Quick access</h3>' +
        row(
          btn('tab-events', 'Choose event') +
            btn('tab-garage', 'Customize') +
            btn('tab-controls', 'Flight guide') +
            (this.api.hasFilm() ? btn('tab-replay', 'Watch replay') : ''),
        ) +
        '<h3>Progress</h3><p>Earn XP by finishing events and catching stations. Each level opens more worlds, capsules and parts. Free play and Creative Sandbox open everything immediately.</p>';
      actions =
        (g.started && g.endless && !g.over ? btn('retire', 'Finish run') : '') +
        btn('restart', 'Restart') +
        actions;
    }
    if (tab === 'events') {
      body =
        grid(
          sel('world', 'World', worlds, free ? 99 : u.world) +
            sel('weather', 'Weather & light', weather) +
            field(
              'World seed',
              '<input data-field="seed" type="number" min="1" max="9999999" value="' + c.seed + '">',
            ) +
            check('free', 'Free play · unlock everything'),
        ) +
        '<div class="choices">' +
        modes
          .map(([n], i) => {
            const locked = !free && i >= u.mode && i < 10;
            return (
              '<button class="choice ' +
              (i === c.mode ? 'selected' : '') +
              '" data-action="mode-' +
              i +
              '" ' +
              (locked ? 'disabled' : '') +
              '><small>' +
              (locked
                ? 'LEVEL ' + (i - 6)
                : 'EVENT ' + pad(i + 1) + (S.completions[i + '-' + c.world] ? ' · ✓' : '')) +
              '</small><b>' +
              n +
              '</b></button>'
            );
          })
          .join('') +
        '</div><p class="help">' +
        modes[c.mode][1] +
        '</p>';
      if (c.mode === 0)
        body += grid(
          range('ai', 'AI pilots', 0, 7) + sel('difficulty', 'Pilot skill', ['Rookie', 'Sport', 'Expert']),
        );
      body += grid(
        sel('launcher', 'Starting launcher', launchers, free ? 99 : u.launcher) +
          (c.mode === 11 ? check('custom', 'Include course edits') : check('autoFire', 'Auto-chain launches')),
      );
      actions = btn('tab-settings', 'Physics') + btn('tab-garage', 'Garage') + apply;
    }
    if (tab === 'garage') {
      const a = spec(c.pod, c.surface, c.mods);
      this.view.replacePod(c);
      body =
        field('Capsule', opt('pod', pods, c.pod, free ? 99 : u.pod)) +
        '<p class="help">' +
        roles[c.pod] +
        '</p>' +
        metrics({
          Mass: a.mass + ' kg',
          Drag: a.drag.toFixed(2),
          Grip: a.grip.toFixed(2),
          Armor: a.armor.toFixed(2),
          Bounce: a.bounce.toFixed(2),
          Lift: a.lift.toFixed(2),
        }) +
        '<h3>Exterior</h3>' +
        sel('surface', 'Contact material', surfaces) +
        grid(
          field('Paint', '<input type="color" value="' + c.paint + '" data-field="paint">') +
            field('Lighting', '<input type="color" value="' + c.light + '" data-field="light">'),
        ) +
        '<h3>Equipment</h3>' +
        grid(
          Object.keys(modLabels)
            .map((k) =>
              k === 'ballast'
                ? range('mod-ballast', 'Ballast (kg)', 0, 200, 10, c.mods.ballast)
                : field(modLabels[k], opt('mod-' + k, tiers, c.mods[k], free || u.level >= 1 ? 3 : 2)),
            )
            .join(''),
        ) +
        '<p class="help">Parts add weight. Fin upgrades reduce drag. Extra padding softens impacts and reduces rebound. Free play opens all parts.</p>' +
        (S.designs.length
          ? field(
              'Stored designs',
              opt(
                'design',
                [
                  'Select a setup',
                  ...S.designs.map((x, i) => pad(i + 1) + ' · ' + pods[x.pod] + ' · ' + surfaces[x.surface]),
                ],
                0,
              ),
            )
          : '');
      actions = btn('tab-events', 'Events') + btn('saveDesign', 'Save design') + apply;
    }
    if (tab === 'settings') {
      body =
        '<h3>Handling</h3>' +
        grid(
          sel('physics', 'Physics', physics) +
            sel('damage', 'Damage', ['Indestructible', 'Cosmetic', 'Forgiving', 'Mechanical', 'Hardcore']) +
            check('auto', 'Target the next receiver') +
            check('assists', 'Catch & recovery assists') +
            check('autoFire', 'Auto-chain launches') +
            check('stabilize', 'Gyro stabilization') +
            check('powerups', 'Pickups outside Realistic') +
            check('telemetry', 'Advanced telemetry'),
        ) +
        (c.physics === 3
          ? '<h3>Extreme sandbox</h3>' +
            grid(
              range('gravity', 'Gravity (m/s²)', 0.2, 40, 0.1) +
                range('energy', 'Launch energy ×', 0.1, 10, 0.1) +
                range('wind', 'Wind ×', 0, 4, 0.05),
            )
          : '') +
        '<h3>Camera & audio</h3>' +
        grid(
          sel('camera', 'Starting view', cameras) +
            check('spinCam', 'Cockpit follows shell') +
            range('shake', 'Impact shake', 0, 1, 0.01) +
            range('blur', 'Speed blur', 0, 1, 0.01) +
            check('sound', 'Audio') +
            range('volume', 'Volume', 0, 1, 0.01),
        ) +
        '<h3>Graphics & simulation</h3>' +
        grid(
          sel('quality', 'Graphics preset', presets) +
            check('adaptive', 'Adaptive resolution') +
            check('compute', 'WebGPU terrain lighting') +
            range('scale', 'Render scale', 0.5, 1.25, 0.05) +
            sel('precision', 'Simulation ticks', ['60 Hz', '90 Hz', '120 Hz']) +
            Object.entries({
              terrain: 'Terrain',
              texture: 'Textures',
              draw: 'View distance',
              water: 'Water detail',
              shadow: 'Shadows',
              reflection: 'Reflections',
              particles: 'Particles',
            })
              .map(([k, v]) => sel(k, v, presets))
              .join('') +
            range('ai', 'AI pilots', 0, 7) +
            sel('difficulty', 'Pilot skill', ['Rookie', 'Sport', 'Expert']),
        ) +
        '<p class="help">Medium uses adaptive resolution. Low disables post-processing. Choosing a preset resets individual graphics options. Restarting applies changes to the course, graphics and simulation.</p>';
      actions = btn('tab-events', 'Events') + btn('start', 'Apply & restart', true);
    }
    if (tab === 'controls') {
      body =
        block(
          'Controls',
          'Launch & steer',
          'Drag to aim and scroll to change power. Right-drag to orbit. In flight, use pitch and steering for small corrections. Hold roll for a barrel roll. Use short boosts, brake before a landing, and extend airfoils to glide or float.',
        ) +
        '<p>Use recovery to return to the last launcher. In single-launch events it ends your attempt. In golf, wait for the capsule to stop before shooting again.</p><h3>Keyboard · select a control to rebind</h3>' +
        grid(
          Object.keys(keys)
            .map(
              (k) =>
                '<button class="bind" data-action="bind-' +
                k +
                '"><b>' +
                labels[k] +
                '</b><kbd>' +
                (this.binding === k ? 'Press key' : keyName(c.bindings[k])) +
                '</kbd></button>',
            )
            .join(''),
        ) +
        '<h3>Gamepad</h3><p>Left stick aims or steers. Right stick controls power and roll. A launches, B recovers, X toggles airfoils and Y changes view. RT boosts and LT brakes. Start pauses the game.</p>';
      actions = btn('resetKeys', 'Default keys') + btn('saveKeys', 'Save keys', true);
    }
    if (tab === 'map' || tab === 'editor') {
      const edit = tab === 'editor';
      if (edit) {
        body =
          grid(
            field(
              'Course name',
              '<input data-field="course" value="' + clean(c.course) + '" maxlength="36" type="text">',
            ) +
              field(
                'Place object',
                opt(
                  'tool',
                  edits.map((s) => s[0].toUpperCase() + s.slice(1)),
                  this.tool,
                ),
              ) +
              range('height', 'Height (m)', -10, 180, 1, this.height) +
              range('range', 'Radius (m)', 5, 65, 1, this.range) +
              field('New launcher', opt('type', launchers, this.type)) +
              sel('launcher', 'Starting launcher', launchers),
          ) +
          '<p class="help">Click to place on the map. Travel goes left to right. Heights are relative to the ground, except pool levels, which are absolute. Place launchers in increasing distance order. Checkpoints also receive and relaunch.</p>';
      } else body = block(worlds[g.c.world], modes[g.m][0], modes[g.m][1]);
      body += '<canvas aria-label="Course overview" id="courseMap" width="950" height="316"></canvas>';
      if (edit) {
        body +=
          row(
            btn('undo', 'Undo') +
              btn('clear', 'Clear course') +
              '<span class="tag">' +
              c.edits.length +
              ' objects</span>',
          ) +
          (S.courses.length
            ? '<h3>Saved courses</h3>' +
              field('Load course', opt('loadCourse', ['Select a course', ...S.courses.map((x) => x.course)], 0))
            : '');
        actions = btn('saveCourse', 'Save course') + btn('test', 'Test in sandbox', true);
      } else {
        body +=
          '<p class="help">Orange marks your capsule. Cyan circles are receivers. Amber dots are scoring rings. White dots show your recorded path.</p>' +
          metrics({
            Distance: Math.round(g.stats.distance) + ' m',
            'Next receiver': g.next ? Math.round(g.b.p.distanceTo(g.next.p)) + ' m' : '—',
            Time: clock(g.time),
          });
        if (g.m === 0)
          body +=
            '<h3>Race order</h3>' +
            g.drivers
              .slice()
              .sort((a, b) => b.index - a.index || a.b.p.z - b.b.p.z)
              .map(
                (d, i) =>
                  '<p>' +
                  pad(i + 1) +
                  ' &nbsp; ' +
                  (d.ai < 0 ? '<strong>You</strong>' : rivals[d.ai]) +
                  '  ·  ' +
                  (d.finish ? clock(d.finish) : 'Station ' + (d.index + 1)) +
                  '</p>',
              )
              .join('');
      }
    }
    if (tab === 'records' || tab === 'result') {
      let s = g.stats;
      if (tab === 'records') {
        const list = Object.entries(S.records).reverse();
        this.page = clamp(this.page, 0, Math.max(0, list.length - 1));
        if (!list.length)
          body = block(
            'Personal records',
            'No results yet',
            'Finish a run to set your first record. Each physics and equipment category has its own results.',
          );
        else {
          body = field(
            'Event and record category',
            opt(
              'page',
              list.map((x) => x[0]),
              this.page,
            ),
          );
          s = list[this.page][1];
          body += '<h3>Personal bests</h3>';
        }
      } else {
        const summary = this.summary;
        body = block(
          worlds[g.c.world] + ' · ' + modes[g.m][0],
          g.endScore(),
          (g.m === 11 ? 'Sandbox session' : '+' + summary.xp + ' XP') +
            ' · ' +
            clock(g.time) +
            ' · ' +
            pods[g.c.pod],
        );
        actions =
          btn('tab-events', 'Events') +
          (this.api.hasFilm() ? btn('tab-replay', 'Replay') : '') +
          btn('restart', 'Try again', true);
      }
      if (tab === 'result' || s.runs) {
        const sp = (n) => Math.round(n * 3.6) + ' km/h',
          meters = (n) => Math.round(n) + ' m';
        body += metrics({
          Score: s.score.toLocaleString(),
          Time: s.time == null ? '—' : clock(s.time),
          Launches: s.launches || 0,
          'Launch speed': sp(s.launchSpeed),
          'Peak speed': sp(s.peakSpeed),
          'Peak altitude': meters(s.altitude),
          'First flight': meters(s.initial),
          'Longest launch': meters(s.longest),
          Distance: meters(s.distance),
          'Ground track': meters(s.ground),
          'Air time': s.totalAir.toFixed(1) + ' s',
          'Longest flight': s.airtime.toFixed(1) + ' s',
          Bounces: s.bounces,
          'Best chain': s.bestChain,
          Links: s.stations,
          Rings: s.rings,
          Rotations: s.flips,
          Skips: s.skips,
          'Longest skip': meters(s.longSkip),
          Crates: s.broken,
          Pins: s.pins,
          'Miss by': s.accuracy != null ? s.accuracy.toFixed(1) + ' m' : '—',
          'Race place': s.place ? '#' + s.place : '—',
          ...(s.runs ? { Runs: s.runs, Wins: s.wins || 0 } : {}),
        });
      }
    }
    $('page').innerHTML = body;
    $('actions').innerHTML = actions;
    $('page').scrollTop = old;
    if ($('courseMap')) this.drawMap(tab === 'editor');
  }
  change(el) {
    const k = el.dataset.field,
      c = this.d;
    if (!k) return;
    const val =
      el.type === 'checkbox' ? el.checked : ['color', 'text'].includes(el.type) ? el.value : Number(el.value);
    if (k.startsWith('mod-')) c.mods[k.slice(4)] = val;
    else if (['tool', 'range', 'height', 'type', 'page'].includes(k)) {
      this[k] = val;
      if (k === 'tool')
        this.height =
          { ring: 65, gate: 32, launcher: 8, checkpoint: 8, wall: 0, ramp: 0, pool: 0, hill: 25 }[edits[val]] ?? 7;
    } else if (k === 'loadCourse') {
      if (val) Object.assign(c, structuredClone(this.store.courses[val - 1]));
    } else if (k === 'design') {
      if (val) {
        Object.assign(c, structuredClone(this.store.designs[val - 1]));
        c.free = true;
      }
    } else if (k === 'seed') c.seed = clamp(Math.round(val) || 1, 1, 9999999);
    else c[k] = val;
    if (k === 'quality')
      for (const name of ['terrain', 'shadow', 'draw', 'water', 'reflection', 'texture', 'particles'])
        c[name] = val;
    if (k === 'free' && !val) this.enforce();
    if (!['seed', 'course', 'volume', 'shake', 'blur', 'gravity', 'energy', 'wind', 'scale'].includes(k))
      this.show(true);
  }
  enforce() {
    const u = unlocks(this.store),
      c = this.d;
    if (c.mode === 11 || c.free) return;
    if (c.mode >= u.mode && c.mode < 10) c.mode = 0;
    if (c.launcher >= u.launcher) c.launcher = 0;
    if (c.pod >= u.pod) c.pod = 0;
    if (c.world >= u.world) c.world = 0;
    if (!u.level) for (const k in c.mods) if (k !== 'ballast') c.mods[k] = Math.min(c.mods[k], 1);
  }
  bind(code) {
    const c = this.d,
      k = this.binding;
    if (code !== 'Escape' && !code.startsWith('Meta')) {
      const swap = Object.keys(c.bindings).find((key) => c.bindings[key] === code);
      if (swap) c.bindings[swap] = c.bindings[k];
      c.bindings[k] = code;
    }
    this.binding = null;
    this.show(true);
  }
  action(key, btn) {
    const [act, value] = key.split('-'),
      c = this.d,
      g = this.g,
      S = this.store,
      a = this.api;
    switch (act) {
      case 'close':
        a.close();
        break;
      case 'tab':
        if (value === 'replay') a.playMovie();
        else a.open(value);
        break;
      case 'mode':
        c.mode = +value;
        c.custom = false;
        this.enforce();
        if (c.mode === 9) c.pod = 4;
        if (c.mode === 7) c.pod = 11 < this.podLimit() ? 11 : 1;
        this.show(true);
        break;
      case 'start':
        this.enforce();
        if (c.mode !== 11) c.custom = false;
        if (c.physics !== 3) c.wind = 1;
        a.start(c);
        break;
      case 'restart':
        a.start(g.c);
        break;
      case 'retire':
        g.finish('Run complete');
        break;
      case 'bind':
        this.binding = value;
        this.show(true);
        break;
      case 'saveKeys':
        g.c.bindings = S.config.bindings = structuredClone(c.bindings);
        a.persist();
        a.close();
        break;
      case 'resetKeys':
        c.bindings = { ...keys };
        this.binding = null;
        this.show(true);
        break;
      case 'saveDesign':
        S.designs.unshift(
          structuredClone({ pod: c.pod, surface: c.surface, paint: c.paint, light: c.light, mods: c.mods }),
        );
        S.designs.length = Math.min(S.designs.length, 32);
        a.persist();
        this.show(true);
        $('actions').firstChild.nextSibling.textContent = 'Design saved';
        break;
      case 'undo':
        c.edits.pop();
        this.show(true);
        break;
      case 'clear':
        c.edits = [];
        this.show(true);
        break;
      case 'saveCourse': {
        c.course = c.course.trim() || 'My course';
        const { course, world, seed, weather, edits, launcher } = c;
        S.courses.unshift(structuredClone({ course, world, seed, weather, edits, launcher, custom: true }));
        a.persist();
        this.show(true);
        $('actions').firstChild.textContent = 'Course saved';
        break;
      }
      case 'test':
        a.start({ ...c, mode: 11, custom: true });
        break;
    }
  }
  podLimit() {
    return this.d.free ? 99 : unlocks(this.store).pod;
  }
  drawMap(edit) {
    const canvas = $('courseMap'),
      ctx = canvas.getContext('2d'),
      w = canvas.width,
      h = canvas.height,
      g = this.g,
      c = edit ? this.d : g.c;
    const start = edit ? 0 : Math.max(0, -g.b.p.z - 1450),
      span = edit ? 1480 : Math.max(960, Math.min(2450, -(g.nodes.at(-1)?.p.z || -1000) + 220 - start));
    const px = (z) => 30 + ((-z - start) * (w - 60)) / span,
      py = (x) => h * 0.5 + (x * h) / 466;
    const wx = (y) => (y / h - 0.5) * 466,
      wz = (x) => -start - ((x - 30) * span) / (w - 60);
    for (let i = 0; i < w; i += 5)
      for (let j = 0; j < h; j += 5) {
        const x = wx(j),
          z = wz(i),
          y = ground(x, z, c);
        ctx.fillStyle = y < water(x, z, 0, c) ? '#0d627b' : 'hsl(196 23% ' + clamp(18 + y * 0.18, 14, 56) + '%)';
        ctx.fillRect(i, j, 5, 5);
      }
    ctx.font = 'bold 16px sans-serif';
    ctx.strokeStyle = '#ffffff40';
    for (let i = Math.ceil(start / 250) * 250; i <= start + span; i += 250) {
      const x = px(-i);
      ctx.fillStyle = '#cfe2e9';
      ctx.fillText(i + ' m', x, 20);
      ctx.fillRect(x, 26, 1, h - 26);
    }
    const dot = (x, z, r, color, text) => {
      ctx.beginPath();
      ctx.arc(px(z), py(x), r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      if (text) {
        ctx.fillStyle = '#fff';
        ctx.fillText(text, px(z) + 10, py(x) - 8);
      }
    };
    if (edit) {
      dot(0, 0, 9, '#ff7a32', 'Start');
      for (const e of c.edits)
        dot(e.x, e.z, clamp(e.radius / 3, 5, 15), e.kind === 'ring' ? '#ffaf39' : '#50ebe3', e.kind);
      canvas.style.cursor = 'crosshair';
      canvas.onclick = (e) => {
        const r = canvas.getBoundingClientRect();
        const x = Math.round(wx(((e.clientY - r.top) / r.height) * h)),
          z = Math.min(-32, Math.round(wz(((e.clientX - r.left) / r.width) * w)));
        c.edits.push({ kind: edits[this.tool], x, z, radius: this.range, height: this.height, type: this.type });
        this.show(true);
      };
    } else {
      for (const e of g.rings) if (!e.hit) dot(e.x, e.z, 4, '#ffb732');
      for (const n of g.nodes) dot(n.p.x, n.p.z, 10, '#5ee5dc', pad(n.i + 1));
      for (let i = 0; i < g.history.length; i += 5) {
        const p = g.history[i];
        dot(p[1], p[3], 1.6, '#fff');
      }
      dot(g.b.p.x, g.b.p.z, 8, '#ff612c');
    }
  }
}
