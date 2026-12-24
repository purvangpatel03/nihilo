import { clamp, lerp } from '../lib/math.js';

// The nine acts of EX NIHILO along the 0..1 scroll. Ranges are contiguous;
// every world fades across its own soft window around its act.
// `still` is the frame each act rests on when motion is reduced, `enter` is
// where the chapter map sets you down.
export const ACTS = [
  { id: 'void', tone: '#c3b2ff', numeral: 'I', name: 'The Quantum Dark', start: 0.0, end: 0.09, still: 0.062, enter: 0.012 },
  { id: 'bang', tone: '#ffb98a', numeral: 'II', name: 'Let There Be', start: 0.09, end: 0.17, still: 0.134, enter: 0.098 },
  { id: 'inflation', tone: '#a9bcff', numeral: 'III', name: 'Inflation', start: 0.17, end: 0.27, still: 0.218, enter: 0.19 },
  { id: 'particles', tone: '#ffb18a', numeral: 'IV', name: 'The Particle Era', start: 0.27, end: 0.39, still: 0.352, enter: 0.302 },
  { id: 'firstlight', tone: '#ffc98c', numeral: 'V', name: 'First Light', start: 0.39, end: 0.51, still: 0.462, enter: 0.42 },
  { id: 'stars', tone: '#cdb8ff', numeral: 'VI', name: 'First Stars', start: 0.51, end: 0.64, still: 0.592, enter: 0.536 },
  { id: 'galaxies', tone: '#ffe0b0', numeral: 'VII', name: 'Galaxies', start: 0.64, end: 0.755, still: 0.728, enter: 0.69 },
  { id: 'collision', tone: '#ffafbe', numeral: 'VIII', name: 'Collisions', start: 0.755, end: 0.88, still: 0.822, enter: 0.786 },
  { id: 'here', tone: '#a9d0ff', numeral: 'IX', name: 'You Are Here', start: 0.88, end: 1.0, still: 0.992, enter: 0.97 },
];

// The instant the universe begins to expand. Light, sound and shock share it.
export const BANG_AT = 0.114;
// The instant the first star lights.
export const IGNITION = 0.586;

export const actIndex = (p) => {
  const i = ACTS.findIndex((a) => p < a.end);
  return i < 0 ? ACTS.length - 1 : i;
};
export const actAt = (p) => ACTS[actIndex(p)];
export const localProgress = (p, act) => clamp((p - act.start) / (act.end - act.start), 0, 1);

// ---- Cosmic time -------------------------------------------------------------
// Age is interpolated in log10(seconds) between anchors, so it never jumps or
// runs backwards. The scroll is a compressed, uneven map of time, not a scale.
export const YEAR = 3.15576e7;
const yr = (n) => Math.log10(n * YEAR);
const AGE = [
  [0.09, -43], // the Planck time: earlier than this, no tested physics
  [0.17, -36],
  [0.27, -32], // a common estimate for the end of inflation
  [0.312, -6], // quarks become protons and neutrons, about 10^-6 to 10^-5 s
  [0.342, 0],
  [0.39, Math.log10(1200)], // about 20 minutes: nucleosynthesis is over
  [0.436, yr(3.8e5)], // recombination
  [0.478, yr(3.8e5) + 0.0001],
  [0.51, yr(2.5e7)], // the dark ages
  [0.575, yr(1.8e8)], // the first stars: roughly 100 to 200 million years
  [0.64, yr(6e8)],
  [0.755, yr(4e9)],
  [0.88, yr(6.2e9)],
  [0.925, yr(13.8e9)],
];
export function logAge(p) {
  if (p < AGE[0][0]) return null;
  for (let i = 0; i < AGE.length - 1; i++) {
    const [a, u] = AGE[i], [b, v] = AGE[i + 1];
    if (p <= b) return lerp(u, v, (p - a) / (b - a));
  }
  return AGE[AGE.length - 1][1];
}

// Temperature of the background radiation, as a power of ten in kelvin.
// Radiation era: T ~ 1.5e10 K / sqrt(t). After recombination: 2.725 K (1 + z)
// with matter-dominated growth, which lands on today's value within 1%.
export function logTemperature(logT) {
  if (logT === null || logT < -32.001) return null; // before reheating: unknown
  const recombination = yr(3.8e5), minutes = Math.log10(1200);
  if (logT <= minutes) return 10.18 - logT / 2 - 0.25 * clamp(-logT / 6);
  const cold = Math.log10(3000);
  if (logT < recombination) return lerp(10.18 - minutes / 2, cold, (logT - minutes) / (recombination - minutes));
  return cold - (2 / 3) * (logT - recombination);
}

const plain = (n) => Math.round(n).toLocaleString('en-US');
const round = (n, digits) => Number(n.toPrecision(digits));

// Readouts as { value, power, unit }: "10" + power + "s", or a plain value + unit.
export function formatAge(logT) {
  if (logT === null) return { value: '?', unit: '' };
  if (logT < -0.5) return { value: '10', power: Math.round(logT), unit: 's' };
  const s = 10 ** logT;
  if (s < 90) return { value: plain(s), unit: Math.round(s) === 1 ? 'second' : 'seconds' };
  if (s < 5400) return { value: plain(s / 60), unit: 'minutes' };
  if (s < 2 * 86400) return { value: plain(s / 3600), unit: 'hours' };
  if (s < 2 * YEAR) return { value: plain(s / 86400), unit: 'days' };
  const y = s / YEAR;
  if (y < 1e6) return { value: plain(round(y, 2)), unit: 'years' };
  if (y < 9.5e8) return { value: plain(round(y / 1e6, 2)), unit: 'million years' };
  return { value: (y / 1e9).toFixed(1), unit: 'billion years' };
}
export function formatTemperature(logK) {
  if (logK === null) return { value: 'unknown', unit: '' };
  if (logK >= 5) return { value: '10', power: Math.round(logK), unit: 'K' };
  const k = 10 ** logK;
  return { value: k > 100 ? plain(round(k, 2)) : k > 10 ? plain(k) : k.toFixed(1), unit: 'K' };
}

export const EPOCHS = [
  [0.09, 'before the first instant'],
  [0.17, 'the first instant'],
  [0.27, 'cosmic inflation'],
  [0.312, 'quark plasma'],
  [0.342, 'the first protons'],
  [0.39, 'the first nuclei'],
  [0.434, 'opaque plasma'],
  [0.478, 'recombination'],
  [0.548, 'the dark ages'],
  [0.64, 'cosmic dawn'],
  [0.755, 'the great assembly'],
  [0.88, 'the age of collisions'],
  [0.925, 'the long quiet'],
  [2, 'now'],
];
export const epochAt = (p) => EPOCHS.find(([end]) => p < end)[1];

export function clockFor(p) {
  const age = logAge(p);
  return { age: formatAge(age), temperature: formatTemperature(p >= 0.925 ? Math.log10(2.725) : logTemperature(age)), epoch: epochAt(p) };
}
export const readout = ({ value, power, unit }) => `${value}${power === undefined ? '' : `^${power}`}${unit ? ` ${unit}` : ''}`;
