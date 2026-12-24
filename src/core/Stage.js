import * as THREE from 'three';
import { mulberry32, clamp } from '../lib/math.js';
import { HASH } from '../lib/glsl.js';

// The projection booth. Every frame goes through the same linear HDR pipeline:
//
//   gas      full-screen raymarched volumes at reduced resolution
//   resolve  temporal filter that averages the ray jitter away
//   main     gas upsampled to full resolution, then additive particles
//   bloom    six-step down/up-sample chain, mixed in lightly
//   print    lens, grade, tone map, luminance ceiling under type, grain, dither
//
// Grain and dither are added after tone mapping, in display space. That keeps
// black at zero: grain added to linear light is what used to lift it to grey.

const HALF = {
  type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
  minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
};

const FULLSCREEN_VERT = /* glsl */ `
in vec3 position; out vec2 vNdc;
void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const HEAD = /* glsl */ `precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DArray;\n`;

// A full-screen fragment program.
// A uniform that is declared and used but never supplied reads as zero, with no
// error from WebGL. During development that is reported by name.
export function checkUniforms(name, source, uniforms) {
  if (!import.meta.env.DEV) return;
  const code = source.replace(/\/\/.*$/gm, ''), builtin = ['projectionMatrix', 'modelViewMatrix', 'modelMatrix', 'viewMatrix'];
  for (const [, list] of code.matchAll(/uniform\s+(?:highp\s+|mediump\s+)?\w+\s+([^;]+);/g)) for (const raw of list.split(',')) {
    const key = raw.trim().replace(/\[.*/, '');
    if (!(key in uniforms) && !builtin.includes(key) && code.match(new RegExp(`\\b${key}\\b`, 'g')).length > 1) console.error(`${name}: uniform ${key} is used but not supplied`);
  }
}

export function pass(fragmentShader, uniforms = {}, { blend = 'none', name = 'pass' } = {}) {
  checkUniforms(name, fragmentShader, uniforms);
  const material = new THREE.RawShaderMaterial({
    name, uniforms, glslVersion: THREE.GLSL3,
    vertexShader: HEAD + FULLSCREEN_VERT,
    fragmentShader: `${HEAD}out vec4 outColor;\n${fragmentShader}`,
    depthTest: false, depthWrite: false,
    ...(blend === 'add' ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true } : { blending: THREE.NoBlending }),
  });
  return { material, u: uniforms };
}

const DOWN = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst; in vec2 vNdc;
vec3 s(vec2 o){ return max(textureLod(tSrc, (vNdc * 0.5 + 0.5) + o * uTexel, 0.0).rgb, 0.0); }
float k(vec3 c){ return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * uFirst * 0.35); }
void main(){
  vec3 a=s(vec2(-2,2)), b=s(vec2(0,2)), c=s(vec2(2,2)), d=s(vec2(-2,0)), e=s(vec2(0)), f=s(vec2(2,0));
  vec3 g=s(vec2(-2,-2)), h=s(vec2(0,-2)), i=s(vec2(2,-2)), j=s(vec2(-1,1)), l=s(vec2(1,1)), m=s(vec2(-1,-1)), n=s(vec2(1,-1));
  vec3 q0=(j+l+m+n)*0.25, q1=(a+b+d+e)*0.25, q2=(b+c+e+f)*0.25, q3=(d+e+g+h)*0.25, q4=(e+f+h+i)*0.25;
  float w0=k(q0)*0.5, w1=k(q1)*0.125, w2=k(q2)*0.125, w3=k(q3)*0.125, w4=k(q4)*0.125;
  outColor = vec4((q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4), 1.0);
}`;
const UP = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain; in vec2 vNdc;
vec3 s(vec2 o){ return textureLod(tSrc, (vNdc * 0.5 + 0.5) + o * uTexel, 0.0).rgb; }
void main(){
  vec3 c = s(vec2(0))*4.0 + (s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,-1))+s(vec2(0,1)))*2.0 + s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1));
  outColor = vec4(c / 16.0 * uGain, 1.0);
}`;
const RESOLVE = /* glsl */ `
uniform sampler2D tNow, tPast; uniform float uKeep, uClamp; in vec2 vNdc;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(tNow, 0) - 1;
  vec4 c = texelFetch(tNow, p, 0), past = texelFetch(tPast, p, 0);
  vec4 lo = c, up = c;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec4 n = texelFetch(tNow, clamp(p + ivec2(x,y), ivec2(0), hi), 0); lo = min(lo, n); up = max(up, n); }
  vec4 mid = (lo + up) * 0.5, ext = (up - lo) * 0.62 + 1e-4;
  past = mix(past, clamp(past, mid - ext, mid + ext), uClamp);
  outColor = mix(c, past, uKeep);
}`;
// Five-tap Catmull-Rom: keeps the low-resolution gas crisp when it is enlarged.
const ENLARGE = /* glsl */ `
uniform sampler2D tSrc; in vec2 vNdc;
void main(){
  vec2 size = vec2(textureSize(tSrc, 0)), px = (vNdc * 0.5 + 0.5) * size, c = floor(px - 0.5) + 0.5, f = px - c;
  vec2 w0 = f*(-0.5+f*(1.0-0.5*f)), w1 = 1.0+f*f*(-2.5+1.5*f), w2 = f*(0.5+f*(2.0-1.5*f)), w3 = f*f*(-0.5+0.5*f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0)/size, t3 = (c + 2.0)/size, t12 = (c + w2/w12)/size;
  vec4 o = textureLod(tSrc, vec2(t12.x, t0.y), 0.0) * (w12.x*w0.y) + textureLod(tSrc, vec2(t0.x, t12.y), 0.0) * (w0.x*w12.y)
         + textureLod(tSrc, t12, 0.0) * (w12.x*w12.y) + textureLod(tSrc, vec2(t3.x, t12.y), 0.0) * (w3.x*w12.y) + textureLod(tSrc, vec2(t12.x, t3.y), 0.0) * (w12.x*w3.y);
  float w = w12.x*w0.y + w0.x*w12.y + w12.x*w12.y + w3.x*w12.y + w12.x*w3.y;
  outColor = max(o / w, 0.0);
}`;
const PRINT = /* glsl */ `
${HASH}
uniform sampler2D tMain, tBloom, tGrain, tLocal;
uniform vec2 uRes, uGrainShift, uFocus;
uniform float uDpr, uTime, uExposure, uBloom, uChroma, uVignette, uGrain, uSaturation, uFlash, uStreak, uHudTop, uHudBottom, uHud, uFade;
uniform vec3 uShadow, uLight;
uniform vec2 uHudGap;
uniform vec4 uLens, uShock, uType[2]; uniform vec2 uTypeSoft[2]; uniform float uTypeOn[2];
in vec2 vNdc;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
vec3 aces(vec3 v){
  const mat3 A = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
  const mat3 B = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
  v = A * v; vec3 a = v*(v+0.0245786)-0.000090537, b = v*(0.983729*v+0.4329510)+0.238081;
  return clamp(B * (a / b), 0.0, 1.0);
}
// Smooth random lengths around a circle, n of them, with no seam.
float spoke(float turn, float n, int row){
  float x = turn * n, i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  float a = texelFetch(tGrain, ivec2(int(mod(i, n)), row), 0).r, b = texelFetch(tGrain, ivec2(int(mod(i + 1.0, n)), row), 0).r;
  return clamp((mix(a, b, f) - 0.5) * 1.7 + 0.5, 0.0, 1.0);
}
void main(){
  float aspect = uRes.x / uRes.y; vec2 uv = vNdc * 0.5 + 0.5, warp = vec2(0.0);

  // The visitor's gravity: a small softened point lens under the pointer.
  vec2 d = (vNdc - uLens.xy) * vec2(aspect, 1.0); float r2 = dot(d, d);
  warp -= d * uLens.z / (r2 + uLens.w) * exp(-r2 * 6.0);
  // The shock front of the Big Bang refracts what is behind it.
  vec2 e = (vNdc - uFocus) * vec2(aspect, 1.0); float er = length(e), x = (er - uShock.x) / uShock.y;
  warp += e / max(er, 1e-3) * x * exp(-x * x) * uShock.z;
  uv += warp / vec2(aspect, 1.0) * 0.5;

  vec2 ca = (uv - 0.5) * uChroma * (0.3 + dot(vNdc, vNdc));
  vec3 c = vec3(textureLod(tMain, uv - ca, 0.0).r, textureLod(tMain, uv, 0.0).g, textureLod(tMain, uv + ca, 0.0).b);
  vec3 b = textureLod(tBloom, uv, 0.0).rgb;
  c = mix(c, b, uBloom);

  // Detonation: light, not a white card. A hot core, a wide falloff, one anamorphic streak.
  if(uFlash > 0.0005){
    // Rays of uneven length give it an edge that light, and not a shape, would have.
    float turn = atan(e.y, e.x) / 6.28318 + 0.5, ray = 0.55 * spoke(turn, 34.0, 11) + 0.30 * spoke(turn, 90.0, 57) + 0.15 * spoke(turn, 220.0, 93);
    float reach = er / mix(1.0, 0.42 + 1.05 * ray * ray + 0.35 * ray, smoothstep(0.02, 0.45, er));
    vec3 core = exp(-reach * reach * vec3(3.9, 5.2, 7.4)); float halo = 1.0 / (1.0 + reach * reach * 11.0);
    c += uFlash * (vec3(1.0, 0.95, 0.88) * core * 7.0 + vec3(1.0, 0.62, 0.42) * halo * 1.25);
  }
  if(uStreak > 0.0005) c += uStreak * vec3(0.75, 0.82, 1.0) * exp(-abs(e.y) * 90.0) * exp(-abs(e.x) * 1.15) * 5.0;

  c *= uExposure;
  float edge = dot(vNdc * vec2(min(1.0, aspect * 0.75), min(1.0, 1.25 / aspect + 0.25)), vNdc);
  c *= mix(1.0, 1.0 / (1.0 + edge * edge * 1.1), uVignette);
  // Burning-in, as in a darkroom. Around type and controls the exposure is held
  // back by the picture's own local brightness, taken from a wide blur. Doing it
  // before the tone map keeps colour rich and highlights textured.
  // The shade opens out slowly, more so under the flash, so it never draws an
  // edge, but on a short screen it must still end before the middle.
  float y = vNdc.y * 0.5 + 0.5, open = mix(1.1, 1.7, smoothstep(0.0, 0.25, uFlash));
  vec2 hud = vec2(uHudTop, uHudBottom), off = vec2(1.0 - y, y), far = max(hud + min(hud * 1.3, vec2(0.20)), vec2(0.40)) * (0.94 + 0.2 * vNdc.x * vNdc.x), near = hud + min(hud * open, vec2(0.18));
  vec2 w2 = 1.0 - smoothstep(hud * 0.45, far, off), t2 = 1.0 - smoothstep(hud * 0.72, near, off);
  // Nothing is printed in the middle of the top edge of a wide screen, so the shade arches over it.
  float span = max((uHudGap.y - uHudGap.x) * 0.5, 0.01), bare = 0.62 * smoothstep(0.30, 0.55, span) * smoothstep(0.0, span, min(vNdc.x - uHudGap.x, uHudGap.y - vNdc.x)); w2.x *= 1.0 - bare; t2.x *= 1.0 - bare;
  float wide = max(w2.x, w2.y) * uHud, tight = max(t2.x, t2.y) * uHud;
  for(int i = 0; i < 2; i++){
    // Distance from the words, with a long soft falloff, so the shade has no edge.
    float sd = length(max(abs(vNdc - uType[i].xy) - uType[i].zw, 0.0) * vec2(aspect, 1.0) / uTypeSoft[i]);
    wide = max(wide, uTypeOn[i] * (1.0 - smoothstep(0.0, 1.0, sd))); tight = max(tight, uTypeOn[i] * (1.0 - smoothstep(0.02, 0.48, sd)));
  }
  if(wide > 0.002){
    const float HOLD = 0.075; float around = dot(max(textureLod(tLocal, uv, 0.0).rgb, 0.0), LUMA) * 0.37 * uExposure;
    // Blended as a ratio, in even steps to the eye. A plain mix falls away all at once and leaves a band.
    c *= pow((HOLD * (1.0 - exp(-around / HOLD)) + 1e-5) / (around + 1e-5), wide);
  }
  c = aces(c * 1.35);

  // Split-tone grade in display-linear light; shadows are only tinted, never lifted.
  float l = dot(c, LUMA);
  c = mix(vec3(l), c, uSaturation);
  c *= mix(uShadow, uLight, smoothstep(0.0, 0.55, l));

  // A ceiling under the words guarantees the contrast of the warm-white ink.
  if(tight > 0.002){ const float CEIL = 0.105; l = dot(c, LUMA); c *= pow((CEIL * (1.0 - exp(-l / CEIL)) + 1e-5) / (l + 1e-5), tight); }

  c = pow(max(c * uFade, 0.0), vec3(1.0 / 2.2));
  // Film grain: strongest in the mid-tones, gone at black and white.
  vec3 g = texture(tGrain, gl_FragCoord.xy / (256.0 * max(1.0, uDpr * 0.75)) + uGrainShift).rgb - 0.5;
  float gl = dot(c, LUMA);
  c += (g.r + (g - g.r) * 0.35) * uGrain * smoothstep(0.0, 0.32, gl) * (1.0 - 0.75 * gl);
  // Triangular dither, one 8-bit step wide, so dark gradients do not band.
  c += (hash21(gl_FragCoord.xy + uTime * 61.0) + hash21(gl_FragCoord.yx + 191.0 + uTime * 37.0) - 1.0) / 255.0;
  outColor = vec4(c, 1.0);
}`;

export default class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.info.autoReset = false;
    // A shader that does not compile means the film cannot be shown: let the page
    // fall back to its still version instead of playing with an act missing.
    this.broken = null;
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => { this.broken = gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(program) || 'shader error'; };
    this.reduced = false;
    this.frameNo = { value: 0 };
    this.jitter = { value: new THREE.Vector2() };
    this.still = 0; // frames averaged so far in still mode
    this.gasBudget = 1; this.resScale = 1; // lowered only if the machine cannot keep up
    this.small = Math.min(innerWidth, innerHeight) < 600;
    const cores = navigator.hardwareConcurrency || 8, mem = navigator.deviceMemory || 8;
    this.tier = this.small || cores <= 4 || mem <= 4 ? 0.55 : 1;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this._quad = new THREE.Mesh(geometry);
    this._quad.frustumCulled = false;
    this._quadScene = new THREE.Scene();
    this._quadScene.add(this._quad);
    this._quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.size = { width: 1, height: 1, dpr: 1, w: 1, h: 1, aspect: 1, portrait: 0 };
    this.look = { exposure: 1, bloom: 0.06, chroma: 0.0015, vignette: 1, grain: 0.05, saturation: 1, shadow: [1, 1, 1], light: [1, 1, 1] };
    this._buildPasses();
    this.resize();
  }

  _buildPasses() {
    const T = () => ({ value: null });
    this.down = pass(DOWN, { tSrc: T(), uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } }, { name: 'bloom-down' });
    this.up = pass(UP, { tSrc: T(), uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } }, { name: 'bloom-up', blend: 'add' });
    this.resolve = pass(RESOLVE, { tNow: T(), tPast: T(), uKeep: { value: 0 }, uClamp: { value: 1 } }, { name: 'resolve' });
    this.enlarge = pass(ENLARGE, { tSrc: T() }, { name: 'enlarge' });
    this.print = pass(PRINT, {
      tMain: T(), tBloom: T(), tLocal: T(), tGrain: { value: this._grainTexture() }, uRes: { value: new THREE.Vector2() }, uGrainShift: { value: new THREE.Vector2() },
      uFocus: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uTime: { value: 0 }, uExposure: { value: 1 }, uBloom: { value: 0.05 }, uChroma: { value: 0 },
      uVignette: { value: 1 }, uGrain: { value: 0.05 }, uSaturation: { value: 1 }, uFlash: { value: 0 }, uStreak: { value: 0 }, uHudTop: { value: 0.1 }, uHudBottom: { value: 0.1 },
      uHud: { value: 0 }, uHudGap: { value: new THREE.Vector2(0, 0) }, uFade: { value: 1 }, uShadow: { value: new THREE.Vector3(1, 1, 1) }, uLight: { value: new THREE.Vector3(1, 1, 1) },
      uLens: { value: new THREE.Vector4(0, 0, 0, 0.004) }, uShock: { value: new THREE.Vector4(0, 0.1, 0, 0) },
      uType: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uTypeOn: { value: [0, 0] }, uTypeSoft: { value: [new THREE.Vector2(1, 1), new THREE.Vector2(1, 1)] },
    }, { name: 'print' });
  }

  _grainTexture() {
    const n = 256, data = new Uint8Array(n * n * 4), rand = mulberry32(1895);
    for (let i = 0; i < data.length; i += 2) {
      const r = Math.sqrt(-2 * Math.log(rand() + 1e-9)), a = rand() * Math.PI * 2;
      data[i] = clamp(127.5 + r * Math.cos(a) * 42, 0, 255);
      data[i + 1] = clamp(127.5 + r * Math.sin(a) * 42, 0, 255);
    }
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  target(w, h, opts = {}) { return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { ...HALF, ...opts }); }

  resize(force = false) {
    const width = this.canvas.clientWidth || innerWidth, height = this.canvas.clientHeight || innerHeight;
    // Full device resolution up to 5.4 megapixels, then the canvas is scaled up slightly.
    const budget = this.small ? 2.2e6 : 5.4e6;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(budget / (width * height))) * this.resScale;
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (!force && w === this.size.w && h === this.size.h && this.main) return false;
    const aspect = width / height;
    Object.assign(this.size, { width, height, dpr, w, h, aspect, portrait: clamp((1.05 - aspect) / 0.35), short: clamp((560 - height) / 160) });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    for (const t of [this.main, this.gas, this.past, this.next, ...(this.mips || [])]) t?.dispose();
    this.main = this.target(w, h);
    // Aim for ~1.1 MP of raymarching whatever the screen is.
    const gs = clamp(Math.sqrt(this.gasBudget * (this.small ? 0.42e6 : 1.1e6) / (w * h)), 0.25, 0.85);
    this.gas = this.target(w * gs, h * gs);
    this.past = this.target(w * gs, h * gs);
    this.next = this.target(w * gs, h * gs);
    this.mips = [];
    for (let i = 1, mw = w >> 1, mh = h >> 1; i <= 6 && Math.min(mw, mh) > 4; i++, mw >>= 1, mh >>= 1) this.mips.push(this.target(mw, mh));
    this.cut();
    this.onResize?.(this.size);
    return true;
  }

  // After a lost context the old targets are already gone with the card, so they
  // are let go rather than deleted.
  forget() { this.main = this.gas = this.past = this.next = null; this.mips = []; }

  // Forget the temporal history: after a jump in time, a resize, a new still.
  cut() { this.fresh = true; this.still = 0; }

  blit({ material }, target = null, layer = 0) {
    this._quad.material = material;
    this.renderer.setRenderTarget(target, layer);
    this.renderer.render(this._quadScene, this._quadCamera);
  }

  clear(target, alpha = 0) {
    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(0x000000, alpha);
    this.renderer.clear(true, false, false);
  }

  // acts: [{ volume, scene, camera, prepass }] already updated for this frame.
  // motion: 0 when time stands still, 1 when it is scrubbed fast.
  render(acts, { time, motion = 0, still = false }) {
    const r = this.renderer, L = this.look;
    const f = ++this.frameNo.value, halton = (i, b) => { let x = 0, k = 1; for (; i; i = Math.floor(i / b)) x += (i % b) * (k /= b); return x; };
    this.jitter.value.set((halton((f % 16) + 1, 2) - 0.5) * 2 / this.gas.width, (halton((f % 16) + 1, 3) - 0.5) * 2 / this.gas.height);
    for (const a of acts) a.prepass?.(this);

    this.clear(this.gas);
    let any = false;
    for (const a of acts) if (a.volume) { this.blit(a.volume, this.gas); any = true; }
    let gas = this.gas;
    if (any) {
      const u = this.resolve.u;
      u.tNow.value = this.gas.texture; u.tPast.value = this.past.texture;
      u.uKeep.value = this.fresh ? 0 : still ? this.still / (this.still + 1) : clamp(0.88 - motion * 0.55, 0, 0.88);
      u.uClamp.value = still ? 0 : 1;
      this.blit(this.resolve, this.next);
      [this.past, this.next] = [this.next, this.past];
      gas = this.past;
      this.fresh = false; this.still++;
    }
    if (any) { this.enlarge.u.tSrc.value = gas.texture; this.blit(this.enlarge, this.main); } else this.clear(this.main);
    r.setRenderTarget(this.main);
    for (const a of acts) if (a.scene) r.render(a.scene, a.camera);

    this._bloom();

    const u = this.print.u, s = this.size;
    u.tMain.value = this.main.texture; u.tBloom.value = this.mips[0].texture; u.tLocal.value = this.mips[Math.min(3, this.mips.length - 1)].texture;
    u.uRes.value.set(s.w, s.h); u.uDpr.value = s.dpr; u.uTime.value = this.reduced ? 0 : time % 64;
    const beat = this.reduced ? 0 : Math.floor(time * 24); // grain changes at film rate
    u.uGrainShift.value.set((beat * 0.754877) % 1, (beat * 0.569840) % 1);
    u.uExposure.value = L.exposure; u.uBloom.value = L.bloom; u.uChroma.value = this.reduced ? 0 : L.chroma; u.uVignette.value = L.vignette;
    u.uGrain.value = L.grain; u.uSaturation.value = L.saturation; u.uShadow.value.fromArray(L.shadow); u.uLight.value.fromArray(L.light);
    this.blit(this.print, null);
  }

  _bloom() {
    const { down, up, mips } = this;
    let src = this.main;
    mips.forEach((m, i) => {
      down.u.tSrc.value = src.texture; down.u.uTexel.value.set(1 / src.width, 1 / src.height); down.u.uFirst.value = i ? 0 : 1;
      this.blit(down, m); src = m;
    });
    for (let i = mips.length - 1; i > 0; i--) {
      up.u.tSrc.value = mips[i].texture; up.u.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height); up.u.uGain.value = 0.9;
      this.blit(up, mips[i - 1]);
    }
    // The chain sums its levels; the print pass mixes the average back in.
    this.print.u.uBloom.value = this.look.bloom;
  }

  setHud({ top, bottom, on, gap = [0, 0] }) { const u = this.print.u; u.uHudGap.value.set(gap[0], gap[1]); u.uHudTop.value = top; u.uHudBottom.value = bottom; u.uHud.value = on; }
  dispose() { this.renderer.dispose(); }
}
export { HEAD };
