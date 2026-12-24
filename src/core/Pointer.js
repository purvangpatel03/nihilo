import { clamp, damp } from '../lib/math.js';

// The visitor's gravity. A mouse carries a faint pull that grows while it moves
// and deepens while it is pressed; a finger pulls wherever it touches, also
// while it is scrolling. Everything decays back to nothing by itself.
export default class Pointer {
  constructor() {
    this.x = 0; this.y = 0; this.tx = 0; this.ty = 0;
    this.pull = 0; this.energy = 0; this.down = false; this.used = false;
    this.parallax = { x: 0, y: 0 };
    const move = (x, y, touch) => {
      const nx = (x / innerWidth) * 2 - 1, ny = 1 - (y / innerHeight) * 2;
      this.energy = Math.min(1, this.energy + Math.hypot(nx - this.tx, ny - this.ty) * (touch ? 1.2 : 2.2) + 0.02);
      this.tx = nx; this.ty = ny; this.used = true;
    };
    const on = (type, fn, target = window) => target.addEventListener(type, fn, { passive: true });
    on('pointermove', (e) => { if (e.pointerType !== 'touch') move(e.clientX, e.clientY); });
    on('pointerdown', (e) => { if (e.target.closest?.('button,a,input,dialog,.dock')) return; this.down = true; move(e.clientX, e.clientY, e.pointerType === 'touch'); if (e.pointerType === 'touch') { this.x = this.tx; this.y = this.ty; } this.onWake?.(); });
    on('touchmove', (e) => { const t = e.touches[0]; if (t) move(t.clientX, t.clientY, true); });
    for (const type of ['pointerup', 'touchend', 'touchcancel', 'blur']) on(type, () => { this.down = false; });
    on('pointerleave', () => { this.energy *= 0.5; }, document.documentElement);
  }

  update(dt, reduced) {
    if (reduced) { this.pull = 0; this.parallax.x = this.parallax.y = 0; return; }
    this.x = damp(this.x, this.tx, 9, dt); this.y = damp(this.y, this.ty, 9, dt);
    this.energy = damp(this.energy, 0, 0.9, dt);
    this.pull = damp(this.pull, clamp(this.energy * 0.55 + (this.down ? 0.75 : 0)), this.down ? 3 : 4, dt);
    this.parallax.x = damp(this.parallax.x, this.tx, 2.4, dt); this.parallax.y = damp(this.parallax.y, this.ty, 2.4, dt);
  }
}
