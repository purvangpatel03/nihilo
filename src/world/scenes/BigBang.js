import Act from '../Act.js';
import { NOISE, RAY, HASH, BLACKBODY, TOUCH } from '../../lib/glsl.js';
import { BANG_AT } from '../../core/Timeline.js';
import { mulberry32, flow, smoothstep } from '../../lib/math.js';
import { pointShift } from '../point.js';

// II. Let There Be. The expansion drawn as light: a hot interior, a shell torn
// into radial fingers, and sparks that outrun it. The camera does not watch
// from a safe distance: the front sweeps over it, because there is no outside.
export const RIBBON = /* glsl */ `
uniform vec2 uView;
// Expands a segment (two clip-space ends) into a soft quad. corner.x runs along it.
vec4 ribbon(vec4 a, vec4 b, vec2 corner, float px){
  a.w = max(a.w, 0.02); b.w = max(b.w, 0.02);
  vec2 pa = a.xy / a.w * uView, pb = b.xy / b.w * uView, d = pb - pa; float l = length(d);
  d = l > 1e-3 ? d / l : vec2(1.0, 0.0);
  vec2 at = mix(pa, pb, corner.x) + vec2(-d.y, d.x) * corner.y * px + d * (corner.x - 0.5) * px;
  return vec4(at / uView, 0.0, 1.0);
}`;

export default class BigBang extends Act {
  *build() {
    this.k = { uR: { value: 1 }, uAge: { value: 0 }, uHeat: { value: 1 } };
    this.view = { value: this.stage.print.u.uRes.value };
    this.makeVolume(/* glsl */ `
      ${HASH}${NOISE}${RAY}${BLACKBODY}
      uniform float uW, uTime, uR, uAge, uHeat, uShare;
      void main(){
        vec3 rd = rayDir(), light = vec3(0.0); float through = 1.0;
        vec2 h = sphereHit(uEye, rd, uR * 1.3);
        if(h.y > 0.0){
          // The front leaves a hollow behind it. Skip that part of the ray, which
          // is most of it once the camera is inside.
          vec2 e = sphereHit(uEye, rd, uR * 0.40 * max(uAge * 0.95 - 0.30, 0.0)); float a = max(h.x, 0.0), z = h.y; if(e.y > a && e.x <= a) a = e.y;
          int N = int(26.0 * uShare + 0.5); float dt = (z - a) / float(N), t = a + dt * ign(gl_FragCoord.xy, uFrameNo), ds = dt / uR;
          for(int i = 0; i < N; i++, t += dt){
            vec3 q = (uEye + rd * t) / uR; float rho = length(q); vec3 d = q / max(rho, 1e-4);
            // Structure depends mostly on direction, so everything points outward.
            vec4 big = n4(d * 0.44 + 0.13), mid = n4(d * 1.35 + rho * 0.10 - uAge * 0.03);
            float reach = 0.42 + 0.98 * pow(big.b, 1.25) + 0.30 * (mid.b - 0.4), x = rho / reach;
            if(x > 1.0) continue;
            float hollow = smoothstep(uAge * 0.95 - 0.30, uAge * 0.95 + 0.22, x);
            if(hollow < 0.004) continue;
            vec4 fine = n4(vec3(d * 3.6 + rho * 0.55) - uAge * 0.12);
            float dens = smoothstep(1.0, 0.62, x) * hollow * (0.03 + 3.6 * mid.b * mid.b * mid.b * sqrt(mid.b) + 2.0 * fine.b * fine.b * fine.b * fine.b); if(dens < 0.004) continue;
            float k = mix(11.0, 1.15, pow(clamp(x * 0.95 + uAge * 0.62 - (fine.r - 0.35) * 0.5, 0.0, 1.0), 0.62));
            vec3 emit = blackbody(k) * pow(k / 4.0, 2.3) * dens;
            light += through * emit * ds * 13.0; through *= exp(-dens * ds * 9.0); if(through < 0.02) break;
          }
        }
        outColor = vec4(light * uHeat * uW, 0.0);
      }`, this.k);

    const n = Math.round(9000 * this.stage.tier), rand = mulberry32(21), a = new Float32Array(n * 4), b = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const u = rand() * 2 - 1, th = rand() * 6.283, s = Math.sqrt(1 - u * u);
      a.set([s * Math.cos(th), u, s * Math.sin(th), 0.35 + 1.15 * Math.pow(rand(), 1.7)], i * 4);
      b.set([rand(), Math.pow(rand(), 5)], i * 2);
    }
    this.ribbons(n, { aDir: [a, 4], aRand: [b, 2] }, this.makeMaterial(/* glsl */ `
      ${RIBBON}${TOUCH}${NOISE}${BLACKBODY}
      in vec3 position; in vec4 aDir; in vec2 aRand; uniform float uR, uAge, uW, uDpr, uTime; out vec2 vAt; out vec3 vColor;
      vec3 at(float r){ vec3 p = aDir.xyz * r; p += (n4(aDir.xyz * 0.9 + r * 0.012).rga - 0.5) * r * 0.30; return p; }
      void main(){
        float r = uR * aDir.w * 1.35; float len = 0.05 + 0.10 * aRand.x + uAge * 0.06;
        vec4 head = modelViewMatrix * vec4(at(r), 1.0), tail = modelViewMatrix * vec4(at(r * (1.0 - len)), 1.0);
        vAt = vec2(position.x, position.y);
        float d = max(-head.z, 0.3), px = clamp((0.010 + 0.03 * aRand.y) * uView.y / d, 0.55 * uDpr, 3.2 * uDpr);
        gl_Position = ribbon(gravitate(projectionMatrix * tail, 0.2), gravitate(projectionMatrix * head, 0.2), position.xy, px);
        if(head.z > -0.25 || tail.z > -0.25) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
        float k = mix(11.0, 1.9, clamp(uAge * 0.75 + aRand.x * 0.45 + aDir.w * 0.12, 0.0, 1.0));
        vColor = blackbody(k) * (0.10 + 4.0 * aRand.y) * uW * smoothstep(0.02, 0.12, uAge) * smoothstep(1.25, 0.7, uAge + aRand.x * 0.2) * smoothstep(0.3, 3.0, d);
      }`, /* glsl */ `in vec2 vAt; in vec3 vColor; void main(){ float w = 1.0 - vAt.y * vAt.y; outColor = vec4(vColor * w * w * vAt.x * vAt.x, 0.0); }`,
    { ...this.k, uView: this.view, uNoise: this.baked.noise }));
    yield;
  }

  frame({ p, time, parallax, reduced }) {
    const x = p - BANG_AT;
    this.k.uR.value = Math.exp(flow([[0, Math.log(0.02)], [0.003, Math.log(1.0)], [0.010, Math.log(2.7)], [0.022, Math.log(4.8)], [0.034, Math.log(8.5)], [0.046, Math.log(20)], [0.062, Math.log(70)]], x));
    this.k.uAge.value = smoothstep(0, 0.052, x) * 1.05;
    this.k.uHeat.value = 1.0 * (1 - smoothstep(0.046, 0.066, x));
    const shake = reduced ? 0 : 0.10 * Math.exp(-Math.pow((x - 0.004) / 0.012, 2));
    const eye = [Math.sin(time * 41) * shake + parallax.x * 0.7, Math.sin(time * 47) * shake + parallax.y * 0.5, 11];
    this.rig.aim(eye, [0, 0, 0], { vfov: 48, hfov: 40, shift: pointShift(this.stage.size).map((v) => v * (1 - smoothstep(0.03, 0.06, x))), roll: 0.1 + p * 1.4 });
  }
}
