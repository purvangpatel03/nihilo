import { ACTS } from './Timeline.js';
import { clamp, damp } from '../lib/math.js';

// Native scrolling, read as a smoothed 0..1 journey. Two damping stages in
// series give the camera an eased start as well as an eased stop, so single
// wheel notches never show up as jerks.
export default class Scroll {
  constructor(canvas) {
    this.canvas = canvas; this.target = this.mid = this.progress = this.velocity = 0;
    this.reduced = false; this.driving = false;
    addEventListener('scroll', () => { if (!this.driving) this.read(); this.onScroll?.(); }, { passive: true });
  }
  // The large viewport height is used throughout, so a phone's collapsing
  // address bar does not nudge time backwards or forwards.
  get range() { return Math.max(1, document.documentElement.scrollHeight - this.canvas.clientHeight); }
  measure() { this._range = this.range; this._w = this.canvas.clientWidth; this._h = this.canvas.clientHeight; }
  // Turning a phone changes the track's length, and the browser reports a scroll
  // before the new length is measured. Reading then would lose the moment.
  get stale() { return this.canvas.clientWidth !== this._w || this.canvas.clientHeight !== this._h; }
  read() { if (!this.stale) this.target = clamp(scrollY / (this._range || this.range)); }

  // Put the document at p. Jumps longer than a couple of acts would blur
  // through billions of years, so they arrive directly instead of sweeping.
  seek(p, cut = false) {
    this.target = clamp(p);
    scrollTo({ top: this.target * (this._range || this.range), behavior: 'instant' });
    if (cut || this.reduced) { this.mid = this.progress = this.target; this.velocity = 0; }
  }
  // Drift playback moves the document itself, so the scrollbar stays honest.
  drive(p) {
    this.driving = true; this.target = clamp(p);
    scrollTo({ top: this.target * this._range, behavior: 'instant' });
  }
  release() { this.driving = false; this.read(); }

  // After a resize or rotation, stay at the same moment.
  hold() { const p = this.target; this.measure(); this.seek(p); }

  update(dt) {
    const before = this.progress;
    if (this.reduced) this.mid = this.progress = this.target;
    else {
      this.mid = damp(this.mid, this.target, 9, dt); this.progress = damp(this.progress, this.mid, 9, dt);
      if (Math.abs(this.target - this.progress) < 1e-6) this.progress = this.mid = this.target;
    }
    this.velocity = dt > 0 ? (this.progress - before) / dt : 0;
    return this.progress;
  }
}

// Give each section its true place on the track, so headings, anchors and
// assistive technology land on the right moment.
export function placeSections() {
  for (const a of ACTS) {
    const el = document.querySelector(`[data-act="${a.id}"]`);
    el?.style.setProperty('--from', a.start); el?.style.setProperty('--span', a.end - a.start);
  }
}
