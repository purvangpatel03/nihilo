import { ACTS, actAt, actIndex, clockFor, logAge, readout } from '../core/Timeline.js';
import { clamp } from '../lib/math.js';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const show = ({ value, power, unit }) => `${value}${power === undefined ? '' : `<sup>${String(power).replace('-', '\u2212')}</sup>`}${unit ? ` ${unit}` : ''}`;
const spoken = ({ value, power, unit }) => (power === undefined ? readout({ value, unit }) : `ten to the power ${power} ${unit === 's' ? 'seconds' : 'kelvin'}`);

// The chronometer, the ruler of time and its needle, and the four controls.
export default class Instrument {
  constructor({ scroll, onDrift, onMotion, onSound, onWake }) {
    this.scroll = scroll; this.hud = $('hud'); this.root = document.documentElement;
    this.age = $('clock-age'); this.temp = $('clock-temp'); this.epoch = $('clock-epoch');
    this.act = $('ruler-act'); this.needle = $('needle'); this.peek = $('peek'); this.scrub = $('scrub'); this.scale = $('ruler-scale'); this.cue = $('cue');
    this.bars = [...document.querySelectorAll('.bars i')]; this.level = this.bars.map(() => 0.1);
    this.said = document.createElement('p'); this.said.className = 'sr'; this.said.setAttribute('role', 'status'); this.hud.append(this.said);
    this.last = {}; this.idle = 0; this.onWake = onWake;

    this.scrub.addEventListener('input', () => { const p = this.scrub.value / 1000; onDrift(false); scroll.seek(p, Math.abs(p - scroll.progress) > 0.2); onWake(); });
    this.scrub.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 0.01, ArrowUp: 0.01, ArrowLeft: -0.01, ArrowDown: -0.01 }[e.key], act = { PageUp: 1, PageDown: -1 }[e.key];
      if (!step && !act) return;
      e.preventDefault(); onDrift(false);
      if (step) scroll.seek(scroll.target + step);
      else scroll.seek(ACTS[clamp(actIndex(scroll.target) + act, 0, ACTS.length - 1)].still, true);
      onWake();
    });
    const ruler = $('ruler');
    ruler.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY || e.buttons) this._peek(e); }, { passive: true });
    for (const t of ['pointerleave', 'pointercancel', 'pointerup']) ruler.addEventListener(t, (e) => { if (t !== 'pointerup' || e.pointerType === 'touch') this.peek.classList.remove('is-on'); });
    $('drift').addEventListener('click', () => onDrift());
    $('motion').addEventListener('click', () => onMotion());
    $('mute').addEventListener('click', () => onSound());
    for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'focusin']) addEventListener(t, () => { this.idle = 0; if (this.quiet) this._quiet(false); onWake(); }, { passive: true, capture: true });
  }

  // Ticks are powers of ten in the age of the universe, which is why they
  // crowd together where a scroll crosses many of them.
  measure() {
    const w = this.scale.clientWidth, h = this.scale.clientHeight; if (!w) return;
    this.width = w; let minor = '', major = '', last = -99;
    const N = 4000; let before = null;
    for (let i = 0; i <= N; i++) {
      const p = i / N, a = logAge(p); if (a === null) continue;
      const d = Math.floor(a + 1e-9);
      if (before !== null && d > before) { const x = p * w; if (x - last > 2.6) { if (d % 5 === 0) major += `M${x.toFixed(1)} ${h}V${h * 0.36}`; else minor += `M${x.toFixed(1)} ${h}V${h * 0.66}`; last = x; } }
      before = d;
    }
    const bounds = ACTS.slice(1).map((a) => `M${(a.start * w).toFixed(1)} ${h}V0`).join(''), base = `M0 ${h - 0.5}H${w}`;
    this.scale.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.scale.replaceChildren();
    const make = (name, attrs, parent = this.scale) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.append(e); return e; };
    const clip = make('clipPath', { id: 'elapsed' }); this.elapsed = make('rect', { x: 0, y: -4, width: 0, height: h + 8 }, clip);
    make('path', { d: base + minor + major + bounds, class: 'later' });
    make('path', { d: base + minor + major, 'clip-path': 'url(#elapsed)' });
    make('path', { d: bounds, class: 'bounds', 'clip-path': 'url(#elapsed)' });
    this.last.x = null;
  }

  _peek(e) {
    if (!this.width) return;
    const r = this.scale.getBoundingClientRect(), p = clamp((e.clientX - r.left) / r.width), c = clockFor(p);
    this.peek.innerHTML = `${actAt(p).name}, ${show(c.age)}`.replace(', ?', '');
    const w = this.peek.offsetWidth; this.peek.style.transform = `translateX(${clamp(p * r.width - w / 2, 0, r.width - w).toFixed(1)}px)`;
    this.peek.classList.add('is-on'); clearTimeout(this.peekOff); this.peekOff = setTimeout(() => this.peek.classList.remove('is-on'), 1800);
  }

  start() { this.hud.inert = false; this.hud.classList.add('is-on'); setTimeout(() => this.hud.classList.add('was-on'), 3200); }
  _quiet(on) { this.quiet = on; this.hud.classList.toggle('is-quiet', on); this.root.style.cursor = on ? 'none' : ''; }
  setPressed(id, on) { $(id).setAttribute('aria-pressed', on); }

  update(p, dt, { drifting, started, calm, spectrum, held }) {
    const L = this.last, a = actAt(p), c = clockFor(p), age = show(c.age), temp = show(c.temperature);
    if (L.act !== a.id) {
      L.act = a.id; this.root.style.setProperty('--tone', a.tone);
      this.act.innerHTML = `<b>${a.numeral}</b>${a.name}`; this.actWidth = this.act.offsetWidth;
      clearTimeout(this.sayLater); if (started) this.sayLater = setTimeout(() => { this.said.textContent = `Act ${a.numeral}, ${a.name}`; }, 900);
    }
    if (L.age !== age) { this.age.innerHTML = L.age = age; this.scrub.setAttribute('aria-valuetext', `${a.name}, ${c.age.value === '?' ? 'before time' : spoken(c.age)}`); }
    if (L.temp !== temp) this.temp.innerHTML = L.temp = temp;
    if (L.epoch !== c.epoch) this.epoch.textContent = L.epoch = c.epoch;
    if (this.width) {
      const x = Math.round(p * this.width * 4) / 4;
      if (L.x !== x) {
        L.x = x; this.needle.style.transform = `translateX(${x}px)`; this.elapsed.setAttribute('width', x);
        this.act.style.transform = `translateX(${clamp(x - this.actWidth / 2, 0, this.width - this.actWidth).toFixed(1)}px)`;
        this.scrub.value = Math.round(p * 1000);
      }
    }
    if (spectrum) this.bars.forEach((b, i) => { const v = Math.max(0.09, spectrum[i]); if (Math.abs(v - this.level[i]) > 0.015) { this.level[i] = v; b.style.setProperty('--v', v.toFixed(3)); } });
    // While the film plays itself, and on the last frame, the instrument leaves.
    this.idle += dt;
    const may = started && !held && !calm && (drifting || p > 0.9885) && this.idle > (drifting ? 3 : 4.5);
    if (may !== !!this.quiet) this._quiet(may);
    const cue = started && !calm && !drifting && p < 0.006 && !held;
    if (L.cue !== cue) this.cue.classList.toggle('is-on', L.cue = cue);
  }
}
