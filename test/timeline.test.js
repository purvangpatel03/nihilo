import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, BANG_AT, IGNITION, actAt, actIndex, logAge, logTemperature, formatAge, formatTemperature, clockFor, epochAt, readout } from '../src/core/Timeline.js';

test('the nine acts cover the journey without gaps', () => {
  assert.equal(ACTS.length, 9); assert.equal(ACTS[0].start, 0); assert.equal(ACTS[8].end, 1);
  ACTS.forEach((a, i) => {
    if (i) assert.equal(a.start, ACTS[i - 1].end);
    for (const k of ['still', 'enter']) assert.ok(a[k] >= a.start && a[k] < a.end, `${a.id}.${k}`);
    assert.match(a.tone, /^#[0-9a-f]{6}$/);
  });
  assert.equal(actAt(BANG_AT).id, 'bang'); assert.equal(actAt(IGNITION).id, 'stars'); assert.equal(actIndex(1), 8);
});

test('cosmic time never runs backwards, and temperature never rises', () => {
  let age = -Infinity, heat = Infinity;
  for (let i = 0; i <= 5000; i++) {
    const p = i / 5000, a = logAge(p);
    if (a === null) { assert.ok(p < 0.09); continue; }
    assert.ok(a >= age, `age at ${p}`); age = a;
    const t = logTemperature(a); if (t === null) continue;
    assert.ok(t <= heat + 1e-9, `temperature at ${p}`); heat = t;
  }
});

test('the clock agrees with the textbook at known moments', () => {
  const yr = (n) => Math.log10(n * 3.15576e7), K = (logT) => 10 ** logTemperature(logT);
  assert.ok(Math.abs(K(0) / 1.5e10 - 1) < 0.1, 'about 1.5e10 K at one second');
  assert.ok(Math.abs(K(yr(3.8e5)) - 3000) < 60, 'about 3000 K at recombination');
  assert.ok(Math.abs(K(yr(13.8e9)) - 2.725) < 0.1, '2.7 K today');
  assert.equal(logTemperature(-36), null, 'unknown before reheating');
  assert.deepEqual(clockFor(0).age, { value: '?', unit: '' });
  assert.equal(readout(clockFor(1).age), '13.8 billion years'); assert.equal(readout(clockFor(1).temperature), '2.7 K');
  assert.equal(clockFor(IGNITION).age.unit, 'million years');
  assert.equal(epochAt(1), 'now');
});

test('readouts choose sensible units', () => {
  assert.equal(readout(formatAge(-32)), '10^-32 s'); assert.equal(readout(formatAge(0)), '1 second');
  assert.equal(readout(formatAge(Math.log10(1200))), '20 minutes'); assert.equal(readout(formatTemperature(10)), '10^10 K'); assert.equal(readout(formatTemperature(null)), 'unknown');
});
