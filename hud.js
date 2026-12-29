import { worlds, modes, pods, buffs, launchers, pad, rad, clock, cameras, clamp } from './data.js';
import { windAt } from './physics.js';
export const $ = (id) => document.getElementById(id);
const paths = {
  pin: 'M18.5 10c0 5-6.5 11-6.5 11S5.5 15 5.5 10a6.5 6.5 0 1 1 13 0 M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  volume: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m0-6-6 6',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6 3V6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M5 5l14 14M19 5 5 19',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  fast: 'M4 5l6 7-6 7m9-14 6 7-6 7',
  target: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M13 12h-2',
  flag: 'M4 21V3m0 1h6l3 2h7v10h-7l-3-2H4',
  garage: 'M3 21V9l9-6 9 6v12M7 21V11h10v10M7 15h10M7 19h10',
  settings: 'M3 6h3m5 0h10M3 18h10m5 0h3M3 12h10m5 0h3M6 4h5v4H6zM13 10h5v4h-5zM13 16h5v4h-5z',
  record: 'M7 3h10v6q0 7-5 7T7 9zM6 5H2q0 7 5 7m10-7h5q0 7-5 7M12 16v5m-5 0h10',
  edit: 'M3 21l1-6L16 3l5 5L9 20zM13 6l5 5',
  replay: 'M5 7a9 9 0 1 1-1 8M4 2v6h6M10 9l5 3-5 3z',
  controls: 'M4 6h16l2 13H2zM6 11h4M8 9v4m7 0h.5m2-3h.5',
  play: 'M6 3v18l14-9z',
};
export const icon = (k) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>';
export const keyName = (k) =>
  ({
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    ControlLeft: 'Ctrl',
    ShiftLeft: 'Shift',
    Escape: 'Esc',
  })[k] ||
  k?.replace(/^(Key|Digit)/, '') ||
  '—';
const set = (id, s) => {
  const el = $(id);
  s = String(s);
  if (el.textContent !== s) el.textContent = s;
};
const html = (id, s) => {
  const el = $(id);
  if (el.last !== s) {
    el.innerHTML = s;
    el.last = s;
  }
};
export function soundIcon(c) {
  $('sound').innerHTML = '<i data-icon>' + icon(c.sound ? 'volume' : 'mute') + '</i>';
}
export function initHud(c) {
  document.querySelectorAll('i[data-icon]').forEach((e) => {
    if (e.dataset.icon) e.innerHTML = icon(e.dataset.icon);
  });
  set('world', worlds[c.world]);
  set('mode', modes[c.mode][0].replace('Cannonball Grand', 'Grand'));
  set('podName', pods[c.pod]);
  soundIcon(c);
  for (const [k, a, b] of [
    ['angBtns', 'pitch', 'dive'],
    ['dirBtns', 'left', 'right'],
    ['pwrBtns', 'powerDown', 'powerUp'],
  ]) {
    html(
      k,
      [a, b]
        .map((key) => '<button data-hold="' + key + '"><kbd>' + keyName(c.bindings[key]) + '</kbd></button>')
        .join(''),
    );
  }
  set('fireKey', keyName(c.bindings.launch));
}
let toastTimer;
export function toast(message, ms = 1600) {
  clearTimeout(toastTimer);
  set('toast', message);
  $('toast').classList.add('on');
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms);
}
const vec = (v) =>
  v
    .toArray()
    .map((n) => n.toFixed(1))
    .join('  ');
