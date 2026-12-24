// Float32 -> IEEE half floats, so simulation results can be uploaded as
// filterable, compact RGBA16F textures. Denormals flush to zero.
const f = new Float32Array(1), u = new Uint32Array(f.buffer);
export function toHalf(value) {
  f[0] = value;
  const x = u[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112;
  if (e <= 0) return sign;
  if (e >= 31) return sign | 0x7bff; // clamp to the largest finite half
  return sign | (e << 10) | ((x >>> 13) & 0x3ff);
}
export function toHalfArray(source) {
  const out = new Uint16Array(source.length);
  for (let i = 0; i < source.length; i++) out[i] = toHalf(source[i]);
  return out;
}
export function fromHalf(h) {
  const e = (h >>> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1;
  return e ? s * 2 ** (e - 15) * (1 + m / 1024) : 0;
}
