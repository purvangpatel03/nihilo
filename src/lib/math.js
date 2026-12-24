// Tiny math helpers used throughout the experience.

export const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));

export const lerp = (a, b, t) => a + (b - a) * t;

// Frame-rate independent damping toward a target (exponential smoothing).
export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

export const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Map x from [inMin,inMax] to [outMin,outMax] (unclamped).
export const remap = (x, inMin, inMax, outMin, outMax) =>
  outMin + ((x - inMin) * (outMax - outMin)) / (inMax - inMin);

// Clamped remap.
export const remapClamp = (x, inMin, inMax, outMin, outMax) =>
  clamp(remap(x, inMin, inMax, outMin, outMax), Math.min(outMin, outMax), Math.max(outMin, outMax));

// A raised-cosine "window" that ramps 0→1→0 across [start,end] with soft edges.
export const window01 = (x, start, end, fade = 0.06) => {
  if (x <= start || x >= end) return 0;
  const up = smoothstep(start, start + fade, x);
  const down = 1 - smoothstep(end - fade, end, x);
  return Math.min(up, down);
};

// Deterministic pseudo-random for reproducible particle layouts.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const fract = (x) => x - Math.floor(x);

// Smoothly interpolated keyframes: [[p, value], ...] with values as numbers or arrays.
export function track(keys, p) {
  if (p <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (p >= last[0]) return last[1];
  let i = 0;
  while (p > keys[i + 1][0]) i++;
  const [pa, a] = keys[i], [pb, b] = keys[i + 1], t = smoothstep(pa, pb, p);
  return Array.isArray(a) ? a.map((v, k) => lerp(v, b[k], t)) : lerp(a, b, t);
}

// Same, but geometric: right for distances, which should shrink by ratios.
export const trackLog = (keys, p) => Math.exp(track(keys.map(([k, v]) => [k, Math.log(v)]), p));

// Monotone cubic (Fritsch-Carlson) through keyframes, so a camera never stops
// dead at a key the way smoothstep segments do.
export function flow(keys, p) {
  const n = keys.length;
  if (p <= keys[0][0]) return keys[0][1];
  if (p >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (p > keys[i + 1][0]) i++;
  const slope = (j) => (keys[j + 1][1] - keys[j][1]) / (keys[j + 1][0] - keys[j][0]);
  const tangent = (j) => {
    if (j === 0 || j === n - 1) return 0;
    const a = slope(j - 1), b = slope(j);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = keys[i + 1][0] - keys[i][0], t = (p - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * tangent(i)
    + (3 * t2 - 2 * t3) * keys[i + 1][1] + (t3 - t2) * h * tangent(i + 1);
}
export const flowLog = (keys, p) => Math.exp(flow(keys.map(([k, v]) => [k, Math.log(v)]), p));
