import Stage from './Stage.js';
import Pointer from './Pointer.js';
import Scroll, { placeSections } from './Scroll.js';
import { ACTS, actAt } from './Timeline.js';
import { clamp, lerp, track } from '../lib/math.js';
import Cosmos from '../world/Cosmos.js';
import { pointShift } from '../world/point.js';
import AudioEngine from '../audio/AudioEngine.js';
import Narration from '../ui/Narration.js';
import Instrument from '../ui/Instrument.js';
import Sheets from '../ui/Sheets.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const DRIFT_SECONDS = 190;
// The film slows for its big moments when it plays itself.
const PACE = [[0, 0.8], [0.09, 0.8], [0.112, 0.55], [0.15, 0.7], [0.2, 1.1], [0.45, 1], [0.47, 0.9], [0.57, 1], [0.6, 0.75], [0.7, 1.1], [0.82, 1], [0.93, 1.1], [0.96, 0.7], [1, 0.4]];

// Runs the show: loading, the doorway, the clock, and the frame loop.
export default class Film {
  constructor({ onFail }) {
    this.onFail = onFail; this.root = document.documentElement; this.canvas = $('webgl'); this.hold = $('hold'); this.door = $('veil');
    const q = new URLSearchParams(location.search);
    this.link = q.has('p') ? { p: clamp(Number(q.get('p')) || 0), t: Number(q.get('t')) || 6 } : null;
    this.time = this.link ? this.link.t : 0; this.veil = 1; this.started = false; this.ready = false; this.drifting = false; this.raf = 0; this.settle = 0; this.dirty = true;

    this.stage = new Stage(this.canvas); this.pointer = new Pointer(); this.scroll = new Scroll(this.canvas); this.audio = new AudioEngine();
    this.cosmos = new Cosmos(this.stage, this.pointer); this.narration = new Narration(this.stage);
    this.instrument = new Instrument({ scroll: this.scroll, onDrift: (on) => this.setDrift(on ?? !this.drifting), onMotion: () => { this.setReduced(!this.reduced); store.set('nihilo-motion', this.reduced ? 'off' : 'on'); }, onSound: () => this.setSound(this.audio.muted), onWake: () => this.wake() });
    this.sheets = new Sheets({ progress: () => this.scroll.progress, onOpen: () => { this.setDrift(false); this.resting = performance.now(); }, onClose: () => { this.resting = 0; this.last = 0; this.wake(); }, onChapter: (a) => this.jump(a.enter) });

    placeSections(); this._listen();
    const media = matchMedia('(prefers-reduced-motion: reduce)'), saved = store.get('nihilo-motion');
    this.setReduced(this.link ? true : saved ? saved === 'off' : media.matches);
    media.addEventListener('change', () => { if (!store.get('nihilo-motion') && !this.link) this.setReduced(media.matches); });
    this._simulate(); this.loader = this._program(); this.wake();
  }