export function hud(g, v, fps) {
  const c = g.c,
    d = g.me,
    b = d.b,
    s = g.stats,
    a = d.aim,
    ready = d.phase === 'ready',
    hold = ready || d.phase === 'charge',
    speed = b.v.length(),
    next = g.next;
  $('visor').hidden = c.camera !== 1;
  $('center').hidden = false;
  $('fire').hidden = !hold;
  $('fire').disabled = !ready;
  $('vector').hidden = !hold;
  $('flight').hidden = hold;
  $('airData').hidden = hold;
  set('speed', Math.round(speed * 3.6));
  $('speedGauge').style.strokeDasharray = clamp(speed / 150) * 76 + ' 100';
  for (const [k, n] of [
    ['boost', b.energy],
    ['hp', b.hp],
  ]) {
    set(k + 'Text', Math.round(n) + '%');
    $(k + 'Fill').style.width = clamp(n, 0, 100) + '%';
  }
  if (hold) {
    set('angle', (a.angle / rad).toFixed(1) + '°');
    set('bearing', (a.yaw / rad).toFixed(1) + '°');
    set('power', Math.round(a.power * 100) + '%');
    $('powerSlider').value = a.power * 1000;
    $('powerSlider').style.background = 'linear-gradient(to right,#ff7732 ' + a.power * 100 + '%,#354653 0)';
    $('aim').hidden = !next;
    html('station', launchers[a.type] + ' <b> · ' + (g.info.energy / 1e6).toFixed(2) + ' MJ</b>');
    set('fireLabel', ready ? 'Launch' : 'Charging');
  } else {
    set(
      'station',
      d.phase === 'dock'
        ? 'Receiver engaged'
        : b.wet
          ? 'On water'
          : b.grounded
            ? b.surface
            : b.gear
              ? 'Wings deployed'
              : 'In flight',
    );
    html(
      'airData',
      '<div><strong>' +
        Math.round(b.p.y) +
        ' m</strong>Altitude</div><div><strong>' +
        Math.round(s.distance) +
        ' m</strong>Distance</div>',
    );
    set('score', s.score.toLocaleString() + ' PTS');
    set('stunt', g.combo + '× combo');
    const effect = Object.keys(b.buffs).find((i) => b.buffs[i] > g.time);
    set(
      'stage',
      effect
        ? buffs[effect] + ' · ' + Math.ceil(b.buffs[effect] - g.time) + ' s'
        : g.m === 5
          ? s.pins + ' pins'
          : g.m === 7
            ? s.broken + ' smashed'
            : g.m === 9
              ? s.skips + ' skips'
              : g.m === 4
                ? s.launches + ' shots'
                : s.rings + ' rings',
    );
  }
  const leg = g.single ? 0 : d.index;
  html(
    'routeText',
    g.single
      ? 'Launch <strong>01</strong> &nbsp; / &nbsp; ' + clock(g.time)
      : 'Station <strong>' + pad(leg + 1) + '</strong> <em>/</em> ' + (g.endless ? '∞' : pad(g.nodes.length)),
  );
  html(
    'stops',
    g.single
      ? ''
      : Array.from(
          { length: Math.min(g.nodes.length, 6) },
          (_, i) =>
            (i ? '<i class="' + (i <= leg % 6 ? 'past' : '') + '"></i>' : '') +
            '<b class="' +
            (i === leg % 6 ? 'now' : i < leg % 6 ? 'past' : '') +
            '"></b>',
        ).join(''),
  );
  const place =
    1 +
    g.drivers.slice(1).filter((r) => r.finish || r.index > d.index || (r.index === d.index && r.b.p.z < b.p.z - 1))
      .length;
  $('flyLabel').hidden = !g.started || g.single;
  set(
    'flyLabel',
    (g.m === 3
      ? 'Chain ' + Math.max(0, g.timer).toFixed(1) + ' s   ·   '
      : g.m === 0
        ? 'P' + place + ' / ' + g.drivers.length + '    ·    '
        : '') + clock(g.time),
  );
  const marker = $('navpoint');
  marker.hidden = !next || c.camera === 5 || c.camera === 6 || d.phase === 'dock';
  if (!marker.hidden) {
    const q = v.project(next.p),
      delta = b.p.distanceTo(next.p);
    marker.hidden = q.behind || delta < 38;
    const center = v.project(b.p),
      clash = !hold && Math.abs(center.x - q.x) < 96 && Math.abs(center.y - q.y) < 91;
    marker.style.left = clamp(q.x + (clash ? 105 : 0), 75, innerWidth - 75) + 'px';
    marker.style.top = clamp(q.y - 13, 135, innerHeight - 160) + 'px';
    setMarker(marker, (next.finish ? 'Finish' : next.target ? 'Target' : '') + ' ' + Math.round(delta) + ' m');
  }
  const hints = hold
    ? [
        ['pitch', 'dive', 'Angle'],
        ['left', 'right', 'Aim'],
        ['spinL', 'spinR', 'Spin ' + (Math.abs(a.spin) > 0.01 ? Math.round(a.spin * 100) + '%' : '')],
        ['target', 'Align'],
        ['camera', 'Camera'],
        ['pause', 'Menu'],
      ]
    : [
        ['left', 'right', 'Steer'],
        ['spinL', 'spinR', 'Roll'],
        ['boost', 'Boost'],
        ['brake', 'Brake'],
        ['gear', b.gear ? 'Fold' : 'Glide'],
        ['recover', 'Recover'],
      ];
  html(
    'keys',
    hints
      .filter((row) => next || row[0] !== 'target')
      .map(
        (row) =>
          '<span>' +
          row
            .slice(0, -1)
            .map((key) => '<kbd>' + keyName(c.bindings[key]) + '</kbd>')
            .join('') +
          ' ' +
          row.at(-1) +
          '</span>',
      )
      .join(''),
  );
  $('telemetry').hidden = !c.telemetry;
  if (c.telemetry) {
    const wind = windAt(b.p, c, g.time);
    set(
      'telemetry',
      Math.round(fps) +
        ' FPS   ' +
        Math.round(v.scale * 100) +
        '%   ' +
        cameras[c.camera] +
        (v.land.accelerated ? '  · GPU light' : '') +
        '\nVelocity   ' +
        vec(b.v) +
        ' m/s\nRotation   ' +
        vec(b.omega) +
        ' rad/s\nWind       ' +
        vec(wind) +
        ' m/s\nEnergy     ' +
        ((0.5 * b.spec.mass * speed * speed) / 1e6).toFixed(2) +
        ' MJ\nImpact     ' +
        b.accel.toFixed(1) +
        ' g' +
        (hold ? '\nContact    ' + vec(g.preview.at(-1)) + ' m\nForecast ends at first contact' : ''),
    );
  }
}
function setMarker(el, str) {
  if (el.firstChild.textContent !== str) el.firstChild.textContent = str;
}
