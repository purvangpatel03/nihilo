import { fft3 } from './fft.js';
import { mulberry32 } from '../lib/math.js';

// The cosmic web, by the Zel'dovich approximation (1970): start from tiny
// Gaussian density ripples and let every particle drift in a straight line
// along the gradient of the gravitational potential,
//
//     x(q, D) = q + D psi(q)
//
// where D is the growth of structure. Matter piles up into sheets, filaments
// and knots, the same architecture that galaxy surveys show. Because x is a
// plain function of D, the scroll can run it forwards and backwards exactly.
export function buildWeb({ n = 64, seed = 7, growth = 1.0 } = {}) {
  const size = n ** 3, rand = mulberry32(seed);
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  fft3(re, im, n);

  // Shape the white noise with a cold-dark-matter-like spectrum, smoothed on
  // the smallest scales, then take psi = i k / k^2 * delta. Two real fields
  // travel in one complex transform.
  const ar = new Float64Array(size), ai = new Float64Array(size), br = new Float64Array(size), bi = new Float64Array(size);
  const wave = (i) => (i <= n / 2 ? i : i - n);
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const kx = wave(x), ky = wave(y), kz = wave(z), k2 = kx * kx + ky * ky + kz * kz;
    if (!k2 || x === n / 2 || y === n / 2 || z === n / 2) continue;
    const k = Math.sqrt(k2);
    const amp = Math.sqrt(k / (1 + (k / 4.4) ** 2) ** 1.6) * Math.exp(-k2 / (2 * (n * 0.16) ** 2));
    const dr = re[i] * amp, di = im[i] * amp;
    // psi_j = i k_j / k^2 * delta  ->  (-di, dr) * k_j / k^2
    const px = kx / k2, py = ky / k2, pz = kz / k2;
    ar[i] = -di * px - dr * py; ai[i] = dr * px - di * py; // psi_x + i psi_y
    br[i] = -di * pz; bi[i] = dr * pz; // psi_z
  }
  fft3(ar, ai, n, true);
  fft3(br, bi, n, true);

  let rms = 0;
  for (let i = 0; i < size; i++) rms += ar[i] * ar[i] + ai[i] * ai[i] + br[i] * br[i];
  rms = Math.sqrt(rms / size);
  const scale = (growth * n * 0.036) / rms; // typical drift: 3.6% of the box

  const psi = new Float32Array(size * 4);
  for (let i = 0; i < size; i++) { psi[i * 4] = ar[i] * scale; psi[i * 4 + 1] = ai[i] * scale; psi[i * 4 + 2] = br[i] * scale; }

  // Cloud-in-cell density at two moments, for the glowing gas and for colour.
  const wrap = (v) => ((v % n) + n) % n;
  const deposit = (D) => {
    const grid = new Float32Array(size);
    for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const px = wrap(x + D * psi[i * 4]), py = wrap(y + D * psi[i * 4 + 1]), pz = wrap(z + D * psi[i * 4 + 2]);
      const x0 = Math.floor(px), y0 = Math.floor(py), z0 = Math.floor(pz), fx = px - x0, fy = py - y0, fz = pz - z0;
      for (let c = 0; c < 8; c++) {
        const cx = c & 1, cy = (c >> 1) & 1, cz = c >> 2;
        grid[((z0 + cz) % n) * n * n + ((y0 + cy) % n) * n + ((x0 + cx) % n)] += (cx ? fx : 1 - fx) * (cy ? fy : 1 - fy) * (cz ? fz : 1 - fz);
      }
    }
    return grid;
  };
  const blur = (g) => {
    let a = g;
    for (const s of [1, n, n * n]) {
      const o = new Float32Array(size);
      for (let i = 0; i < size; i++) {
        const c = Math.floor(i / s) % n, l = c === 0 ? i + (n - 1) * s : i - s, r = c === n - 1 ? i - (n - 1) * s : i + s;
        o[i] = a[l] * 0.25 + a[i] * 0.5 + a[r] * 0.25;
      }
      a = o;
    }
    return a;
  };
  const early = blur(deposit(0.55)), late = blur(deposit(1));

  // The densest knot becomes the origin: that is where the first star forms.
  const heavy = blur(blur(late));
  let node = 0;
  for (let i = 1; i < size; i++) if (heavy[i] > heavy[node]) node = i;
  const nx = node % n, ny = Math.floor(node / n) % n, nz = Math.floor(node / (n * n));

  const density = new Float32Array(size * 2);
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const j = ((z + nz) % n) * n * n + ((y + ny) % n) * n + ((x + nx) % n);
    density[i * 2] = early[j]; density[i * 2 + 1] = late[j];
  }
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const px = Math.round(x + psi[i * 4]), py = Math.round(y + psi[i * 4 + 1]), pz = Math.round(z + psi[i * 4 + 2]);
    psi[i * 4 + 3] = late[wrap(pz) * n * n + wrap(py) * n + wrap(px)];
  }
  // The other knots of the web, heaviest first: where the next stars light up.
  const peaks = [], D = (x, y, z) => density[(wrap(z) * n * n + wrap(y) * n + wrap(x)) * 2 + 1];
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = D(x, y, z);
    if (v < 4 || (!x && !y && !z)) continue;
    let top = true;
    for (let k = 0; k < 27 && top; k++) if (k !== 13 && D(x + (k % 3) - 1, y + (Math.floor(k / 3) % 3) - 1, z + Math.floor(k / 9) - 1) > v) top = false;
    if (top) peaks.push([x, y, z, v]);
  }
  peaks.sort((a, b) => b[3] - a[3]);
  return { n, psi, density, node: [nx, ny, nz], peaks: peaks.slice(0, 420) };
}
