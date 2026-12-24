import Act from '../Act.js';
import { NOISE, RAY, HASH, POINT, SPRITE, TOUCH } from '../../lib/glsl.js';
import { RIBBON } from './BigBang.js';
import { GALAXY_LIGHT } from '../galaxy.glsl.js';
import { mulberry32, smoothstep, flow, flowLog, lerp } from '../../lib/math.js';
import { pointShift } from '../point.js';

// IX. You Are Here. Out past thousands of galaxies, down into one of them, to
// one arm, one star, and a mote of dust in a shaft of its light: the view
// Voyager 1 had of Earth in 1990. The dot sits where the first point was.
export default class Resolution extends Act {
  *build() {
    const g = this.g = { uMap: this.baked.map, uSpin: { value: 2.2 }, uForm: { value: 1 }, uGain: { value: 1 }, uDisc: { value: 1 }, uPixel: this.rig.pixel, uBurst: { value: 0 } };
    this.k = { uHome: { value: 1 }, uBeam: { value: 0 }, uDot: { value: [0, 0] }, uAspect: { value: 1 } };
    this.makeVolume(/* glsl */ `
      ${HASH}${NOISE}${RAY}${GALAXY_LIGHT}
      uniform float uW, uTime, uHome, uBeam, uAspect; uniform vec2 uDot;
      void main(){
        vec3 light = vec3(0.0);
        if(uHome > 0.001) light += galaxyLight(uEye, rayDir(), ign(gl_FragCoord.xy, uFrameNo)).rgb * uHome;
        if(uBeam > 0.0005){
          // Sunlight scattered in the camera: soft, slanted bands, warm to violet.
          vec2 p = (vNdc - uDot) * vec2(uAspect, 1.0), n = normalize(vec2(1.0, 0.20)); float u = dot(p, n), v = dot(p, vec2(-n.y, n.x));
          float haze = n4(vec3(p * 0.16, uTime * 0.0012)).r, fine = n4(vec3(p * 0.6, uTime * 0.002 + 0.4)).a;
          float reach = smoothstep(-1.7, 1.4, v) * (0.62 + 0.55 * haze) * (0.86 + 0.28 * fine), widen = 1.0 + 0.10 * (1.0 - v);
          vec3 b = vec3(1.0, 0.70, 0.46) * exp(-pow((u - 0.012) / (0.135 * widen), 2.0)) * 1.0;
          b += vec3(0.80, 0.42, 0.36) * exp(-pow((u - 0.30) / (0.10 * widen), 2.0)) * 0.30;
          b += vec3(0.42, 0.40, 0.72) * exp(-pow((u + 0.38) / (0.16 * widen), 2.0)) * 0.26;
          b += vec3(0.46, 0.52, 0.34) * exp(-pow((u - 0.62) / (0.13 * widen), 2.0)) * 0.15;
          b += vec3(0.30, 0.24, 0.40) * exp(-u * u * 0.9) * 0.10;
          light += b * reach * uBeam * 0.30;
        }
        outColor = vec4(light * uW, 0.0);
      }`, { ...g, ...this.k });

    // The deep field: small portraits of galaxies, reddened by their distance.
    const n = Math.round(2600 * this.stage.tier), rand = mulberry32(303), a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const z = -4 - Math.pow(rand(), 0.75) * 330, w = 10 + -z * 0.95; let x, y;
      do { x = (rand() * 2 - 1) * w; y = (rand() * 2 - 1) * w * 0.8; } while (Math.hypot(x, y) < 2.2);
      a.set([x, y, z, (0.45 + 1.7 * Math.pow(rand(), 3)) * (1 + -z * 0.0035)], i * 4); b.set([Math.floor(rand() * 16), rand() * 6.283, rand(), rand()], i * 4);
    }
    this.points({ position: [a, 4], aRand: [b, 4] }, this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}
      in vec4 position, aRand; uniform float uW, uTravel, uHide, uAspect; uniform vec2 uDot; out vec4 vColor; flat out vec4 vTile;
      void main(){
        vec4 mv = vec4(position.xyz + vec3(0.0, 0.0, uTravel), 1.0); mv.z = -mv.z < 0.0 ? 1.0 : mv.z; float d = -mv.z, dim;
        gl_PointSize = pointSize(position.w, d, 150.0, dim); gl_Position = d < 0.2 ? vec4(2.0, 2.0, 2.0, 1.0) : gravitate(projectionMatrix * mv, 0.22);
        float far = smoothstep(20.0, 320.0, d); vec3 tint = mix(mix(vec3(0.88, 0.94, 1.0), vec3(1.0, 0.92, 0.82), aRand.z), vec3(1.0, 0.42, 0.20), far * (0.35 + 0.65 * aRand.w));
        float big = position.w * uPx / d; vColor = vec4(tint * dim * mix(1.05, 0.55, far) * uW * smoothstep(260.0 * uDpr, 110.0 * uDpr, big) * smoothstep(330.0, 250.0, d), 1.0);
        // Nothing far away shines through the disc of the galaxy we fall toward.
        vColor *= smoothstep(uHide * 0.82, uHide * 1.08, length((gl_Position.xy / gl_Position.w - uDot) * vec2(uAspect, 1.0)));
        vTile = vec4(mod(aRand.x, 4.0), floor(aRand.x / 4.0), cos(aRand.y), sin(aRand.y));
      }`, /* glsl */ `
      in vec4 vColor; flat in vec4 vTile; uniform sampler2D uPortraits;
      void main(){
        vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; if(r > 1.0) discard;
        p = mat2(vTile.z, -vTile.w, vTile.w, vTile.z) * p; vec2 uv = (vTile.xy + 0.5 + p * 0.98) / 4.0;
        outColor = vec4(texture(uPortraits, uv).rgb * vColor.rgb * smoothstep(1.0, 0.7, r), 0.0);
      }`, { ...this.k, uPortraits: this.baked.portraits, uTravel: (this.travel = { value: 0 }), uHide: (this.hide = { value: 0 }) }));
    yield;

    // The stars of the arm we fall into: streaks that slow until they are still.
    const m = Math.round(3600 * this.stage.tier), s = new Float32Array(m * 4);
    for (let i = 0; i < m; i++) { const th = rand() * 6.283, r = 0.25 + Math.pow(rand(), 0.6) * 7; s.set([Math.cos(th) * r, Math.sin(th) * r, rand(), rand()], i * 4); }
    this.ribbons(m, { aSeed: [s, 4] }, this.makeMaterial(/* glsl */ `
      ${RIBBON}${TOUCH}
      in vec3 position; in vec4 aSeed; uniform float uFall, uSpeed, uStars, uW, uDpr; out vec2 vAt; out vec4 vColor;
      void main(){
        float z = -mod(aSeed.z * 24.0 - uFall, 24.0) - 0.15, len = 0.001 + uSpeed * 2.6;
        vec4 head = vec4(aSeed.xy, z, 1.0), tail = vec4(aSeed.xy, z - len, 1.0); float d = -z, lum = pow(aSeed.w, 9.0);
        vAt = position.xy; float px = clamp((0.004 + 0.012 * lum) * uView.y / d, 0.9 * uDpr, 2.4 * uDpr);
        gl_Position = ribbon(gravitate(projectionMatrix * tail, 0.2), gravitate(projectionMatrix * head, 0.2), position.xy, px);
        vec3 c = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.78, 0.52), smoothstep(0.55, 0.95, fract(aSeed.w * 13.0)));
        vColor = vec4(c * (0.22 + 5.0 * lum) * uStars * uW * smoothstep(24.0, 13.0, d) * smoothstep(0.15, 0.9, d), uSpeed);
      }`, /* glsl */ `in vec2 vAt; in vec4 vColor; void main(){ float w = 1.0 - vAt.y * vAt.y, e = 1.0 - pow(abs(vAt.x * 2.0 - 1.0), 3.0); outColor = vec4(vColor.rgb * w * w * mix(e, vAt.x, clamp(vColor.a * 20.0, 0.0, 1.0)), 0.0); }`,
    { ...(this.f = { uFall: { value: 0 }, uSpeed: { value: 0 }, uStars: { value: 0 } }), uView: { value: this.stage.print.u.uRes.value } }));

    // Dust in the beam. One of these motes is not like the others.
    const q = 240, d = new Float32Array(q * 4);
    for (let i = 0; i < q; i++) d.set([rand() * 2 - 1, rand(), rand(), rand()], i * 4);
    this.points({ position: [d, 4] }, this.makeMaterial(/* glsl */ `
      uniform float uDpr; in vec4 position; uniform float uTime, uBeam, uW, uAspect, uH; uniform vec2 uDot; out vec4 vColor;
      void main(){
        if(gl_VertexID == 0){
          // Earth: 0.12 of a pixel in the original photograph, a little more here.
          gl_Position = vec4(uDot, 0.0, 1.0); gl_PointSize = 30.0 * uDpr; vColor = vec4(vec3(0.36, 0.62, 1.0) * uW * smoothstep(0.10, 0.75, uBeam), 1.0); return;
        }
        float v = fract(position.y + uTime * 0.0022 * (0.4 + position.z)) * 3.4 - 1.7, u = position.x * 0.30 * (1.2 - v * 0.2) + 0.05 * sin(uTime * 0.05 + position.w * 40.0);
        vec2 n = normalize(vec2(1.0, 0.20)), p = n * u + vec2(-n.y, n.x) * v; gl_Position = vec4(uDot + p / vec2(uAspect, 1.0), 0.0, 1.0);
        gl_PointSize = (1.6 + 3.2 * position.z * position.z) * uDpr;
        float tw = pow(0.5 + 0.5 * sin(uTime * (0.10 + 0.2 * position.w) + position.w * 90.0), 3.0);
        vColor = vec4(vec3(1.0, 0.78, 0.55) * 0.30 * tw * uW * uBeam * exp(-u * u * 34.0) * smoothstep(-1.7, 0.4, v) * smoothstep(0.012, 0.05, length(p)), 0.0);
      }`, /* glsl */ `
      in vec4 vColor;
      void main(){
        vec2 p = (gl_PointCoord - 0.5) * 2.0; float r2 = dot(p, p); if(r2 > 1.0) discard; float g = 1.0 - r2;
        float earth = exp(-r2 * 85.0) * 9.0 + exp(-r2 * 14.0) * 0.34 + g * g * g * 0.06;
        outColor = vec4(vColor.rgb * mix(g * g, earth, vColor.a), 0.0);
      }`, this.k));
    yield;
  }

  frame({ p, time, parallax, reduced }) {
    const { size } = this.stage, shift = pointShift(size), calm = reduced ? 0 : 1;
    this.k.uDot.value = shift; this.k.uAspect.value = size.aspect;
    this.travel.value = flow([[0.876, 0], [0.90, 40], [0.922, 150], [0.94, 262], [0.95, 320]], p);
    this.k.uHome.value = smoothstep(0.892, 0.915, p) * (1 - smoothstep(0.944, 0.956, p));
    // Falling: from far above the disc to a place halfway out, where the Sun is.
    const d = flowLog([[0.88, 60], [0.91, 11], [0.928, 3.2], [0.942, 0.9], [0.954, 0.10], [0.96, 0.05]], p), at = [0.47, 0, 0.16], tilt = lerp(0.72, 1.12, smoothstep(0.92, 0.952, p)), turn = 0.8 + p * 2, s = Math.sin(tilt), near = smoothstep(0.915, 0.945, p);
    const target = at.map((v) => v * near), eye = [target[0] + d * s * Math.sin(turn), d * Math.cos(tilt), target[2] + d * s * Math.cos(turn)];
    this.hide.value = this.k.uHome.value > 0.02 || p > 0.93 ? 2.75 / d : 0;
    this.rig.aim(eye, target, { vfov: 44, hfov: 30, shift, roll: 0.25 - parallax.x * 0.01 });
    // Star field: fast at arrival, then slower than anything before.
    this.f.uFall.value = flow([[0.93, 0], [0.946, 16], [0.962, 40], [0.974, 46], [1, 47]], p) + time * 0.012 * calm;
    this.f.uSpeed.value = reduced ? 0 : smoothstep(0.932, 0.946, p) * (1 - smoothstep(0.950, 0.970, p));
    this.f.uStars.value = smoothstep(0.934, 0.948, p) * (1 - 0.90 * smoothstep(0.958, 0.978, p));
    this.k.uBeam.value = smoothstep(0.958, 0.984, p);
  }
}
