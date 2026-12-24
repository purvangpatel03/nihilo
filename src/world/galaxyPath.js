import { flow, flowLog, lerp, smoothstep } from '../lib/math.js';

// One camera path shared by acts VII and VIII, in galaxy units (radius 1), so
// the hand-over from the raymarched galaxy to the simulated one is invisible.
export const FRAMES = [[0.750, 0], [0.768, 4.5], [0.797, 16.5], [0.822, 30], [0.846, 46], [0.866, 60], [0.884, 71]];
const DIST = [[0.622, 0.50], [0.655, 1.10], [0.70, 2.15], [0.742, 2.75], [0.775, 5.4], [0.80, 4.4], [0.826, 5.6], [0.852, 5.2], [0.875, 6.4], [0.905, 20]];
const TILT = [[0.622, 1.30], [0.67, 1.08], [0.715, 0.80], [0.75, 0.66], [0.79, 0.86], [0.83, 0.62], [0.87, 0.95], [0.905, 1.1]];
const TURN = [[0.622, -0.75], [0.70, 0.15], [0.76, 0.70], [0.82, 1.45], [0.905, 2.5]];

export function galaxyPose(p, { centre, parallax, size }) {
  const d = flowLog(DIST, p), tilt = flow(TILT, p) + parallax.y * 0.07, turn = flow(TURN, p) + parallax.x * 0.10;
  const s = Math.sin(tilt), pull = smoothstep(0.752, 0.785, p);
  const target = centre.map((v) => v * pull);
  const eye = [target[0] + d * s * Math.sin(turn), target[1] + d * Math.cos(tilt), target[2] + d * s * Math.cos(turn)];
  const wide = smoothstep(0.63, 0.70, p), land = [lerp(0.0, 0.24, wide), lerp(0.02, 0.10, wide)], tall = [0, 0.26];
  return { eye, target, opts: {
    vfov: 46, hfov: lerp(44, 46, pull), roll: 0.12 * Math.sin(p * 40),
    shift: [lerp(land[0], tall[0], size.portrait), lerp(land[1], tall[1], size.portrait)],
  } };
}

// Where the two cores are at recorded frame f: galaxy A, and the point the
// camera follows, which leans toward the heavier galaxy.
export function pairAt({ track, frames }, f) {
  const k = Math.min(frames - 2, Math.floor(f)), t = f - k;
  const at = (g, a) => lerp(track[(g * frames + k) * 4 + a], track[(g * frames + k + 1) * 4 + a], t) * 0.1;
  return { core: [0, 1, 2].map((a) => at(0, a)), centre: [0, 1, 2].map((a) => at(0, a) * 0.54 + at(1, a) * 0.46) };
}
