import Act from '../Act.js';
import { NOISE, RAY, HASH, TOUCH } from '../../lib/glsl.js';
import { RIBBON } from './BigBang.js';
import { mulberry32, smoothstep, flow } from '../../lib/math.js';

// III. Inflation. Space doubling, about ninety times over. The picture is an
// endless zoom built from octaves: every layer is the same ripple at twice the
// size of the one behind it, and each doubling hands over to the next.
// Quantum ripples really are thought to have been stretched like this, and
// they are the seeds of everything after.
export default class Inflation extends Act {
  *build() {
    this.k = { uZoom: { value: 0 }, uRush: { value: 0 }, uReheat: { value: 0 }, uOpen: { value: 1 } };
    this.makeVolume(/* glsl */ `
      ${HASH}${NOISE}${RAY}
      uniform float uShare, uW, uTime, uZoom, uRush, uReheat, uOpen;
      void main(){
        vec3 rd = rayDir(); vec2 x = rd.xy / max(rd.z * -1.0, 0.05); float rho = length(x);
        float slip = ign(gl_FragCoord.xy, uFrameNo); vec3 col = vec3(0.0); float cloud = 0.0;
        const int L = 6; int K = int(ceil(4.0 * uShare - 0.05)); float each = 1.0 / float(K); float base = floor(uZoom), f = fract(uZoom);
        for(int i = 0; i < L; i++){
          float n = base + float(i), s = exp2(float(i) - f), w = sin(3.14159 * (float(i) + 1.0 - f) / float(L)); w *= w;
          vec3 seed = vec3(hash11(n), hash11(n + 71.0), hash11(n + 143.0));
          float a = hash11(n + 9.0) * 6.283; mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
          float tone = fract(n * 0.381966);
          vec3 tint = mix(vec3(0.16, 0.24, 1.0), vec3(0.58, 0.20, 1.0), smoothstep(0.15, 0.85, tone));
          // Sampling along the radius gives the stretch a direction.
          for(int k = 0; k < K; k++){
            float along = 1.0 - (float(k) + slip) * 0.030 * each * uRush;
            vec2 u = R * x * along * s * 0.17;
            vec4 m = n4(vec3(u, seed.x) + seed.yzx); vec4 q = n4(vec3(u * 2.7 + (m.ra - 0.5) * 0.22, seed.z + 0.3));
            // Two families of tears: long ones, and a finer net between them.
            float tear = exp(-abs(m.r - 0.5) * 62.0) * smoothstep(0.30, 0.75, m.b), net = exp(-abs(q.a - 0.5) * 46.0) * smoothstep(0.38, 0.8, q.b);
            float glow = pow(m.b, 5.0) * q.g;
            col += w * each * (tint * (tear * 2.6 + net * 0.75 + glow * 0.34) + vec3(0.85, 0.92, 1.0) * (tear * tear * 5.0 * q.b * q.b + tear * net * 9.0));
            cloud += w * m.g * q.r * each;
          }
        }
        // The far end of the zoom is where the next doubling comes from.
        col *= mix(1.0, 0.12 + 1.2 * smoothstep(0.02, 0.85, rho), uOpen);
        col += vec3(0.55, 0.60, 1.0) * exp(-rho * 26.0) * 0.9 * uOpen;
        // Reheating: the energy that drove the stretch turns into hot matter.
        float c = clamp(cloud * 1.25, 0.0, 1.4), front = smoothstep(0.55, 0.0, rho - uReheat * 2.6);
        vec3 hot = mix(vec3(1.0, 0.10, 0.015), vec3(1.0, 0.44, 0.13), smoothstep(0.35, 1.05, c)) * (pow(c, 5.0) * 0.75 + dot(col, vec3(0.35)));
        col = mix(col, hot, front * smoothstep(0.0, 0.15, uReheat));
        col += vec3(1.0, 0.42, 0.14) * exp(-abs(rho - uReheat * 2.6) * 7.0) * uReheat * (1.0 - uReheat) * 1.4 * (0.2 + c);
        outColor = vec4(col * uW, 0.0);
      }`, this.k);

    // Test particles at rest in space, carried apart by the space between them.
    const n = Math.round(5200 * this.stage.tier), rand = mulberry32(64), a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const th = rand() * 6.283, r = 0.25 + Math.pow(rand(), 0.7) * 5; a.set([r * Math.cos(th), r * Math.sin(th), rand(), rand()], i * 4); }
    this.ribbons(n, { aSeed: [a, 4] }, this.makeMaterial(/* glsl */ `
      ${RIBBON}${TOUCH}
      in vec3 position; in vec4 aSeed; uniform float uZoom, uRush, uReheat, uW, uDpr; out vec2 vAt; out vec3 vColor;
      void main(){
        float life = fract(aSeed.z + uZoom * 0.22), z = -mix(26.0, 0.4, life * life), back = z - (0.10 + 1.7 * uRush) * (0.3 + life * 2.0);
        vec4 head = modelViewMatrix * vec4(aSeed.xy * 1.6, z, 1.0), tail = modelViewMatrix * vec4(aSeed.xy * 1.6, back, 1.0);
        vAt = position.xy; float px = clamp(0.012 * uView.y / -head.z, 0.5 * uDpr, 2.4 * uDpr);
        gl_Position = ribbon(gravitate(projectionMatrix * tail, 0.3), gravitate(projectionMatrix * head, 0.3), position.xy, px);
        vColor = mix(mix(vec3(0.5, 0.62, 1.0), vec3(0.95, 0.9, 1.0), aSeed.w), vec3(1.0, 0.62, 0.34), uReheat) * smoothstep(0.0, 0.25, life) * smoothstep(1.0, 0.9, life) * (0.25 + 1.5 * pow(aSeed.w, 6.0)) * uW * (1.0 - 0.6 * uReheat);
      }`, /* glsl */ `in vec2 vAt; in vec3 vColor; void main(){ float w = 1.0 - vAt.y * vAt.y; outColor = vec4(vColor * w * w * vAt.x, 0.0); }`,
    { ...this.k, uView: { value: this.stage.print.u.uRes.value } }));
    yield;
  }

  frame({ p, time, parallax, reduced }) {
    this.k.uZoom.value = flow([[0.14, 0], [0.175, 3.2], [0.21, 11], [0.245, 17.5], [0.27, 19.4], [0.30, 20]], p) + (reduced ? 0 : time * 0.10);
    this.k.uRush.value = smoothstep(0.155, 0.20, p) * (1 - smoothstep(0.235, 0.268, p));
    this.k.uReheat.value = smoothstep(0.238, 0.272, p);
    this.k.uOpen.value = 1 - smoothstep(0.24, 0.27, p);
    const sway = reduced ? 0 : 1;
    this.rig.aim([0, 0, 0], [parallax.x * 0.10 + Math.sin(time * 0.21) * 0.02 * sway, parallax.y * 0.08, -1], { vfov: 74 - 10 * this.k.uReheat.value, hfov: 50, roll: p * 5, shift: [0, 0.10] });
  }
}
