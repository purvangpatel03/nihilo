import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANG_AT } from '../src/core/Timeline.js';

globalThis.location ??= { search: '' };
const { default: Cosmos } = await import('../src/world/Cosmos.js');
const vec = () => ({ set() {}, fromArray() {} });
const rig = (reduced = false) => ({
  flash: 0, rest: 0, pointer: { x: 0, y: 0, pull: 0 },
  stage: { reduced, size: { portrait: 0, short: 0 }, print: { u: { uFlash: { value: 0 }, uStreak: { value: 0 }, uFocus: { value: vec() }, uShock: { value: vec() }, uLens: { value: vec() } } } },
});
const run = (c, path, dt = 1 / 60) => path.map((p) => { Cosmos.prototype._detonate.call(c, p, dt); return c.flash; });
// A general flash is a pair of opposing changes of 10% or more of full brightness.
const flashes = (v) => { let n = 0, low = v[0], high = v[0], up = true; for (const x of v) { if (up) { high = Math.max(high, x); if (x < high - 0.1) { n++; up = false; low = x; } } else { low = Math.min(low, x); if (x > low + 0.1) { up = true; high = x; } } } return n; };

test('the Big Bang is bright once', () => {
  const v = run(rig(), Array.from({ length: 400 }, (_, i) => BANG_AT - 0.01 + i * 0.00008));
  assert.ok(Math.max(...v) > 0.6); assert.equal(flashes(v), 1);
});

test('scrubbing to and fro across it cannot strobe', () => {
  const v = run(rig(), Array.from({ length: 1200 }, (_, i) => BANG_AT + 0.02 * Math.sin(i / 60 * Math.PI * 2 * 5)));
  for (let s = 0; s + 60 <= v.length; s += 10) assert.ok(flashes(v.slice(s, s + 60)) <= 3, `second starting at frame ${s}`);
});

test('with motion reduced it is only a glow', () => {
  const v = run(rig(true), Array.from({ length: 300 }, (_, i) => BANG_AT - 0.01 + i * 0.0001));
  assert.ok(Math.max(...v) <= 0.1001);
});
