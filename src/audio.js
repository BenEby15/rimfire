// All sound is made here with Web Audio. Nothing is loaded.
const PENTA = [0, 2, 4, 7, 9];
const note = i => 196 * 2 ** ((Math.floor(i / 5) * 12 + PENTA[i % 5]) / 12); // G3 up a pentatonic scale
const TOP = 19;

export class Sound {
  constructor(enabled = true) { this.enabled = enabled; this.ctx = null; this.live = 0; this.lastTick = 0; this.humming = false; }

  // Call from a touch, click or key handler. Safari only starts audio there.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = this.ctx = new AC();
      this.master = c.createGain();
      const limiter = c.createDynamicsCompressor();
      limiter.threshold.value = -12; limiter.knee.value = 4; limiter.ratio.value = 20;
      limiter.attack.value = 0.002; limiter.release.value = 0.14;
      // A soft ceiling after the limiter, so a burst of hits can never clip.
      const clip = c.createWaveShaper(), curve = new Float32Array(1025);
      for (let i = 0; i < curve.length; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 1.4) / Math.tanh(1.4) * 0.95; }
      clip.curve = curve;
      this.master.connect(limiter).connect(clip).connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noise.getChannelData(0);
      let s = 1;
      for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; }
      this.master.gain.value = this.enabled ? 0.8 : 0;
      this.rumble();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  setEnabled(on) { this.enabled = on; if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.03); }
  suspend() { this.ctx?.suspend().catch(() => {}); }
  resume() { this.ctx?.resume().catch(() => {}); }

  rumble() {
    const c = this.ctx, out = this.hum = c.createGain();
    out.gain.value = 0; out.connect(this.master);
    for (const f of [43, 46.5]) { const o = c.createOscillator(); o.frequency.value = f; const g = c.createGain(); g.gain.value = 0.35; o.connect(g).connect(out); o.start(); }
    const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 110;
    n.connect(lp).connect(out); n.start();
  }
  setRumble(on) { if (!this.ctx || on === this.humming) return; this.humming = on; this.hum.gain.setTargetAtTime(on ? 0.11 : 0, this.ctx.currentTime, 0.4); }

  get ready() { return this.ctx && this.enabled && this.ctx.state === 'running' && this.live < 48; }

  env(src, peak, dur, at, attack = 0.003) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(g).connect(this.master);
    this.live++;
    src.onended = () => { this.live--; g.disconnect(); };
    return g;
  }
  tone(freq, { type = 'sine', peak = 0.2, dur = 0.2, delay = 0, to = 0, attack } = {}) {
    if (!this.ready) return;
    const at = this.ctx.currentTime + delay, o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    this.env(o, peak, dur, at, attack); o.start(at); o.stop(at + dur + 0.02);
  }
  hiss(freq, { type = 'bandpass', q = 1, peak = 0.2, dur = 0.1, delay = 0 } = {}) {
    if (!this.ready) return;
    const at = this.ctx.currentTime + delay, n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    n.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    n.connect(f); this.env(f, peak, dur, at, 0.001);
    n.start(at, (freq % 700) / 1000); n.stop(at + dur + 0.02);
  }

  brick(kind, combo) {
    const f = note(Math.min(TOP, Math.max(0, combo - 1))), k = String(kind)[0];
    this.tone(f, { type: 'triangle', peak: 0.2, dur: 0.24 });
    this.tone(f * 2.01, { peak: 0.06, dur: 0.12 });
    if (k === 's') { this.tone(1870, { type: 'square', peak: 0.035, dur: 0.18 }); this.tone(2790, { peak: 0.08, dur: 0.3 }); this.hiss(6500, { q: 3, peak: 0.16, dur: 0.07 }); }
    else if (k === 'o') { this.hiss(4200, { q: 1.4, peak: 0.22, dur: 0.11 }); this.hiss(7600, { q: 5, peak: 0.1, dur: 0.16, delay: 0.015 }); }
    else { this.hiss(2500, { q: 1.1, peak: 0.26, dur: 0.13 }); this.hiss(5600, { q: 4, peak: 0.09, dur: 0.14, delay: 0.02 }); }
  }
  paddle() { this.tone(170, { type: 'triangle', peak: 0.45, dur: 0.11, to: 88 }); this.hiss(900, { q: 2, peak: 0.2, dur: 0.04 }); }
  core() { this.tone(92, { peak: 0.5, dur: 0.3, to: 40 }); this.hiss(220, { type: 'lowpass', peak: 0.3, dur: 0.18 }); }
  launch() { this.tone(180, { type: 'sawtooth', peak: 0.1, dur: 0.18, to: 520 }); this.paddle(); }
  miss() { this.tone(300, { type: 'sawtooth', peak: 0.14, dur: 0.6, to: 55 }); this.hiss(400, { type: 'lowpass', peak: 0.3, dur: 0.5 }); }
  clear() { [5, 7, 8, 10, 12, 15].forEach((n, i) => { this.tone(note(n), { type: 'triangle', peak: 0.2, dur: 0.7, delay: i * 0.085 }); this.tone(note(n) * 2, { peak: 0.05, dur: 0.5, delay: i * 0.085 }); }); }
  over() { [7, 5, 3, 0].forEach((n, i) => this.tone(note(n) / 2, { type: 'sawtooth', peak: 0.13, dur: 0.55, delay: i * 0.2 })); this.tone(60, { peak: 0.4, dur: 1.4, delay: 0.6, to: 34 }); }
  beep(high) { this.tone(high ? 784 : 523, { type: 'triangle', peak: 0.2, dur: 0.16 }); }
  tick() {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTick < 0.022) return;
    this.lastTick = now;
    this.hiss(3400, { q: 6, peak: 0.16, dur: 0.018 });
  }

  events(list) {
    let bricks = 0;
    for (const e of list) {
      if (e.type === 'brick') { if (bricks++ < 3) this.brick(e.kind, e.combo); }
      else if (e.type === 'clear') this.clear();
      else if (['paddle', 'core', 'launch', 'miss', 'over'].includes(e.type)) this[e.type]();
    }
  }
}
