import * as THREE from 'three';
import { ACTS, BANG_AT } from '../core/Timeline.js';
import { clamp, smoothstep, lerp } from '../lib/math.js';
import { bakeNoise, bakeSky, bakeGalaxyMaps, bakePortraits } from './bakes.js';
import { pointShift } from './point.js';
import Singularity from './scenes/Singularity.js';
import BigBang from './scenes/BigBang.js';
import Inflation from './scenes/Inflation.js';
import ParticleEra from './scenes/ParticleEra.js';
import FirstLight from './scenes/FirstLight.js';
import Stars from './scenes/Stars.js';
import Galaxy from './scenes/Galaxy.js';
import Collision from './scenes/Collision.js';
import Resolution from './scenes/Resolution.js';

const act = (id) => ACTS.find((a) => a.id === id);

// The cast. `window` is [fade-in start, fully in, fully out start, gone];
// neighbours overlap, so every cut is a dissolve between two moving cameras.
// `look` is the act's colour grade.
const CAST = [
  { act: act('void'), World: Singularity, window: [-1, -0.5, 0.1135, 0.1145], look: { exposure: 1.0, bloom: 0.05, saturation: 1.05, vignette: 1, shadow: [0.92, 0.94, 1.08], light: [1, 0.99, 1.02], chroma: 0.0016 } },
  { act: act('bang'), World: BigBang, window: [0.1125, 0.1135, 0.156, 0.176], look: { exposure: 1.0, bloom: 0.07, saturation: 1.08, vignette: 0.6, shadow: [1.04, 0.96, 1.02], light: [1.02, 1, 0.98], chroma: 0.002 } },
  { act: act('inflation'), World: Inflation, window: [0.147, 0.166, 0.262, 0.288], look: { exposure: 1.0, bloom: 0.06, saturation: 1.05, vignette: 0.8, shadow: [0.90, 0.95, 1.12], light: [1, 0.99, 1.02], chroma: 0.0022 } },
  { act: act('particles'), World: ParticleEra, window: [0.256, 0.288, 0.386, 0.412], look: { exposure: 1.0, bloom: 0.06, saturation: 1.05, vignette: 1, shadow: [1.04, 0.97, 0.98], light: [1.02, 1, 0.97], chroma: 0.0015 } },
  { act: act('firstlight'), World: FirstLight, window: [0.380, 0.408, 0.505, 0.532], look: { exposure: 1.0, bloom: 0.05, saturation: 1.0, vignette: 0.8, shadow: [1.02, 0.98, 1.0], light: [1.02, 1, 0.97], chroma: 0.001 } },
  { act: act('stars'), World: Stars, window: [0.502, 0.530, 0.628, 0.652], look: { exposure: 1.0, bloom: 0.055, saturation: 1.04, vignette: 1, shadow: [0.92, 0.97, 1.10], light: [1.01, 1, 0.99], chroma: 0.0012 } },
  { act: act('galaxies'), World: Galaxy, window: [0.626, 0.652, 0.756, 0.772], look: { exposure: 1.0, bloom: 0.05, saturation: 1.05, vignette: 0.9, shadow: [0.94, 0.97, 1.08], light: [1.01, 1, 0.98], chroma: 0.0008 } },
  { act: act('collision'), World: Collision, window: [0.750, 0.768, 0.880, 0.902], look: { exposure: 1.0, bloom: 0.055, saturation: 1.08, vignette: 0.9, shadow: [0.94, 0.96, 1.08], light: [1.01, 1, 0.98], chroma: 0.0008 } },
  { act: act('here'), World: Resolution, window: [0.876, 0.902, 2, 3], look: { exposure: 1.0, bloom: 0.045, saturation: 1.0, vignette: 0.9, shadow: [0.97, 0.98, 1.05], light: [1, 1, 1], chroma: 0.0006 } },
];

const weightAt = ([a, b, c, d], p) => smoothstep(a, b, p) * (1 - smoothstep(c, d, p));

export default class Cosmos {
  constructor(stage, pointer) {
    this.stage = stage; this.pointer = pointer;
    this.baked = { noise: { value: null }, sky: { value: null }, map: { value: null }, portraits: { value: null } };
    this.sim = { web: null, merger: null };
    this.touch = { value: new THREE.Vector4(0, 0, 0, 1) };
    this.cast = CAST.map((c) => ({ ...c, world: new c.World(this), ready: false }));
    this.flash = 0; this.rest = 0;
    this.only = new URLSearchParams(location.search).get('only');
  }

