import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../src/sim/worker.js';
import { toHalfArray } from '../src/lib/half.js';

const finite = (half) => { for (const v of half) if ((v & 0x7c00) === 0x7c00) return false; return true; };
const half = (h) => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * 2 ** -14 * (f / 1024); };

test('half floats survive the round trip', () => {
  const values = [0, 1, -1, 0.1, 3.14159, 1024, -0.00012, 60000];
  toHalfArray(new Float32Array(values)).forEach((h, i) => assert.ok(Math.abs(half(h) - values[i]) <= Math.abs(values[i]) * 0.001 + 1e-7, String(values[i])));
});

test('the simulations are finite, repeatable, and the galaxies really merge', () => {
  const size = { stars: 3000, grid: 32 }, a = simulate(size), b = simulate(size);
  assert.ok(finite(a.web.psiHalf) && finite(a.web.densityHalf) && finite(a.merger.half));
  assert.deepEqual(a.merger.half.slice(0, 4000), b.merger.half.slice(0, 4000)); assert.deepEqual(a.web.densityHalf.slice(0, 4000), b.web.densityHalf.slice(0, 4000));
  // Matter is conserved: the mean density on the grid stays at one.
  let sum = 0; for (let i = 1; i < a.web.densityHalf.length; i += 2) sum += half(a.web.densityHalf[i]);
  assert.ok(Math.abs(sum / 32 ** 3 - 1) < 0.02);
  assert.ok(a.web.peaks.length > 5);
  // The track holds each core's path; the fourth number is the distance between them.
  const { track, frames } = a.merger, gap = (f) => track[f * 4 + 3];
  assert.ok(gap(0) > 25, `start ${gap(0)}`); assert.ok(gap(frames - 1) < 5, `end ${gap(frames - 1)}`);
});
