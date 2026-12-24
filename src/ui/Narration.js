import { damp, clamp } from '../lib/math.js';

const WAKE = 0.075; // journey per second: faster than this and nobody could read

// The spoken line of the film. Text lives in the HTML; this only decides which
// beat is on screen and tells the picture where to stay dark enough for it.
export default class Narration {
  constructor(stage) {
    this.stage = stage;
    this.beats = [...document.querySelectorAll('.beat')].map((el) => ({ el, from: +el.dataset.from, to: +el.dataset.to, on: false }));
    for (const b of this.beats) this._split(b.el.querySelector('.beat__line'), b.el);
    this.here = { el: document.getElementById('here'), on: false };
    this.credits = { el: document.getElementById('credits'), on: false };
    this.slots = [{ rect: null, goal: 0, now: 0 }, { rect: null, goal: 0, now: 0 }];
  }

  // Words become separate elements for the eye only. The sentence stays whole
  // for screen readers.
  _split(line, beat) {
    const whole = document.createElement('span'), show = document.createElement('span');
    whole.className = 'sr'; const plain = line.cloneNode(true); plain.querySelectorAll('.only-static').forEach((n) => n.remove()); whole.textContent = plain.textContent.replace(/\s+/g, ' ').trim();
    show.setAttribute('aria-hidden', 'true');
    let i = 0;
    const walk = (from, into) => {
      for (const n of [...from.childNodes]) {
        if (n.nodeType === 3) {
          for (const part of n.textContent.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) { into.append(' '); continue; }
            // Punctuation that follows an emphasised word stays attached to it.
            const last = into.lastChild;
            if (/^[.,;:!?]+$/.test(part) && last?.nodeType === 1) { last.append(part); continue; }
            const w = document.createElement('span'); w.className = 'w'; w.style.setProperty('--i', i++); w.textContent = part; into.append(w);
          }
        } else if (n.classList?.contains('only-static')) continue;
        else if (n.nodeName === 'BR') into.append(' ', document.createElement('br')); // the space matters where narrow screens drop the break
        else { const w = document.createElement('span'), c = n.cloneNode(true); w.className = 'w'; w.style.setProperty('--i', i++); w.append(c); into.append(w); }
      }
    };
    walk(line, show); line.replaceChildren(whole, show); beat.style.setProperty('--n', i);
  }

  // Where each beat sits, in the picture's own coordinates.
  measure() {
    const c = this.stage.canvas.getBoundingClientRect(), pad = 10, range = document.createRange(), tall = innerWidth <= innerHeight;
    // `bleed` lets the shade run off the edge of the screen the text leans on.
    const ndc = (els, bleed = '') => {
      let l = 1e9, r = -1e9, t = 1e9, b = -1e9;
      for (const el of els) { range.selectNodeContents(el); const q = range.getBoundingClientRect(); if (q.width < 2) continue; l = Math.min(l, q.left); r = Math.max(r, q.right); t = Math.min(t, q.top); b = Math.max(b, q.bottom); }
      if (l > r) return null;
      // Sideways and upright. On a short screen the shade ends quickly upward, to
      // spare the point above the words, and slowly to the sides, to show no edge.
      const soft = tall ? [0.55, 0.55] : bleed ? [0.95, 0.95] : innerHeight < 500 ? [0.95, 0.26] : [0.75, 0.6];
      l -= pad; r += pad; t -= pad; b += pad;
      const far = 0.5; if (bleed.includes('l')) l = c.left - c.width * far; if (bleed.includes('r')) r = c.right + c.width * far; if (bleed.includes('b')) b = c.bottom + c.height * far;
      return Object.assign([((l + r) / 2 - c.left) / c.width * 2 - 1, 1 - ((t + b) / 2 - c.top) / c.height * 2, (r - l) / c.width, (b - t) / c.height], { soft });
    };
    for (const b of this.beats) b.rect = ndc([b.el.querySelector('.beat__line > [aria-hidden]'), b.el.querySelector('.beat__note')].filter(Boolean), b.el.dataset.place === 'left' ? (tall ? 'lrb' : 'l') : '');
    // One line is set on the hole's own shadow. It needs no shade, and must not dim the point.
    for (const b of this.beats) if (b.el.dataset.place === 'above') b.rect = null;
    this.door = [ndc([...document.querySelectorAll('.door__title span, .door__line')], tall ? 'lrb' : 'lb'), tall ? null : ndc([...document.querySelectorAll('.door__controls, .door__notes')], 'rb')];
  }

  // Claims a darkening slot; the older of two gives way.
  _claim(rect) {
    const [a, b] = this.slots, s = a.rect === rect ? a : b.rect === rect ? b : a.now <= b.now ? a : b;
    if (s.rect !== rect) { s.rect = rect; s.now = Math.min(s.now, 0.2); }
    s.goal = 1; return s;
  }

  update(p, velocity, dt, { door, quiet }) {
    const speed = Math.abs(velocity), { slots } = this;
    for (const s of slots) s.goal = 0;
    if (door) this.door.forEach((r, i) => { if (r) { slots[i].rect = r; slots[i].goal = 1; } });
    for (const b of this.beats) {
      const m = b.on ? 0.0016 : 0, inside = !door && p > b.from - m && p < b.to + m, on = inside && (b.on || speed < WAKE);
      if (on !== b.on) { b.on = on; b.el.classList.toggle('is-on', on); }
      if (on && b.rect) this._claim(b.rect);
    }
    this._set(this.here, !door && p > (this.here.on ? 0.9862 : 0.9885)); this._set(this.credits, !door && p > (this.credits.on ? 0.9925 : 0.9945));
    const u = this.stage.print.u;
    slots.forEach((s, i) => {
      s.now = quiet ? s.goal : damp(s.now, s.goal, s.goal > s.now ? 5 : 3, dt);
      if (s.rect) { u.uType.value[i].fromArray(s.rect); u.uTypeSoft.value[i].fromArray(s.rect.soft); }
      u.uTypeOn.value[i] = s.rect ? clamp(s.now) : 0;
    });
  }
  _set(o, on) { if (o.on !== on) { o.on = on; o.el.classList.toggle('is-on', on); } }
}
