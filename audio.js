// All sources are original Web Audio synthesis. Loops share a two-second noise table.
export class Sound {
  constructor(c) {
    this.c = c;
  }
  enable() {
    if (!this.c.sound) return;
    if (this.ac) {
      if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
      return;
    }
    if (!window.AudioContext) return;
    const a = (this.ac = new AudioContext()),
      master = (this.out = a.createGain()),
      limit = a.createDynamicsCompressor();
    master.gain.value = this.c.volume;
    master.connect(limit);
    limit.connect(a.destination);
    this.buf = a.createBuffer(1, 2 * a.sampleRate, a.sampleRate);
    const data = this.buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.wind = this.voice('noise', 300);
    this.roll = this.voice('noise', 60);
    this.drive = this.voice('sawtooth', 40);
    this.jet = this.voice('noise', 600);
  }
  voice(type, freq) {
    const a = this.ac,
      g = a.createGain(),
      f = a.createBiquadFilter(),
      n = type === 'noise',
      osc = n ? a.createBufferSource() : a.createOscillator();
    if (n) {
      osc.buffer = this.buf;
      osc.loop = true;
    } else {
      osc.type = type;
      osc.frequency.value = freq;
    }
    f.type = 'lowpass';
    f.frequency.value = n ? freq : freq * 3;
    f.Q.value = 0.5;
    g.gain.value = 0;
    osc.connect(f);
    f.connect(g);
    g.connect(this.out);
    return { osc, f, g, start: (delay) => osc.start(delay), freq: n ? f.frequency : osc.frequency, gain: g.gain };
  }
  tone(type, from, to, dur, vol, delay = 0) {
    if (!this.ac || !this.c.sound) return;
    const v = this.voice(type, from),
      t = this.ac.currentTime + delay;
    v.freq.setValueAtTime(from, t);
    v.freq.exponentialRampToValueAtTime(to, t + dur);
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(vol, t + Math.min(0.016, dur * 0.1));
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    v.start(t);
    v.osc.stop(t + dur + 0.03);
  }
  effect(kind, value = 1, mat = '') {
    if (!this.ac || !this.c.sound) return;
    const tone = this.tone.bind(this),
      p = 65 + value * 11;
    if (kind === 'charge') {
      tone('sawtooth', p, p * 3, 0.68, 0.135);
      tone('noise', 180 + value * 120, 2900, 0.53, 0.38);
      for (let j = 0; j < 3; j++) tone('square', 260 + j * 50, 50, 0.08, 0.055, j * 0.09);
    } else if (kind === 'launch') {
      tone('sine', 150, 26, 1, 0.96);
      tone('noise', 4800, 110, 0.99, 0.97);
      tone(value % 2 ? 'triangle' : 'sine', p * 4, 40 + value * 4, 0.62, 0.3, 0.04);
    } else if (kind === 'ring' || kind === 'buff' || kind === 'win') {
      for (let i = 0; i < (kind === 'win' ? 6 : 2); i++) {
        const h = (kind === 'buff' ? 420 : 640) * [1, 1.5, 2, 2.25, 2.5, 3][i];
        tone('sine', h, h, 0.38, 0.19, i * 0.079);
      }
    } else if (kind === 'splash' || kind === 'skip') {
      tone('noise', 380, 5800, 0.5, 0.48);
      tone('noise', 2300, 360, 0.78, 0.33, 0.07);
    } else if (kind === 'break') {
      for (let i = 0; i < 4; i++) tone('noise', 4000, 130, 0.26, 0.49, i * 0.056);
    } else if (kind === 'impact') {
      const v = Math.min(0.85, value / 42);
      tone('sine', mat === 'rubber' ? 270 : 103, mat === 'rubber' ? 88 : 32, 0.29, v);
      tone('noise', mat === 'metal' ? 6000 : 1600, 160, 0.28, v);
      if (mat === 'metal' || mat === 'rock') tone('triangle', 820, 360, 0.4, v * 0.18);
    } else tone('sine', 380, 720, 0.13, 0.12);
  }
  update(b, boost, muted) {
    if (!this.ac) return;
    const t = this.ac.currentTime,
      k = Math.min(b.v.length() / 105, 1.6),
      s = Math.min(b.omega.length() / 20, 1);
    this.out.gain.setTargetAtTime(muted || !this.c.sound ? 0 : this.c.volume, t, 0.04);
    const set = (v, f, g) => {
      if (!v.active) {
        v.start(0);
        v.active = true;
      }
      v.freq.setTargetAtTime(f, t, 0.09);
      v.gain.setTargetAtTime(g, t, 0.06);
    };
    set(this.wind, 230 + k * 1220, 0.022 + k * 0.26);
    set(this.roll, b.wet ? 1100 : 110 + 300 * k, b.wet || b.grounded ? k * 0.37 : 0);
    set(this.drive, 37 + s * 83, s * 0.033);
    set(this.jet, 1300, boost ? 0.32 : 0);
  }
}