  // ---- Setting up --------------------------------------------------------------
  _simulate() {
    const size = { stars: Math.round(60000 * this.stage.tier), grid: this.stage.tier < 1 ? 64 : 128 };
    this.simulation = { result: null };
    const here = () => import('../sim/worker.js').then(({ simulate }) => { this.simulation.result = simulate(size); }).catch((e) => this._fail(e));
    try {
      const worker = new Worker(new URL('../sim/worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => { this.simulation.result = e.data; worker.terminate(); };
      worker.onerror = (e) => { e.preventDefault?.(); worker.terminate(); here(); };
      worker.postMessage(size);
    } catch { here(); }
    $('star-count').textContent = size.stars.toLocaleString('en-US');
    $('web-count').textContent = size.grid > 64 ? 'Two million' : 'A quarter of a million';
  }

  *_program() { yield* this.cosmos.load(this.simulation); if (!this.audio.ctx && !this.audio.raw) yield* this.audio.prepare(); }

  _listen() {
    $('begin').addEventListener('click', () => this.begin(true)); $('begin-silent').addEventListener('click', () => this.begin(false));
    $('again').addEventListener('click', () => { this.jump(0); $('journey').focus({ preventScroll: true }); });
    this.scroll.onScroll = () => { this.moved = true; this.wake(); }; this.pointer.onWake = () => this.wake();
    // Any deliberate move of the visitor's own takes the controls back.
    for (const t of ['wheel', 'touchmove']) addEventListener(t, () => this.setDrift(false), { passive: true });
    addEventListener('keydown', (e) => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', 'Escape'].includes(e.key) || (e.key === ' ' && !e.target.closest('button'))) this.setDrift(false); });
    const dirty = () => { this.dirty = true; this.wake(); };
    new ResizeObserver(dirty).observe(this.canvas); addEventListener('resize', dirty, { passive: true }); document.fonts?.ready.then(dirty);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(this.raf); this.raf = 0; this.audio.pause(); } else { this.last = 0; if (this.started) this.audio.resume(); this.wake(); } });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this._lost(); });
    this.canvas.addEventListener('webglcontextrestored', () => this._restored());
  }

  _fail(error) { if (this.failed) return; this.failed = true; cancelAnimationFrame(this.raf); this.audio.stop(); this.onFail(error); }

  // ---- Doorway -----------------------------------------------------------------
  _load() {
    const from = performance.now(), budget = this.veiled ? 9 : 24; let r;
    try { do r = this.loader.next(); while (!r.done && !['wait', 'open'].includes(r.value) && performance.now() - from < budget); } catch (error) { this._fail(error); return; }
    if (r.value === 'open' && !this.veiled) { this.veiled = true; requestAnimationFrame(() => this.root.classList.add('is-lit')); }
    this.door.style.setProperty('--load', (this.cosmos.progress * 100).toFixed(0));
    const words = this.cosmos.progress < 0.38 ? 'Bending light' : this.cosmos.progress < 0.6 ? 'Simulating gravity' : 'Lighting stars';
    if (this.words !== words) $('veil-status').textContent = this.words = words;
    if (this.stage.broken && !this.stage.renderer.getContext().isContextLost()) { this._fail(new Error(this.stage.broken)); return; }
    if (!r.done) return;
    this.loader = null; this.ready = true; this.settle = 30;
    if (this.restoring) { this.restoring = false; this.canvas.style.visibility = ''; this.stage.cut(); requestAnimationFrame(() => requestAnimationFrame(() => this._letGo())); return; }
    this.door.style.setProperty('--load', 100); this.door.classList.add('is-ready'); $('veil-status').textContent = 'Ready';
    $('begin').disabled = $('begin-silent').disabled = false;
    if (this.link) { this.begin(false, true); this.scroll.seek(this.link.p, true); this.stage.cut(); }
  }

  begin(sound, quietly = false) {
    if (this.started || !this.ready) return;
    this.started = true; this.root.classList.remove('is-locked'); this.scroll.measure(); this.scroll.seek(0, true);
    this.door.classList.add('is-gone'); for (const el of this.door.querySelectorAll('.door__controls,.door__notes')) el.inert = true;
    if (!quietly) $('journey').focus({ preventScroll: true });
    this.instrument.start();
    // Opening the audio device blocks the page for a moment. Where the gesture
    // stays valid for later frames, let the doorway start to fade first.
    if (sound && navigator.userAgentData) requestAnimationFrame(() => requestAnimationFrame(() => this.setSound(true))); else this.setSound(sound);
    if (this.reduced) this._dissolve(() => { this.veil = 0; }); else this.entering = 0;
    this.dirty = true; this.wake();
  }

  // ---- Switches ----------------------------------------------------------------
  async setSound(on) {
    on = !!on;
    this.instrument.setPressed('mute', on);
    if (!on) { this.audio.stop(); return; }
    const ok = await this.audio.start(); if (!ok) { this.audio.stop(); this.instrument.setPressed('mute', false); }
  }
  setDrift(on) {
    if (on === this.drifting || (on && !this.started)) return;
    if (on && this.reduced) { this.setReduced(false); store.set('nihilo-motion', 'on'); }
    if (on && this.scroll.target > 0.985) this.jump(0);
    this.drifting = on; this.driftAt = this.scroll.target; this.instrument.setPressed('drift', on);
    if (!on) this.scroll.release(); this.wake();
  }
  setReduced(on) {
    this.reduced = this.stage.reduced = this.scroll.reduced = on; if (on && this.drifting) this.setDrift(false);
    this.root.classList.toggle('calm', on); this.root.classList.toggle('moving', !on); this.instrument.setPressed('motion', !on);
    this.plate = null; this.last = 0; this.stage.cut(); this.wake();
  }

  // Cut to another moment through a dissolve.
  jump(p) { this.setDrift(false); this._dissolve(() => { this.scroll.seek(p, true); this.cosmos.hush(); this.stage.cut(); }); }
  _dissolve(change) {
    if (this.ready && this.shown) {
      this._draw(this.shown.p, 0, true);
      const h = this.hold, { width, height } = this.stage.size, k = Math.min(1, 1600 / Math.max(width, height));
      h.width = width * k; h.height = height * k; h.getContext('2d').drawImage(this.canvas, 0, 0, h.width, h.height);
      h.classList.remove('is-fading'); h.classList.add('is-held'); this.fade = 3;
    }
    change(); this.wake();
  }
  _letGo() { this.hold.classList.add('is-fading'); this.hold.classList.remove('is-held'); }

  // ---- Losing and regaining the graphics card -------------------------------------
  _lost() {
    cancelAnimationFrame(this.raf); this.raf = 0; this.ready = false; this.lost = true; this.setDrift(false);
    const i = ACTS.indexOf(actAt(this.scroll.progress)) + 1; this.hold.width = this.hold.height = 1;
    this.hold.style.backgroundImage = `url(./plates/${i}.webp)`; this.hold.classList.remove('is-fading'); this.hold.classList.add('is-held'); this.canvas.style.visibility = 'hidden';
    this.giveUp = setTimeout(() => this._fail('The graphics context did not come back.'), 9000);
  }
  _restored() {
    clearTimeout(this.giveUp); this.lost = false; this.restoring = this.started; this.last = 0;
    // Baked textures lived on the lost card, so the worlds are built again.
    this.stage.forget(); this.stage.resize(); this.cosmos = new Cosmos(this.stage, this.pointer); this.loader = this._program();
    if (!this.started) { this.canvas.style.visibility = ''; this._letGo(); }
    this.wake();
  }

  // ---- The loop ----------------------------------------------------------------
  wake() {
    if (!this.raf && !document.hidden && !this.failed && !this.lost) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  _measure() {
    this.dirty = false; const was = this.scroll.target, resized = this.stage.resize(), { width, height } = this.stage.size;
    this.scroll.measure(); if (this.started && resized && !this.drifting) this.scroll.seek(was);
    this.root.style.setProperty('--dot-y', `${((1 - pointShift(this.stage.size)[1]) / 2) * height}px`);
    const css = getComputedStyle(this.root), px = (name) => { const d = document.createElement('i'); d.style.cssText = `position:absolute;visibility:hidden;height:${css.getPropertyValue(name)}`; document.body.append(d); const v = d.offsetHeight; d.remove(); return v; };
    this.zones = { top: (px('--head') + 26) / height, bottom: (px('--dock') + 30 + Math.max(0, height - innerHeight)) / height };
    // The free stretch of the top edge, between the name and the longest reading the clock can show.
    const name = document.querySelector('.mark').getBoundingClientRect(), clock = document.querySelector('.clock').getBoundingClientRect();
    this.zones.gap = [(name.right + 12) / width * 2 - 1, (clock.right - Math.max(clock.width, 330) - 12) / width * 2 - 1];
    this.narration.measure(); this.instrument.measure(); this.settle = 24; if (resized) this.stage.cut();
  }

  frame(now) {
    this.raf = 0; if (this.failed || this.lost || document.hidden) return;
    const gap = this.last ? now - this.last : 16.7, dt = Math.min(0.05, gap / 1000); this.last = now;
    if (this.dirty) this._measure();
    if (this.loader) { this._load(); if (this.failed) return; if (!this.veiled || this.restoring) { this.wake(); return; } }
    if (this.resting && now - this.resting > 450) return; // a dialog covers the picture

    if (this.entering !== undefined && this.entering < 1) { this.entering = Math.min(1, this.entering + dt / 3.4); const e = this.entering; this.veil = 1 - (e < 0.5 ? 4 * e ** 3 : 1 - (2 - 2 * e) ** 3 / 2); }
    if (this.drifting) { this.driftAt += (dt / DRIFT_SECONDS) * track(PACE, this.driftAt); this.scroll.drive(this.driftAt); if (this.driftAt >= 1) this.setDrift(false); }
    if (!this.reduced) this.time += dt;
    const p = this.scroll.update(dt), v = this.scroll.velocity;
    this.pointer.update(dt, this.reduced);

    this.narration.update(p, v, dt, { door: !this.started, quiet: this.reduced });
    this.audio.render(p, v, dt);
    this.instrument.update(p, dt, { drifting: this.drifting, started: this.started, calm: this.reduced, spectrum: this.audio.spectrum, held: !!this.resting });
    // At the doorway only the line along the top edge needs shade.
    this.shade = this.started ? lerp(this.shade ?? 1, this.instrument.quiet ? 0 : 1, this.reduced ? 1 : 0.06) : 1;
    this.stage.setHud(this.started ? { ...this.zones, on: this.shade } : { top: this.zones.top * 0.8, bottom: 1e-3, on: 1 });

    if (this.reduced) this._still(p); else { this._draw(p, dt); this._pace(gap); }
    if (this.fade && --this.fade === 0) this._letGo();
    if (!this.reduced || this.loader || this.settle > 0 || this.fade) this.wake();
  }

  _draw(p, dt, repeat = false) {
    const acts = this.cosmos.update(p, this.time, dt, this.started ? this.veil : 1);
    this.stage.render(acts, { time: this.time, motion: clamp(Math.abs(this.scroll.velocity) * 10), still: this.reduced && !repeat });
    this.shown = { p };
  }

  // Motion off: nine finished plates, each averaged over many frames, joined by
  // dissolves. A deep link (?p=0.5&t=6) holds that exact moment instead.
  _still(p) {
    const plate = !this.started ? -1 : this.link ? p : actAt(p).still, time = this.link ? this.link.t : 6;
    if (plate !== this.plate) {
      const first = this.plate === null || this.plate === undefined; this.plate = plate; this.settle = 24;
      const change = () => { this.time = time; this.cosmos.hush(); this.stage.cut(); };
      if (first || this.link) change(); else this._dissolve(change);
    }
    if (this.settle > 0) { this.settle--; this._draw(Math.max(0, plate), 5); }
  }

  // Safety net for slow graphics: if frames stay long, trim the resolution of
  // the volumes first and of the whole picture only after that.
  _pace(gap) {
    if (this.loader || gap > 250) return;
    this.mean = lerp(this.mean || 16.7, gap, 0.04); this.count = (this.count || 0) + 1;
    if (this.count < 90 || this.mean < 21.5) return;
    this.count = 0; this.mean = 16.7; const s = this.stage;
    if (s.gasBudget > 0.5) s.gasBudget *= 0.72; else if (s.resScale > 0.55) s.resScale *= 0.85; else return;
    s.resize(true);
  }
}