  // Every heavy task of the whole journey, in order of first appearance.
  // Each yield is a chance to show a frame of the doorway.
  *load(simulation) {
    const { stage, baked } = this, [first, ...rest] = this.cast;
    this.progress = 0.04;
    yield* bakeNoise(stage, baked); this.progress = 0.12;
    yield* first.world.build(); yield* this._warm(first); first.ready = true; this.progress = 0.2;
    yield 'open';
    yield* bakeGalaxyMaps(stage, baked); this.progress = 0.26;
    yield* bakePortraits(stage, baked); this.progress = 0.32;
    yield* bakeSky(stage, baked); this.progress = 0.38;
    while (!simulation.result) yield 'wait';
    Object.assign(this.sim, simulation.result); this.progress = 0.6;
    for (const c of rest) { yield* c.world.build(); yield* this._warm(c); c.ready = true; this.progress += 0.05; yield; }
  }

  // Draw the act into the real targets at several moments, so every pipeline,
  // texture and buffer it needs is on the GPU before anyone scrolls to it.
  *_warm(c) {
    const { stage } = this, look = { ...stage.look };
    for (const t of [0.1, 0.5, 0.9]) {
      const p = lerp(c.act.start, c.act.end, t);
      this._pose(c, p, 1, 1, 1 / 60);
      const keep = [stage.past, stage.next];
      for (const a of [c.world]) a.prepass?.(stage);
      if (c.world.volume) stage.blit(c.world.volume, stage.gas);
      stage.renderer.setRenderTarget(stage.main);
      if (c.world.scene) stage.renderer.render(c.world.scene, c.world.camera);
      [stage.past, stage.next] = keep;
      yield;
    }
    Object.assign(stage.look, look);
    stage.cut();
  }

  _pose(c, p, w, time, dt) {
    const { act: a } = c, q = this.pointer.parallax;
    c.world.update({ p, l: (p - a.start) / (a.end - a.start), w, time, dt, parallax: q, reduced: this.stage.reduced, veil: this.veil || 0 });
  }

  // p: journey progress, veil: 1 while the doorway is up, 0 once inside.
  update(p, time, dt, veil = 0) {
    const { stage, pointer } = this, active = [];
    this.veil = veil;
    this.touch.value.set(pointer.x, pointer.y, pointer.pull, stage.size.aspect);
    let sum = 0; const L = stage.look, mix = { exposure: 0, bloom: 0, saturation: 0, vignette: 0, chroma: 0, shadow: [0, 0, 0], light: [0, 0, 0] };
    for (const c of this.cast) {
      if (!c.ready || (this.only && this.only !== c.act.id)) continue;
      const w = this.only ? 1 : weightAt(c.window, p);
      if (w <= 0.0005) continue;
      this._pose(c, p, w, time, dt);
      active.push(c.world); sum += w;
      const look = c.look;
      for (const k of ['exposure', 'bloom', 'saturation', 'vignette', 'chroma']) mix[k] += look[k] * w;
      for (let i = 0; i < 3; i++) { mix.shadow[i] += look.shadow[i] * w; mix.light[i] += look.light[i] * w; }
    }
    if (sum) {
      for (const k of ['exposure', 'bloom', 'saturation', 'vignette', 'chroma']) L[k] = mix[k] / sum;
      for (let i = 0; i < 3; i++) { L.shadow[i] = mix.shadow[i] / sum; L.light[i] = mix.light[i] / sum; }
    }
    this._detonate(p, dt);
    return active;
  }

  // The flash is governed in time as well as by the scroll: it rises over at
  // least 150 ms, falls over at least a second, and cannot return at strength
  // for two seconds, however fast someone scrubs across the moment.
  // A jump across the moment is not the moment: no flash for a cut.
  hush() { this.flash = 0; this.peaked = false; this.rest = 0; }

  _detonate(p, dt) {
    const { stage } = this, u = stage.print.u, x = (p - BANG_AT) / 0.0075;
    const want = x < -0.6 ? 0 : x < 0 ? smoothstep(-0.6, 0, x) : Math.exp(-x * 1.15);
    const cap = stage.reduced ? 0.10 : this.rest > 0 ? 0.22 : 1;
    const goal = want * cap;
    this.flash = goal > this.flash ? Math.min(goal, this.flash + dt * 6.5) : Math.max(goal, this.flash - dt * 1.0);
    if (stage.reduced) this.flash = goal;
    if (this.flash > 0.45) this.peaked = true;
    if (this.peaked && this.flash < 0.4) { this.peaked = false; this.rest = 2; }
    this.rest = Math.max(0, this.rest - dt);
    u.uFlash.value = this.flash;
    u.uFocus.value.fromArray(pointShift(stage.size));
    u.uStreak.value = this.flash * clamp(1.2 - Math.abs(x) * 0.35);
    const ring = clamp((p - BANG_AT) / 0.036), live = ring > 0 && ring < 1 ? 1 : 0;
    u.uShock.value.set(0.05 + Math.pow(ring, 0.8) * 2.6, 0.05 + ring * 0.22, stage.reduced ? 0 : live * 0.13 * (1 - ring), 0);
    u.uLens.value.set(this.pointer.x, this.pointer.y, this.pointer.pull * 0.011, 0.012);
  }
}
