import { BANG_AT, IGNITION, ACTS } from '../core/Timeline.js';
import { clamp, lerp, smoothstep, track } from '../lib/math.js';

// The score. No samples: every sound is synthesised here, and all of it is
// steered by the journey, so picture and sound move as one in both directions.
//
//   bed       six detuned voices holding a chord that changes with each act
//   sub, air  a floor and a ceiling
//   shepard   an endless rise for inflation: nine octaves that never arrive
//   strain    a riser in the last moments before the beginning
//   events    the detonation, the ignition of the first star, bells
//
// Just before the Big Bang everything stops. The silence is part of it.

const A1 = 55, semi = (s) => A1 * 2 ** (s / 12);
const CHORDS = {
  void: [0, 7, 12, 19, 26, 31], bang: [0, 7, 14, 19, 26, 33], inflation: [0, 7, 14, 21, 26, 33], particles: [3, 7, 14, 19, 22, 27], firstlight: [-4, 8, 12, 19, 24, 27],
  stars: [-7, 5, 12, 16, 24, 28], galaxies: [0, 9, 16, 19, 23, 28], collision: [0, 6, 13, 16, 19, 25], here: [0, 7, 12, 16, 23, 31],
};
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
const LEVEL = 0.62;

export default class AudioEngine {
  constructor() { this.muted = true; this.ctx = null; this.spectrum = [0.1, 0.1, 0.1, 0.1, 0.1]; this.last = { p: 0, chord: null, bell: 0, bang: -99, spark: -99 }; }

