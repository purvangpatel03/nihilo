import Act from '../Act.js';
import { NOISE, RAY, HASH, POINT, TOUCH } from '../../lib/glsl.js';
import { RIBBON } from './BigBang.js';
import { mulberry32, smoothstep, flow } from '../../lib/math.js';

// IV. The Particle Era. A glowing plasma cools. Loose quarks, in the three
// "colours" physicists give them, lock into threes and make white: protons and
// neutrons. Some of those meet in fours and become helium. Everything is a
// pure function of progress, so matter can also be taken apart again.
const QUARKS = /* glsl */ `
uniform float uL, uTime, uFreeze;
// aHome: xyz centre of the triplet, w when it binds. aGroup: helium offset xyz, w when it fuses (0 = never).
vec3 slot(float k, float r, float phase){ float a = k * 2.0944 + phase; return vec3(cos(a), sin(a), 0.35 * sin(a * 1.7 + phase)) * r; }
float bound(float at){ return smoothstep(at - 0.045, at + 0.03, uL); }
vec3 centre(vec4 home, vec4 group){
  float t = uTime * 0.10; vec3 c = home.xyz + vec3(sin(t + home.y * 3.0), cos(t * 0.8 + home.z * 2.0), sin(t * 0.7 + home.x * 2.0)) * 0.10;
  c.z += uL * 5.0; c.z = mod(c.z + 13.0, 15.0) - 13.0;
  if(group.w > 0.0){ float f = smoothstep(group.w - 0.06, group.w + 0.02, uL); vec3 tetra = normalize(group.xyz) * 0.105; float s = sin(uTime * 0.5), q = cos(uTime * 0.5); tetra.xz = mat2(q, -s, s, q) * tetra.xz; c += mix(group.xyz, tetra, f); }
  return c;
}
vec3 quark(vec4 home, vec4 group, vec4 seed, float k){
  float b = bound(home.w), spin = uTime * (1.2 + seed.w * 2.0) + seed.w * 40.0;
  vec3 free = (seed.xyz - 0.5) * vec3(4.2, 3.2, 3.6) + vec3(sin(uTime * 0.9 + seed.x * 40.0), cos(uTime * 0.8 + seed.y * 40.0), sin(uTime * 0.7 + seed.z * 40.0)) * 0.16 * (1.0 - uL);
  float snap = 1.0 + 0.8 * exp(-pow((uL - home.w) * 26.0, 2.0));
  return centre(home, group) + mix(free, slot(k, 0.052 * snap, spin), b);
}
const vec3 COLOURS[3] = vec3[3](vec3(1.0, 0.24, 0.16), vec3(0.22, 1.0, 0.52), vec3(0.24, 0.42, 1.0));`;

