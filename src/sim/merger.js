import { mulberry32, clamp } from '../lib/math.js';

// Two disc galaxies on a collision course: a restricted N-body run, the method
// Toomre & Toomre used in 1972 to explain tidal tails. Two extended dark halos
// attract each other and lose orbital energy to dynamical friction; thousands
// of massless stars on circular orbits feel both. Every star's position is
// recorded at regular moments, so the scroll can replay the encounter in either
// direction. Units: galaxy A has a visible radius of 10.
export const PITCH = 0.335; // tangent of the spiral pitch angle, shared with the galaxy map
export const RADIUS = [10, 7.4];
// Wide halo cores keep the discs from winding their arms into tight grooves.
const HALO = [{ v2: 1.12, core: 4.2, cut: 26 }, { v2: 0.70, core: 3.3, cut: 19 }];

// Flat rotation curve inside `cut`, Keplerian outside. Returns a / r.
const field = (h, r2) => h.v2 / ((r2 + h.core * h.core) * (1 + Math.sqrt(r2) / h.cut));

// Two small numbers share the fourth channel of a half float: the whole part is
// the smoothing length in steps of 1/16, the fraction is the starburst.
export const pack = (heat, spacing) => Math.round(clamp(spacing, 0.12, 1.9) * 16) + clamp(heat) * 0.9;

export const KIND = { old: 0, young: 1, dust: 2, bulge: 3 };

