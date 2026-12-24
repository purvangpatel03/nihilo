// Shared GLSL chunks (GLSL ES 3.00). Plain strings, composed with template literals.

// ---- Hashes and dither ----------------------------------------------------
// Integer hashes: no trigonometry, no visible lattice on whole-pixel inputs.
export const HASH = /* glsl */ `
uint hashu(uint x){ x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
float hash11(float n){ return float(hashu(floatBitsToUint(n + 1.37))) / 4294967295.0; }
float hash21(vec2 p){ uvec2 q = uvec2(ivec2(floor(p)) + 32768); return float(hashu(q.x + hashu(q.y))) / 4294967295.0; }
vec3 hash33(vec3 p){
  uvec3 q = uvec3(ivec3(floor(p)) + 32768);
  uint h = hashu(q.x + hashu(q.y + hashu(q.z)));
  return vec3(h & 1023u, (h >> 10u) & 1023u, (h >> 20u) & 1023u) / 1023.0;
}
// Interleaved gradient noise (Jimenez): made to be averaged by a temporal filter.
float ign(vec2 px, float frame){ px += 5.588238 * mod(frame, 64.0); return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))); }
`;

// ---- Tileable gradient / cellular noise, used only by the load-time bakes -
export const TILE_NOISE = /* glsl */ `
${HASH}
vec3 grad3(vec3 c, float per){ return normalize(hash33(mod(c, per)) * 2.0 - 1.0 + 1e-4); }
float perlin(vec3 p, float per){
  vec3 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.0-15.0)+10.0);
  float a = dot(grad3(i, per), f), b = dot(grad3(i+vec3(1,0,0), per), f-vec3(1,0,0));
  float c = dot(grad3(i+vec3(0,1,0), per), f-vec3(0,1,0)), d = dot(grad3(i+vec3(1,1,0), per), f-vec3(1,1,0));
  float e = dot(grad3(i+vec3(0,0,1), per), f-vec3(0,0,1)), g = dot(grad3(i+vec3(1,0,1), per), f-vec3(1,0,1));
  float h = dot(grad3(i+vec3(0,1,1), per), f-vec3(0,1,1)), k = dot(grad3(i+vec3(1,1,1), per), f-vec3(1,1,1));
  return mix(mix(mix(a,b,u.x), mix(c,d,u.x), u.y), mix(mix(e,g,u.x), mix(h,k,u.x), u.y), u.z) * 1.55;
}
float worley(vec3 p, float per){
  vec3 i = floor(p), f = fract(p); float m = 1.0;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
    vec3 o = vec3(x,y,z); vec3 r = o + hash33(mod(i+o, per) + 7.0) - f; m = min(m, dot(r,r));
  }
  return sqrt(m);
}
`;

// ---- The baked noise volume, sampled at run time ---------------------------
// r: perlin fbm   g: billowy (inverted cellular) fbm   b: ridged fbm   a: second perlin fbm
export const NOISE = /* glsl */ `
uniform highp sampler3D uNoise;
vec4 n4(vec3 p){ return textureLod(uNoise, p, 0.0); }
float fbm2(vec3 p){ return n4(p).r * 0.66 + n4(p * 2.73 + 0.37).r * 0.34; }
float ridge2(vec3 p){ return n4(p).b * 0.64 + n4(p * 2.61 + 0.71).b * 0.36; }
`;

// ---- Camera ray for the full-screen volume passes --------------------------
export const RAY = /* glsl */ `
uniform vec3 uEye;
uniform mat3 uCam;      // columns: right*tanX, up*tanY, forward (lens shift folded in)
uniform float uFrameNo;
uniform vec2 uJitter;   // sub-pixel offset, averaged by the temporal filter
in vec2 vNdc;
vec3 rayDir(){ return normalize(uCam * vec3(vNdc + uJitter, 1.0)); }
vec2 sphereHit(vec3 ro, vec3 rd, float r){
  float b = dot(ro, rd), c = dot(ro, ro) - r*r, h = b*b - c;
  if(h < 0.0) return vec2(1.0, -1.0);
  h = sqrt(h); return vec2(-b - h, -b + h);
}
`;

// ---- Colour -----------------------------------------------------------------
// Black-body tint, normalised to luminance ~1. x is kelvin / 1000.
export const BLACKBODY = /* glsl */ `
vec3 blackbody(float k){
  k = clamp(k, 0.8, 40.0);
  vec3 c;
  c.r = k < 6.6 ? 1.0 : 1.2929 * pow(k * 10.0 - 60.0, -0.1332);
  c.g = k < 6.6 ? 0.3901 * log(k * 10.0) - 0.6318 : 1.1299 * pow(k * 10.0 - 60.0, -0.0755);
  c.b = k >= 6.6 ? 1.0 : (k <= 1.9 ? 0.0 : 0.5432 * log(k * 10.0 - 10.0) - 1.1963);
  c = clamp(c, 0.0, 1.0); return c * c;
}
`;

// ---- Particles --------------------------------------------------------------
// The visitor's gravity: bends clip-space positions toward the pointer or finger.
export const TOUCH = /* glsl */ `
uniform vec4 uTouch;    // xy: pointer in ndc, z: pull, w: aspect
vec4 gravitate(vec4 clip, float scale){
  vec2 ndc = clip.xy / clip.w, d = (uTouch.xy - ndc) * vec2(uTouch.w, 1.0);
  float r2 = dot(d, d), pull = uTouch.z * scale * exp(-r2 * 7.0);
  vec2 swirl = vec2(-d.y, d.x) * 0.55;
  vec2 move = (d + swirl) * pull / vec2(uTouch.w, 1.0);
  return vec4((ndc + move) * clip.w, clip.zw);
}
`;

// Energy-conserving point size: below ~1.6 px a star gets dimmer, not smaller,
// which removes the shimmer that sub-pixel sprites have.
export const POINT = /* glsl */ `
uniform float uPx;      // drawing-buffer pixels per world unit at distance 1
uniform float uDpr;
float pointSize(float world, float dist, float maxPx, out float dim){
  float s = world * uPx / max(dist, 1e-3), lo = 1.25 * uDpr;
  float c = clamp(s, lo, maxPx * uDpr);
  dim = min(1.0, (s * s) / (c * c));
  return c;
}
`;
export const SPRITE = /* glsl */ `
float starSprite(vec2 pc){ float r2 = dot(pc - 0.5, pc - 0.5) * 4.0; if(r2 > 1.0) discard; float g = 1.0 - r2; return g*g*g*0.62 + exp(-r2 * 26.0); }
float softSprite(vec2 pc){ float r2 = dot(pc - 0.5, pc - 0.5) * 4.0; if(r2 > 1.0) discard; float g = 1.0 - r2; return g*g; }
`;