  // The long buffers are computed while the page loads, in small steps, so the
  // Begin button answers at once. 48 kHz is a guess at the device's rate; if it
  // is wrong the hall is resampled by a plain read, which noise forgives.
  *prepare(rate = 48000) {
    const noise = new Float32Array(rate * 4), hall = [new Float32Array(rate * 3.4), new Float32Array(rate * 3.4)];
    for (let i = 0; i < noise.length; i++) { noise[i] = Math.random() * 2 - 1; if (i % 40000 === 0) yield; }
    for (const d of hall) { let low = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length; low += ((Math.random() * 2 - 1) - low) * lerp(0.75, 0.12, t); d[i] = low * (1 - t) ** 2.6 * Math.min(1, i / (rate * 0.018)); if (i % 24000 === 0) yield; } }
    this.raw = { noise, hall, rate };
  }

  // Builds the graph on the first gesture. Resolves false if sound is unavailable.
  async start() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    if (!this.ctx) { this.ctx = new Ctx({ latencyHint: 'interactive' }); this._build(); }
    this.muted = false;
    try { await this.ctx.resume(); } catch { return false; }
    const g = this.master.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setTargetAtTime(LEVEL, t, 0.9);
    return true;
  }
  stop() {
    this.muted = true; if (!this.ctx) return;
    const g = this.master.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.12);
    clearTimeout(this.sleep); this.sleep = setTimeout(() => { if (this.muted) this.ctx.suspend(); }, 900);
  }
  pause() { this.ctx?.suspend(); }
  resume() { if (!this.muted) this.ctx?.resume().catch(() => {}); }

  _gain(v, ...to) { const g = this.ctx.createGain(); g.gain.value = v; to.forEach((n) => g.connect(n)); return g; }
  _filter(type, f, q, ...to) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; to.forEach((n) => b.connect(n)); return b; }
  _osc(type, f, to, detune = 0) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.connect(to); return o; }

  _build() {
    const ctx = this.ctx, rate = ctx.sampleRate;
    if (!this.raw) for (const _ of this.prepare()) void _;
    const { raw } = this, noise = this.noise = ctx.createBuffer(1, raw.noise.length, raw.rate); noise.copyToChannel(raw.noise, 0);
    const hall = ctx.createBuffer(2, raw.hall[0].length, rate); hall.copyToChannel(raw.hall[0], 0); hall.copyToChannel(raw.hall[1], 1); this.raw = null;

    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.knee.value = 8; limit.ratio.value = 12; limit.attack.value = 0.003; limit.release.value = 0.3; limit.connect(ctx.destination);
    this.master = this._gain(0, limit);
    this.meter = ctx.createAnalyser(); this.meter.fftSize = 512; this.meter.smoothingTimeConstant = 0.82; this.master.connect(this.meter); this.bins = new Uint8Array(this.meter.frequencyBinCount);
    const room = ctx.createConvolver(); room.buffer = hall; room.connect(this._gain(1.5, this.master)); this.send = this._gain(0.35, room);
    this.out = this._gain(1, this.master, this.send);   // everything except events: silenced before the bang

    this.bedFilter = this._filter('lowpass', 220, 0.7, this._gain(0.5, this.out));
    const lfo = this._osc('sine', 0.07, this._gain(90, this.bedFilter.frequency)); lfo.start();
    this.voices = CHORDS.void.map((s, i) => {
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (pan) { pan.pan.value = (i % 2 ? 1 : -1) * i * 0.11; pan.connect(this.bedFilter); }
      const gain = this._gain(0, pan || this.bedFilter), a = this._osc(i % 2 ? 'triangle' : 'sine', semi(s), gain, -6), b = this._osc('sine', semi(s), gain, 7), t = this._osc('sine', 0.05 + i * 0.017, this._gain(0.04, gain.gain));
      a.start(); b.start(); t.start(); return { a, b, gain };
    });
    this.subGain = this._gain(0, this.out); this.sub = this._osc('sine', semi(-12), this.subGain); this.sub.start();
    this.airGain = this._gain(0, this.out); this.airFilter = this._filter('bandpass', 900, 0.6, this.airGain); this._loop(this.airFilter);
    this.strainGain = this._gain(0, this.out); this.strainFilter = this._filter('bandpass', 200, 5, this.strainGain); this._loop(this.strainFilter); this.strain = this._osc('sawtooth', 40, this._gain(0.12, this.strainFilter)); this.strain.start();
    this.shepardGain = this._gain(0, this.out); this.shepard = Array.from({ length: 9 }, () => { const gain = this._gain(0, this.shepardGain), o = this._osc('sine', 40, gain); o.start(); return { gain, o }; });
  }
  _loop(to) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(to); s.start(); return s; }

  // A plucked partial with a bell-like modulator.
  _bell(note, level, length, when = 0) {
    const ctx = this.ctx, t = ctx.currentTime + when, f = semi(note), g = this._gain(0, this.out), c = this._osc('sine', f, g), depth = this._gain(f * 1.3, c.frequency), m = this._osc('sine', f * 2.76, depth);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    depth.gain.setValueAtTime(f * 1.3, t); depth.gain.exponentialRampToValueAtTime(1, t + length * 0.6);
    c.start(t); m.start(t); c.stop(t + length); m.stop(t + length); c.onended = () => { g.disconnect(); depth.disconnect(); };
  }
  _drop(from, to, level, length, bus) {
    const t = this.ctx.currentTime, g = this._gain(0, bus, this.send), o = this._osc('sine', from, g);
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length * 0.6);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.014); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.start(t); o.stop(t + length + 0.05); o.onended = () => g.disconnect();
  }
  _roar(type, from, to, level, length) {
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), g = this._gain(0, this.master, this.send), f = this._filter(type, from, 0.9, g); s.buffer = this.noise; s.connect(f);
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length * 0.8);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.start(t, Math.random()); s.stop(t + length); s.onended = () => g.disconnect();
  }
  _bang(level) { this._drop(150, 30, 1.25 * level, 3.0, this.master); this._drop(62, 23, 0.9 * level, 2.6, this.master); this._roar('lowpass', 9000, 150, 0.75 * level, 3.6); this._roar('highpass', 2600, 5200, 0.28 * level, 0.35); }
  _ignite() { this._drop(90, 41, 0.5, 2.4, this.out); [12, 19, 24, 28, 31, 36].forEach((n, i) => this._bell(n + 5, 0.13 - i * 0.012, 5.5, i * 0.085)); }

  // Called every frame with the journey's progress and speed.
  render(p, velocity, dt) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') { this.spectrum = this.spectrum.map((v) => lerp(v, 0.09, 0.1)); this.last.p = p; return; }
    const t = this.ctx.currentTime, L = this.last, set = (param, v, k = 0.35) => param.setTargetAtTime(v, t, k), act = ACTS.find((a) => p < a.end) || ACTS[8];
    if (L.chord !== act.id) { L.chord = act.id; this.voices.forEach((v, i) => { const f = semi(CHORDS[act.id][i]); set(v.a.frequency, f, 1.0); set(v.b.frequency, f, 1.0); }); }

    // The held breath: everything falls away just before the beginning.
    const breath = p > BANG_AT - 0.0085 && p < BANG_AT ? 0 : 1;
    set(this.out.gain, breath, breath ? 0.25 : 0.05);
    const strain = smoothstep(0.05, BANG_AT - 0.009, p) * (p < BANG_AT ? 1 : 0);
    set(this.strainGain.gain, strain ** 2 * 0.55, 0.15); set(this.strainFilter.frequency, lerp(120, 1500, strain ** 2), 0.15); set(this.strain.frequency, lerp(36, 74, strain), 0.2);

    const full = track([[0, 0.30], [0.10, 0.5], [0.13, 1], [0.6, 0.9], [0.88, 0.9], [0.945, 0.6], [0.97, 0.22], [1, 0.2]], p);
    this.voices.forEach((v, i) => set(v.gain.gain, 0.15 * full * (p > 0.955 && (i === 1 || i === 5) ? 0.2 : 1), 0.5));
    set(this.bedFilter.frequency, track([[0, 170], [0.1, 260], [0.125, 2600], [0.27, 1300], [0.39, 620], [0.45, 900], [0.52, 420], [IGNITION, 700], [IGNITION + 0.015, 2700], [0.755, 2300], [0.82, 1300], [0.92, 1700], [0.97, 700]], p), 0.4);
    set(this.subGain.gain, track([[0, 0.12], [0.1, 0.4], [0.2, 0.42], [0.45, 0.24], [0.58, 0.36], [0.7, 0.16], [0.82, 0.38], [0.92, 0.14], [0.97, 0]], p), 0.4);
    set(this.airGain.gain, track([[0, 0.012], [0.12, 0.05], [0.3, 0.12], [0.42, 0.15], [0.52, 0.03], [0.7, 0.05], [0.94, 0.09], [0.965, 0.008], [1, 0.006]], p) * (1 + Math.min(1.4, Math.abs(velocity) * 9)), 0.3);
    set(this.airFilter.frequency, track([[0, 420], [0.3, 900], [0.42, 520], [0.6, 1800], [1, 2600]], p), 0.5);
    set(this.send.gain, track([[0, 0.55], [0.12, 0.35], [0.45, 0.3], [0.55, 0.5], [0.9, 0.5], [1, 0.7]], p), 0.6);

    // Shepard tone: each octave fades in at the bottom and out at the top.
    const rise = smoothstep(0.155, 0.185, p) * (1 - smoothstep(0.25, 0.285, p)); set(this.shepardGain.gain, rise * 0.17, 0.3);
    if (rise > 0.001) { L.rise = (L.rise || 0) + dt * (0.10 + Math.min(0.5, Math.abs(velocity) * 6)); this.shepard.forEach(({ o, gain }, i) => { const x = (i + (L.rise % 1)) / 9; const f = 27.5 * 2 ** (x * 9), jump = L[`s${i}`] > x; L[`s${i}`] = x; if (jump) o.frequency.setValueAtTime(f, t); else set(o.frequency, f, 0.03); set(gain.gain, Math.exp(-(((x - 0.42) / 0.17) ** 2)), 0.05); }); }

    // Events. Each has a rest, so scrubbing back and forth cannot stack them.
    if (L.p < BANG_AT && p >= BANG_AT && p - L.p < 0.06 && t - L.bang > 1.4) { this._bang(t - L.bang < 6 ? 0.55 : 1); L.bang = t; }
    if (L.p < IGNITION && p >= IGNITION && p - L.p < 0.06 && t - L.spark > 3) { this._ignite(); L.spark = t; }
    L.bell -= dt;
    if (L.bell <= 0) {
      const wake = p > IGNITION && p < 0.76 ? 0.75 : p > 0.30 && p < 0.38 ? 0.5 : p > 0.9 && p < 0.94 ? 0.9 : p > 0.975 ? 5.5 : 0;
      if (wake) this._bell(24 + PENTA[Math.floor(Math.random() * PENTA.length)] + (act.id === 'stars' ? 5 : 0), p > 0.975 ? 0.035 : 0.05, p > 0.975 ? 6 : 2.4);
      L.bell = wake ? wake * (0.6 + Math.random()) : 0.5;
    }
    L.p = p;
    this.meter.getByteFrequencyData(this.bins);
    this.spectrum = [[1, 2], [2, 4], [4, 8], [8, 18], [18, 50]].map(([a, b], k) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, this.bins[i]); return clamp((m / 255) ** 1.6 * (0.9 + k * 0.12), 0.09, 1); });
  }
}