export function buildMerger({ stars = 40000, frames = 72, step = 1.62, substeps = 9, seed = 77 } = {}) {
  const rand = mulberry32(seed), N = stars;
  const cores = [
    { p: [0, 0, 0], v: [0, 0, 0] },
    { p: [30, 5.5, 12], v: [-0.70, -0.15, -0.90] },
  ];
  // Put the pair at rest around its common centre of mass.
  const mass = HALO.map((h) => h.v2 * h.cut), M = mass[0] + mass[1];
  const vc = [0, 1, 2].map((k) => (cores[0].v[k] * mass[0] + cores[1].v[k] * mass[1]) / M);
  cores.forEach((c) => c.v.forEach((_, k) => { c.v[k] -= vc[k]; }));

  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), kind = new Uint8Array(N), home = new Uint8Array(N), radius = new Float32Array(N);
  // Disc A lies in the y = 0 plane, exactly like the galaxy of the act before.
  const tilt = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], basis([0.52, 0.80, -0.30])];
  const share = 0.62;
  for (let i = 0; i < N; i++) {
    const g = i < N * share ? 0 : 1, R = RADIUS[g], h = HALO[g], [ex, ey, ez] = tilt[g];
    const roll = rand();
    const k = roll < 0.13 ? KIND.bulge : roll < 0.50 ? KIND.old : roll < 0.84 ? KIND.young : KIND.dust;
    let r, th, y = 0, u, w;
    if (k === KIND.bulge) {
      r = 0.05 + 0.10 * -Math.log(1 - rand() * 0.98) * 0.55;
      const n = basis([rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1]);
      u = n[0]; w = n[2]; th = rand() * Math.PI * 2;
    } else {
      // Rejection sampling of the same logarithmic arms the galaxy map draws.
      for (let tries = 0; tries < 60; tries++) {
        r = 0.09 + 0.93 * rand(); th = rand() * Math.PI * 2;
        // Pre-unwound by the turn each radius makes until the hand-over from
        // act VII, so the arms match the raymarched galaxy at that moment.
        const lead = Math.sqrt(field(h, (r * R) ** 2)) * step * 3;
        const phase = 2 * (th - lead - Math.log(r) / PITCH);
        const arm = Math.exp(3.4 * (Math.cos(phase) - 1)), lane = Math.exp(5 * (Math.cos(phase - 0.78) - 1));
        const fall = (r * Math.exp(-r * (k === KIND.old ? 3.0 : 2.0))) / 0.19;
        const p = fall * (k === KIND.old ? 0.45 + 0.45 * arm : k === KIND.young ? 0.10 + 0.9 * arm : 0.012 + 0.988 * lane);
        if (rand() < p) break;
      }
      u = ex; w = ez; y = (rand() + rand() + rand() - 1.5) * (k === KIND.old ? 0.05 : 0.018);
    }
    const rr = r * R, c = Math.cos(th), s = Math.sin(th), vorb = Math.sqrt(field(h, rr * rr)) * rr;
    for (let a = 0; a < 3; a++) {
      pos[i * 3 + a] = cores[g].p[a] + rr * (c * u[a] + s * w[a]) + y * R * ey[a];
      // Trailing arms: the disc turns towards smaller angles.
      vel[i * 3 + a] = cores[g].v[a] + vorb * (s * u[a] - c * w[a]);
    }
    kind[i] = k; home[i] = g; radius[i] = r;
  }

  const data = new Float32Array(N * frames * 4), track = new Float32Array(frames * 2 * 4);
  const G = 112, Q = G / 4, half = G / 2, grid = new Uint16Array(G ** 3), coarse = new Uint16Array(Q ** 3);
  const at = new Int32Array(N), wide = new Int32Array(N), blurs = new Float32Array(N);
  const first = new Float32Array(N), heat = new Float32Array(N), dt = step / substeps;
  const accel = [0, 0, 0];

  for (let f = 0; f < frames; f++) {
    if (f) for (let s = 0; s < substeps; s++) {
      const [A, B] = cores, dx = B.p[0] - A.p[0], dy = B.p[1] - A.p[1], dz = B.p[2] - A.p[2], d2 = dx * dx + dy * dy + dz * dz;
      const ab = field(HALO[1], d2), ba = field(HALO[0], d2), drag = 0.041 / (1 + d2 / 100);
      const dv = [B.v[0] - A.v[0], B.v[1] - A.v[1], B.v[2] - A.v[2]], D = [dx, dy, dz];
      for (let a = 0; a < 3; a++) {
        A.v[a] += (ab * D[a] + drag * dv[a] * (mass[1] / M)) * dt;
        B.v[a] -= (ba * D[a] + drag * dv[a] * (mass[0] / M)) * dt;
      }
      for (let a = 0; a < 3; a++) { A.p[a] += A.v[a] * dt; B.p[a] += B.v[a] * dt; }
      const [ax, ay, az] = A.p, [bx, by, bz] = B.p, h0 = HALO[0], h1 = HALO[1];
      for (let i = 0, j = 0; i < N; i++, j += 3) {
        const x = pos[j], y = pos[j + 1], z = pos[j + 2];
        const ux = ax - x, uy = ay - y, uz = az - z, wx = bx - x, wy = by - y, wz = bz - z;
        const ua = field(h0, ux * ux + uy * uy + uz * uz), wa = field(h1, wx * wx + wy * wy + wz * wz);
        accel[0] = ux * ua + wx * wa; accel[1] = uy * ua + wy * wa; accel[2] = uz * ua + wz * wa;
        pos[j] = x + (vel[j] += accel[0] * dt) * dt;
        pos[j + 1] = y + (vel[j + 1] += accel[1] * dt) * dt;
        pos[j + 2] = z + (vel[j + 2] += accel[2] * dt) * dt;
      }
    }

    // Star formation follows gas compression: compare the local crowding of
    // each parcel with where it started. New stars fade over a few frames.
    // The same counts give a smoothing length, so that sparse tails are drawn
    // with wide faint patches and dense cores with small bright ones.
    grid.fill(0); coarse.fill(0);
    for (let i = 0; i < N; i++) {
      const x = pos[i * 3] + half, y = pos[i * 3 + 1] + half, z = pos[i * 3 + 2] + half;
      const inside = x >= 0 && y >= 0 && z >= 0 && x < G && y < G && z < G;
      at[i] = inside ? (z | 0) * G * G + (y | 0) * G + (x | 0) : -1;
      wide[i] = inside ? ((z / 4) | 0) * Q * Q + ((y / 4) | 0) * Q + ((x / 4) | 0) : -1;
      if (inside) { coarse[wide[i]]++; if (kind[i] !== KIND.bulge) grid[at[i]]++; }
    }
    for (let i = 0; i < N; i++) {
      const n = at[i] < 0 ? 0 : grid[at[i]], c = wide[i] < 0 ? 1 : coarse[wide[i]];
      if (!f) first[i] = n + 14;
      const burst = clamp(Math.log2((n + 14) / first[i]) * 0.6 - 0.72);
      heat[i] = f ? Math.max(heat[i] * 0.86, burst) : 0;
      const spacing = Math.cbrt(60000 / N) * (n >= 6 ? 1 / Math.cbrt(n) : Math.min(1.1, 4 / Math.cbrt(c)));
      blurs[i] = f ? blurs[i] * 0.55 + spacing * 0.45 : spacing;
      const o = (i * frames + f) * 4;
      data[o] = pos[i * 3]; data[o + 1] = pos[i * 3 + 1]; data[o + 2] = pos[i * 3 + 2];
      data[o + 3] = pack(heat[i], blurs[i]);
    }
    cores.forEach((c, g) => track.set([...c.p, Math.hypot(...[0, 1, 2].map((a) => cores[0].p[a] - cores[1].p[a]))], (g * frames + f) * 4));
  }
  return { N, frames, data, track, kind, home, radius };
}

function basis(n) {
  const l = Math.hypot(...n) || 1, y = n.map((v) => v / l), a = Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  let x = cross(a, y); const m = Math.hypot(...x); x = x.map((v) => v / m);
  return [x, y, cross(x, y)];
}