export default class ParticleEra extends Act {
  *build() {
    this.k = { uFog: { value: 1 }, uHeat: { value: 1 }, uClose: { value: 0 } };
    this.makeVolume(/* glsl */ `
      ${HASH}${NOISE}${RAY}
      uniform float uShare, uW, uTime, uFog, uHeat, uClose, uL;
      void main(){
        vec3 rd = rayDir(), light = vec3(0.0); float through = 1.0; int N = int(26.0 * uShare + 0.5); float j = ign(gl_FragCoord.xy, uFrameNo);
        for(int i = 0; i < N; i++){
          float x = (float(i) + j) / float(N), t = 0.4 + 15.0 * x * x, dt = 15.0 * 2.0 * x / float(N) + 0.02;
          vec3 p = uEye + rd * t; p.z -= uL * 5.0;
          vec3 q = p * 0.052 + vec3(0.0, 0.0, uTime * 0.004); vec4 a = n4(q); vec4 b = n4(q * 2.9 + (a.rgb - 0.5) * 0.35 + uTime * 0.006);
          float d = clamp(a.r * 0.75 + b.r * 0.55 - mix(0.70, 0.30, uFog), 0.0, 1.0), hot = b.b * a.b;
          float dens = d * d * mix(0.9, 1.5, uFog) + uClose * 0.10;
          vec3 c = mix(vec3(0.75, 0.055, 0.02), vec3(1.0, 0.36, 0.10), smoothstep(0.05, 0.55, d + hot * 0.4)); c = mix(c, vec3(1.0, 0.72, 0.44), smoothstep(0.35, 0.9, hot + d * 0.4) * uHeat);
          c = mix(vec3(0.20, 0.07, 0.30), c, clamp(uHeat + 0.25 + uClose, 0.0, 1.0));
          light += through * c * dens * (0.26 + 5.2 * hot * hot) * dt * mix(1.05, 0.95, uHeat); through *= exp(-dens * dt * 0.9);
        }
        outColor = vec4(light * uW, 0.0);
      }`, this.k);

    const groups = Math.round(4200 * this.stage.tier), rand = mulberry32(88);
    const home = new Float32Array(groups * 3 * 4), group = new Float32Array(groups * 3 * 4), seed = new Float32Array(groups * 3 * 4), which = new Float32Array(groups * 3);
    // Matter gathers in wisps rather than filling the frame evenly.
    const place = () => { for (let t = 0; ; t++) { const x = (rand() * 2 - 1) * 9.5, y = (rand() * 2 - 1) * 6.2, z = -13 + rand() * 15, w = Math.abs(Math.sin(x * 0.46 + 1.3 * Math.sin(y * 0.55 + 0.6) + z * 0.32)); if (t > 30 || rand() < 0.07 + Math.exp(-w * 4.2)) return [x, y, z]; } };
    let c = [0, 0, 0], fuse = 0;
    for (let g = 0; g < groups; g++) {
      const four = g < groups * 0.3; // 3 in 10 nucleons end up in helium groups here: by mass about a quarter does
      if (!four || g % 4 === 0) { c = place(); fuse = four ? 0.70 + rand() * 0.16 : 0; }
      const at = 0.22 + rand() * 0.34, k4 = g % 4, off = four ? [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]][k4].map((v) => v * (0.45 + rand() * 0.4)) : [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const i = g * 3 + k;
        home.set([...c, at], i * 4); group.set([...off, fuse], i * 4); seed.set([rand(), rand(), rand(), fuse ? (g % 97) / 97 : rand()], i * 4); which[i] = k;
      }
      for (let k = 1; k < 3; k++) seed[(g * 3 + k) * 4 + 3] = seed[g * 3 * 4 + 3]; // a triplet spins as one
    }
    // Each bound triplet lives in a pearl: the body of a proton (warm) or neutron (cool).
    const pick = (a, w) => { const o = new Float32Array(groups * w); for (let g = 0; g < groups; g++) o.set(a.subarray(g * 3 * w, g * 3 * w + w), g * w); return o; };
    this.points({ position: [pick(home, 4), 4], aGroup: [pick(group, 4), 4], aSeed: [pick(seed, 4), 4] }, this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}${QUARKS}
      in vec4 position, aGroup, aSeed; uniform float uW; out vec3 vColor, vTurn; out float vWarm, vSoft, vLit;
      void main(){
        vec4 mv = modelViewMatrix * vec4(centre(position, aGroup), 1.0); float d = -mv.z, dim, b = bound(position.w + 0.02);
        float blur = 0.055 * abs(d - 5.6) / 5.6, flash = exp(-pow((uL - position.w) * 30.0, 2.0)), fused = aGroup.w > 0.0 ? exp(-pow((uL - aGroup.w - 0.01) * 24.0, 2.0)) : 0.0;
        float size = (0.20 + 0.14 * flash + 0.20 * fused) * (0.3 + 0.7 * b);
        gl_PointSize = pointSize(size + blur, d, 260.0, dim); gl_Position = gravitate(projectionMatrix * mv, 0.4);
        vWarm = step(fract(aSeed.x * 7.0), 0.55); vSoft = clamp(blur / (size + blur) * 1.5, 0.05, 0.95); vLit = clamp(flash + fused, 0.0, 1.0); vTurn = aSeed.xyz + uTime * 0.02;
        // The plasma between us and them reddens and hides what is far away.
        vColor = mix(vec3(1.0), vec3(1.0, 0.36, 0.20), smoothstep(5.0, 12.0, d)) * dim * b * uW * exp(-max(d - 4.0, 0.0) * 0.20) * smoothstep(0.5, 2.4, d) * smoothstep(13.8, 9.0, d);
      }`, /* glsl */ `
      ${NOISE}
      in vec3 vColor; in float vWarm, vSoft, vLit; in vec3 vTurn;
      void main(){
        vec2 q = (gl_PointCoord - 0.5) * vec2(2.0, -2.0); float r2 = dot(q, q); if(r2 > 1.0) discard;
        float z = sqrt(1.0 - r2), edge = smoothstep(0.0, vSoft, 1.0 - sqrt(r2)), rim = pow(1.0 - z, 1.7); vec3 n = vec3(q, z);
        // A soap-thin sphere of energy: bright limb, a slow swirl inside, light from the upper left.
        float swirl = n4(n * 0.21 + vTurn).b, key = pow(max(dot(n, normalize(vec3(-0.55, 0.65, 0.52))), 0.0), 3.0);
        vec3 body = mix(vec3(0.30, 0.42, 1.0), vec3(1.0, 0.42, 0.14), vWarm), limb = mix(vec3(0.62, 0.86, 1.0), vec3(1.0, 0.76, 0.46), vWarm);
        vec3 c = body * (0.10 + 0.55 * swirl * swirl) + limb * rim * (0.55 + 0.6 * swirl) + limb * key * 0.20;
        c = mix(c, body * 0.42 + limb * 0.10, smoothstep(0.35, 0.9, vSoft)); // out of focus it is only a disc of light
        c += vec3(1.0, 0.72, 0.44) * vLit * (pow(1.0 - r2, 3.0) * 1.1);
        outColor = vec4(c * vColor * edge * 0.95, 0.0);
      }`, { ...this.k, uNoise: this.baked.noise }));

    const attrs = { position: [home, 4], aGroup: [group, 4], aSeed: [seed, 4], aWhich: [which, 1] };
    this.points(attrs, this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}${QUARKS}
      in vec4 position, aGroup, aSeed; in float aWhich; uniform float uW, uFog; out vec4 vColor;
      void main(){
        vec3 p = quark(position, aGroup, aSeed, aWhich); vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = -mv.z, dim;
        // A long lens: sharp around seven units away, soft discs in front and behind.
        float blur = 0.030 * abs(d - 5.6) / 5.6 * smoothstep(0.0, 2.0, abs(d - 5.6)), size = 0.040 + blur;
        // Never smaller than a soft three-pixel dot: tiny sprites turn into squares.
        float px = size * uPx / max(d, 1e-3), at = clamp(px, 3.2 * uDpr, 46.0 * uDpr); gl_PointSize = at; dim = min(1.0, px * px / (at * at)); gl_Position = gravitate(projectionMatrix * mv, 0.4);
        float b = bound(position.w), flash = exp(-pow((uL - position.w) * 30.0, 2.0)), fused = aGroup.w > 0.0 ? exp(-pow((uL - aGroup.w - 0.01) * 26.0, 2.0)) : 0.0;
        vec3 c = COLOURS[int(aWhich)]; c = mix(c * 0.85, c * 0.42 + vec3(0.62, 0.52, 0.40), b);
        vColor = vec4(c * dim * (0.040 * 0.040) / (size * size) * mix(1.5, 1.9, b) * (1.0 + flash * 2.6 + fused * 3.0) * exp(-max(d - 4.0, 0.0) * 0.13) * smoothstep(0.35, 1.6, d) * smoothstep(13.5, 9.0, d) * mix(1.0, 0.5, uFog) * uW, smoothstep(0.0, 0.03, blur));
      }`, /* glsl */ `
      in vec4 vColor;
      void main(){
        float r2 = dot(gl_PointCoord - 0.5, gl_PointCoord - 0.5) * 4.0; if(r2 > 1.0) discard;
        float sharp = pow(1.0 - r2, 3.0) * 0.8 + exp(-r2 * 14.0) * 1.7, disc = smoothstep(1.0, 0.25, r2) * 0.85;
        outColor = vec4(vColor.rgb * mix(sharp, disc, vColor.a), 0.0);
      }`, this.k));
    yield;

    // Gluon threads, seen only in the instant a triplet snaps together.
    const n = groups * 3, next = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const g = Math.floor(i / 3), j = g * 3 + ((i % 3) + 1) % 3; next.set(seed.subarray(j * 4, j * 4 + 4), i * 4); }
    this.ribbons(n, { aHome: [home, 4], aGroup: [group, 4], aSeed: [seed, 4], aNext: [next, 4], aWhich: [which, 1] }, this.makeMaterial(/* glsl */ `
      ${RIBBON}${TOUCH}${QUARKS}
      in vec3 position; in vec4 aHome, aGroup, aSeed, aNext; in float aWhich; uniform float uW, uDpr; out vec2 vAt; out vec3 vColor;
      void main(){
        float k2 = mod(aWhich + 1.0, 3.0);
        vec4 a = modelViewMatrix * vec4(quark(aHome, aGroup, aSeed, aWhich), 1.0), b = modelViewMatrix * vec4(quark(aHome, aGroup, aNext, k2), 1.0);
        float d = -a.z, near = smoothstep(9.5, 5.0, d) * smoothstep(0.6, 1.6, d), pull = smoothstep(aHome.w - 0.075, aHome.w - 0.005, uL), len = distance(a.xyz, b.xyz);
        gl_Position = near * pull <= 0.001 ? vec4(3.0, 3.0, 3.0, 1.0) : ribbon(gravitate(projectionMatrix * a, 0.4), gravitate(projectionMatrix * b, 0.4), position.xy, clamp(0.008 * uView.y / d, 0.6 * uDpr, 3.0 * uDpr));
        vAt = position.xy; vColor = mix(COLOURS[int(aWhich)], COLOURS[int(k2)], position.x) * 0.5 + 0.35;
        vColor *= near * pull * uW * exp(-len * 4.5) * 2.4 * exp(-pow((uL - aHome.w) * 22.0, 2.0));
      }`, /* glsl */ `in vec2 vAt; in vec3 vColor; void main(){ float w = 1.0 - vAt.y * vAt.y; outColor = vec4(vColor * w * w, 0.0); }`,
    { ...this.k, uView: { value: this.stage.print.u.uRes.value } }));
    this.sparks(rand);
    yield;
  }

  // Free electrons: the small hot traffic between the heavy particles.
  sparks(rand) {
    const n = Math.round(5200 * this.stage.tier), a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) a.set([(rand() * 2 - 1) * 8, (rand() * 2 - 1) * 5.4, rand() * 13, rand()], i * 4);
    this.points({ position: [a, 4] }, this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}
      in vec4 position; uniform float uL, uTime, uW, uClose; out vec3 vColor;
      void main(){
        float k = position.w; vec3 p = position.xyz; p.z = mod(p.z + uL * 5.0 + uTime * 0.05, 13.0) - 11.0;
        p.xy += vec2(sin(uTime * (0.5 + k) + k * 90.0), cos(uTime * (0.4 + k) + k * 70.0)) * 0.22;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = -mv.z, dim, tw = 0.5 + 0.5 * sin(uTime * (2.0 + 5.0 * k) + k * 300.0);
        gl_PointSize = max(pointSize(0.010 + 0.014 * step(0.97, k), d, 6.0, dim), 2.6 * uDpr); gl_Position = gravitate(projectionMatrix * mv, 0.6);
        vColor = mix(vec3(1.0, 0.42, 0.14), vec3(1.0, 0.86, 0.66), k * k) * dim * (0.25 + 1.6 * tw * tw) * (0.35 + 3.0 * step(0.97, k)) * smoothstep(-0.02, 0.15, uL) * uW * (1.0 - 0.7 * uClose) * smoothstep(0.4, 2.0, d) * smoothstep(12.0, 6.0, d);
      }`, /* glsl */ `in vec3 vColor; void main(){ float r2 = dot(gl_PointCoord - 0.5, gl_PointCoord - 0.5) * 4.0; outColor = vec4(vColor * exp(-r2 * 5.0) * smoothstep(1.0, 0.6, r2) * 1.4, 0.0); }`, this.k));
  }

  frame({ p, l, time, parallax, reduced }) {
    this.k.uFog.value = 1 - 0.60 * smoothstep(-0.02, 0.34, l) + 0.60 * smoothstep(0.84, 1.10, l);
    this.k.uHeat.value = flow([[-0.1, 1], [0.25, 0.75], [0.6, 0.30], [0.85, 0.35], [1.1, 0.8]], l);
    this.k.uClose.value = smoothstep(0.86, 1.10, l);
    const sway = reduced ? 0 : 1;
    this.rig.aim([parallax.x * 0.45 + Math.sin(time * 0.11) * 0.15 * sway, parallax.y * 0.3 + Math.cos(time * 0.13) * 0.1 * sway, 2 - l * 0.8], [parallax.x * 0.1, 0, -6], { vfov: 46, hfov: 30, roll: 1.35 + p * 0.3 + parallax.x * 0.02 - 1.35 });
  }
}
