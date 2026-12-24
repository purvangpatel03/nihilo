// In-place radix-2 FFT, and a 3D transform built from it. Small and readable
// rather than clever: it runs once, in a worker, on a 64^3 grid.
export function fft(re, im, n, offset, stride, inverse) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = offset + i * stride, b = offset + j * stride;
      let t = re[a]; re[a] = re[b]; re[b] = t;
      t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len, wr = Math.cos(angle), wi = Math.sin(angle), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = offset + (i + k) * stride, b = a + half * stride;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

export function fft3(re, im, n, inverse = false) {
  const n2 = n * n;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    fft(re, im, n, a * n2 + b * n, 1, inverse);
  }
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) fft(re, im, n, a * n2 + b, n, inverse);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) fft(re, im, n, a * n + b, n2, inverse);
  if (inverse) { const s = 1 / (n * n2); for (let i = 0; i < re.length; i++) { re[i] *= s; im[i] *= s; } }
}
