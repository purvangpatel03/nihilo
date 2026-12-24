import * as THREE from 'three';
import Act from '../Act.js';
import { NOISE, RAY, HASH, POINT, SPRITE, TOUCH } from '../../lib/glsl.js';
import { toHalfArray } from '../../lib/half.js';
import { IGNITION } from '../../core/Timeline.js';
import { mulberry32, smoothstep, flow, flowLog, lerp } from '../../lib/math.js';

// VI. First Stars. The ripples of the last act, grown by gravity into the
// cosmic web (sim/web.js). The camera follows gas along the filaments to the
// heaviest knot, where a cloud falls in on itself until it ignites.

export default class Stars extends Act {
  *build() {
    const web = this.sim.web, n = web.n, wide = 2048, tall = Math.ceil(n ** 3 / wide), SPAN = 64, psiData = web.psiHalf || toHalfArray(web.psi);
    const psi = new THREE.DataTexture(psiData, wide, tall, THREE.RGBAFormat, THREE.HalfFloatType);
    psi.minFilter = psi.magFilter = THREE.NearestFilter; psi.needsUpdate = true;
    const density = new THREE.Data3DTexture(web.densityHalf || toHalfArray(web.density), n, n, n);
    density.format = THREE.RGFormat; density.type = THREE.HalfFloatType; density.unpackAlignment = 1;
    density.minFilter = density.magFilter = THREE.LinearFilter;
    density.wrapS = density.wrapT = density.wrapR = THREE.RepeatWrapping; density.needsUpdate = true;
    yield;

    this.k = { uGrow: { value: 0 }, uLit: { value: 0 }, uAge: { value: 0 }, uNear: { value: 0 }, uFall: { value: 0 } };
    this.makeVolume(/* glsl */ `
      ${HASH}${NOISE}${RAY}
      uniform highp sampler3D uDensity; uniform float uHalfCell; uniform float uShare, uW, uTime, uGrow, uLit, uAge, uNear, uFall;
      // Coarse shape only, enough for a shadow.
      float shadow(vec3 p){
        float r = length(p), a = uFall * 1.3 / (0.35 + r), c = cos(a), s = sin(a); p.xz = mat2(c, -s, s, c) * p.xz;
        return clamp(n4(p * 0.17 + normalize(p + 1e-4) * uFall * 0.10 + 0.27).r * 0.95 - 0.475 + 0.42 / (0.35 + r) - r * 0.135, 0.0, 1.0);
      }
      float cloud(vec3 p, out float fine, out float lump){
        float r = length(p), a = uFall * 1.3 / (0.35 + r), c = cos(a), s = sin(a); p.xz = mat2(c, -s, s, c) * p.xz;
        vec3 q = p * 0.17 + normalize(p + 1e-4) * uFall * 0.10; vec4 m = n4(q + 0.27), k = n4(q * 3.1 + (m.rga - 0.5) * 0.30);
        fine = k.b; lump = m.g;
        return clamp(m.r * 0.95 + k.r * 0.45 + 0.42 / (0.35 + r) - 0.70 - r * 0.135, 0.0, 1.0);
      }
      void main(){
        vec3 rd = rayDir(), light = vec3(0.0), through = vec3(1.0); float j = ign(gl_FragCoord.xy, uFrameNo);
        vec2 h = sphereHit(uEye, rd, 3.4); float far = 62.0;
        // The collapsing cloud, lit from inside once the star burns.
        if(uNear > 0.001 && h.y > 0.0){
          float a = max(h.x, 0.0); int N = int(30.0 * uShare + 0.5); float dt = (h.y - a) / float(N), t = a + dt * j, cavity = uAge * 1.05;
          for(int i = 0; i < N; i++, t += dt){
            vec3 p = uEye + rd * t; float r = length(p), fine, lump, d = cloud(p, fine, lump);
            float wall = r - cavity * (0.55 + 0.9 * lump); d *= smoothstep(-0.10, 0.12, wall);
            if(d < 0.002) continue;
            // One look back toward the star estimates how much light gets here.
            float shade = uLit > 0.0 ? 1.8 * shadow(p * 0.58) * smoothstep(-0.1, 0.1, r * 0.58 - cavity * 0.7) : 0.0;
            float lamp = uLit * exp(-shade * 2.3) / (0.22 + r * r * 0.9);
            float front = exp(-abs(wall) * 9.0) * uLit * smoothstep(0.0, 0.2, uAge);
            vec3 cold = mix(vec3(0.045, 0.030, 0.090), vec3(0.20, 0.055, 0.030), smoothstep(1.6, 0.2, r)) * (0.5 + 2.2 * fine * fine) * (0.4 + 1.9 * uFall / (0.4 + r * 1.6));
            vec3 emit = cold + vec3(0.40, 0.58, 1.0) * lamp * (0.10 + 1.7 * fine * fine) + mix(vec3(1.0, 0.24, 0.36), vec3(0.30, 0.85, 0.95), smoothstep(-0.05, 0.10, -wall)) * front * 1.1 * fine;
            light += through * emit * d * dt * 3.4 * uNear; through *= exp(-d * dt * vec3(1.6, 1.9, 2.4) * uNear); if(through.r < 0.02) break;
          }
        }
        // Gas along the web, from the simulated density at two epochs.
        if(uNear < 0.999){
          int N = int(40.0 * uShare + 0.5);
          for(int i = 0; i < N; i++){
            float x = (float(i) + j) / float(N), t = 0.6 + far * x * x, dt = 2.0 * far * x / float(N) + 0.01; vec3 p = uEye + rd * t;
            float edge = smoothstep(31.0, 20.0, length(p)); if(edge <= 0.0) continue;
            vec2 rho = textureLod(uDensity, p / 64.0 + uHalfCell, 0.0).rg; float d = mix(mix(1.0, rho.r, smoothstep(0.0, 0.55, uGrow)), rho.g, smoothstep(0.55, 1.0, uGrow));
            float n = n4(p * 0.045).b, o = max(d - 1.3, 0.0); o = o / (1.0 + 0.16 * o);
            vec3 c = mix(vec3(0.055, 0.060, 0.30), vec3(0.34, 0.15, 0.60), smoothstep(0.3, 3.0, o)); c = mix(c, vec3(1.0, 0.52, 0.32), smoothstep(2.5, 7.5, o));
            light += through * c * o * (0.35 + 1.1 * n * n) * dt * 0.034 * edge * smoothstep(64.0, 34.0, t) * (1.0 - uNear) * smoothstep(0.3, 3.0, t);
          }
        }
        // The star: radiance far beyond the display, left to the bloom.
        float b = length(cross(uEye, rd)) , facing = dot(-uEye, rd) > 0.0 ? 1.0 : 0.0, veil = dot(through, vec3(0.333)), core = 0.030 + 0.012 * uAge;
        light += facing * uLit * (vec3(0.80, 0.90, 1.0) * exp(-b * b / (core * core * 0.30)) * 46.0 * mix(0.35, 1.0, veil) + vec3(0.40, 0.58, 1.0) * 0.030 / (0.0035 + b * b) * veil);
        light += facing * (1.0 - uLit) * uFall * uNear * vec3(1.0, 0.20, 0.06) * 0.020 / (0.012 + b * b);
        outColor = vec4(light * uW, 0.0);
      }`, { ...this.k, uDensity: { value: density }, uHalfCell: { value: 0.5 / n } });
    yield;

    const stride = n > 64 ? 2 : 1, count = Math.floor(n ** 3 / stride);
    this.points({ position: [new Float32Array(count), 1] }, this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}${HASH}
      in float position; uniform highp sampler2D uPsi; uniform int uN, uStride; uniform vec3 uNode; uniform float uGrow, uNear, uW, uGlow; out vec3 vColor;
      void main(){
        int id = gl_VertexID * uStride; vec3 q = vec3(id % uN, (id / uN) % uN, id / (uN * uN)); int w = textureSize(uPsi, 0).x;
        vec4 s = texelFetch(uPsi, ivec2(id % w, id / w), 0); vec3 r = hash33(q + 0.5);
        // Zel'dovich: position is the start plus growth times a fixed drift.
        float n = float(uN); vec3 p = q + (r - 0.5) * 0.9 + s.xyz * uGrow - uNode; p = (mod(p + n * 0.5, n) - n * 0.5) * (64.0 / n);
        float edge = smoothstep(31.5, 21.0, length(p)); vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = -mv.z, dim;
        gl_PointSize = pointSize(0.030 + 0.035 * step(0.985, r.x), d, 5.0, dim); gl_Position = gravitate(projectionMatrix * mv, 0.45);
        float o = mix(1.0, s.w, smoothstep(0.1, 1.0, uGrow));
        vec3 c = mix(vec3(0.16, 0.22, 0.75), vec3(0.62, 0.42, 1.0), smoothstep(0.8, 4.0, o)); c = mix(c, vec3(1.0, 0.74, 0.50), smoothstep(4.0, 11.0, o));
        vColor = c * dim * edge * (0.03 + 0.40 * log(1.0 + o * o * 0.35)) * (1.0 + 4.0 * step(0.985, r.x)) * uW * smoothstep(0.4, 5.0, d) * mix(1.0, 0.10, uNear) * uGlow;
      }`, /* glsl */ `${SPRITE} in vec3 vColor; void main(){ outColor = vec4(vColor * starSprite(gl_PointCoord), 0.0); }`,
    { ...this.k, uPsi: { value: psi }, uN: { value: n }, uStride: { value: stride }, uNode: { value: new THREE.Vector3(...web.node) }, uGlow: { value: 3.4 } }));

    // Stars that follow, one knot after another, then in small clusters.
    const peaks = web.peaks, per = 7, total = peaks.length * per + 261, rand = mulberry32(9), a = new Float32Array(total * 4), b = new Float32Array(total * 2);
    const wrap = (v) => (v > n / 2 ? v - n : v) * (SPAN / n);
    for (let i = 0; i < total; i++) {
      const near = i >= peaks.length * per, k = Math.floor(i / per), c = near ? [0, 0, 0] : peaks[k].slice(0, 3).map(wrap), s = near ? 5.5 : 0.8, g = () => (rand() + rand() + rand() - 1.5) * s;
      let o = [c[0] + g(), c[1] + g(), c[2] + g()];
      if (near && Math.hypot(...o) < 0.9) o = o.map((v) => v * 3);
      a.set([...o, IGNITION + 0.006 + 0.052 * (near ? rand() : Math.min(1, (k / peaks.length) * 0.8 + rand() * 0.2))], i * 4);
      b.set([Math.pow(rand(), 4), rand()], i * 2);
    }
    a.set([0, 0, 0, IGNITION - 0.0015], (total - 1) * 4); b.set([2, 0], (total - 1) * 2); // the first star's own glare
    this.points({ position: [a, 4], aRand: [b, 2] }, this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}
      in vec4 position; in vec2 aRand; uniform float uP, uTime, uW; out vec3 vColor; out float vGlare;
      void main(){
        float since = uP - position.w, lit = smoothstep(0.0, 0.003, since), flare = exp(-max(since, 0.0) * 260.0);
        vec4 mv = modelViewMatrix * vec4(position.xyz, 1.0); float d = -mv.z, dim;
        bool first = aRand.x > 1.5; float size = (first ? 1.05 : 0.050 + 0.42 * aRand.x) * (1.0 + 1.2 * flare), px;
        px = pointSize(size, d, first ? 460.0 : 84.0, dim); gl_PointSize = px; gl_Position = gravitate(projectionMatrix * mv, first ? 0.0 : 0.3);
        // Wide sprites carry a needle-fine core, a halo and faint diffraction; small ones are plain points.
        vGlare = smoothstep(9.0, 26.0, px / uDpr);
        vColor = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.95, 0.90), aRand.y) * dim * lit * (first ? 3.2 + 5.0 * flare : 1.4 + 6.0 * aRand.x + 7.0 * flare) * (0.88 + 0.12 * sin(uTime * 1.3 + aRand.y * 40.0)) * uW * smoothstep(0.2, 1.2, d) * smoothstep(38.0, 18.0, length(position.xyz));
      }`, /* glsl */ `
      ${SPRITE} in vec3 vColor; in float vGlare;
      void main(){
        vec2 q = abs(gl_PointCoord - 0.5) * 2.0; float r2 = dot(q, q); if(r2 > 1.0) discard; float fall = (1.0 - r2) * (1.0 - r2);
        float glare = exp(-r2 * 420.0) * 5.0 + 0.0075 / (r2 + 0.010) * fall + (exp(-q.y * 105.0) * exp(-q.x * 4.6) + exp(-q.x * 105.0) * exp(-q.y * 5.6)) * 0.55 * fall;
        outColor = vec4(vColor * mix(starSprite(gl_PointCoord), glare, vGlare), 0.0);
      }`, { uP: (this.p = { value: 0 }) }));
    yield;
  }

  frame({ p, time, parallax, reduced }) {
    const k = this.k, { portrait } = this.stage.size;
    this.p.value = p;
    k.uGrow.value = flow([[0.496, 0.05], [0.512, 0.34], [0.532, 0.86], [0.548, 1.0], [0.65, 1.06]], p);
    k.uFall.value = smoothstep(0.552, 0.585, p);
    k.uLit.value = smoothstep(IGNITION - 0.0015, IGNITION + 0.0015, p) * (1 + 1.4 * Math.exp(-Math.max(0, p - IGNITION) * 420));
    k.uAge.value = smoothstep(IGNITION, 0.632, p) * 1.9;
    const d = flowLog([[0.496, 52], [0.532, 40], [0.553, 21], [0.569, 7.2], [0.583, 3.6], [0.604, 3.0], [0.622, 5.2], [0.654, 15]], p);
    k.uNear.value = smoothstep(16, 7, d);
    const turn = -1.1 + (p - 0.5) * 11 + parallax.x * 0.13 + (reduced ? 0 : Math.sin(time * 0.05) * 0.03), tilt = 1.25 + 0.22 * Math.sin((p - 0.5) * 30) + parallax.y * 0.09, s = Math.sin(tilt);
    const side = smoothstep(0.52, 0.57, p) * (1 - smoothstep(0.625, 0.65, p));
    this.rig.aim([d * s * Math.sin(turn), d * Math.cos(tilt), d * s * Math.cos(turn)], [0, 0, 0], { vfov: 50, hfov: 34, roll: (p - 0.58) * 2.2, shift: [lerp(0, lerp(0.27, 0, portrait), side), lerp(0.04, lerp(0.10, 0.27, portrait), side)] });
  }
}
