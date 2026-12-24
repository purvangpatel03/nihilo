import Act from '../Act.js';
import { NOISE, RAY, HASH, TOUCH } from '../../lib/glsl.js';
import { RIBBON } from './BigBang.js';
import { mulberry32, smoothstep, flow } from '../../lib/math.js';

// V. First Light. Inside the fog no photon gets far: it is scattered at every
// step. Then electrons settle into atoms and every photon flies free at once.
// What we see is that last surface, at the warm white of 3,000 kelvin, and
// then the same sky as our telescopes map it, with its tiny differences
// amplified. At the end the light stretches to red and out of sight: the
// dark ages begin.
export default class FirstLight extends Act {
  *build() {
    this.k = { uSky: this.baked.sky, uFog: { value: 1 }, uMap: { value: 0 }, uShift: { value: 0 }, uTurn: { value: 0 }, uOut: { value: 0.02 } };
    this.makeVolume(/* glsl */ `
      ${HASH}${NOISE}${RAY}
      uniform samplerCube uSky; uniform float uShare, uW, uTime, uFog, uMap, uShift, uTurn, uOut;
      // The classic sky-map scale, in this film's inks: cold is blue, warm is amber.
      vec3 scale(float t){
        vec3 c = mix(vec3(0.010, 0.018, 0.090), vec3(0.030, 0.105, 0.34), smoothstep(-1.35, -0.70, t));
        c = mix(c, vec3(0.20, 0.40, 0.60), smoothstep(-0.75, -0.25, t)); c = mix(c, vec3(0.86, 0.78, 0.60), smoothstep(-0.28, 0.10, t));
        c = mix(c, vec3(0.92, 0.44, 0.10), smoothstep(0.08, 0.50, t)); c = mix(c, vec3(0.62, 0.095, 0.025), smoothstep(0.45, 0.95, t));
        return mix(c, vec3(0.20, 0.012, 0.012), smoothstep(0.95, 1.6, t));
      }
      void main(){
        vec3 rd = rayDir(), sky = vec3(0.0); float cs = cos(uTurn), sn = sin(uTurn); mat2 R = mat2(cs, -sn, sn, cs);
        // The last-scattering surface is a sphere around the observer. We look at
        // it from the inside, then slip out through it and see it whole.
        vec3 e = uEye * uOut; float r = length(e); vec2 h = sphereHit(e, rd, 1.0);
        for(int side = 0; side < 2; side++){
          float d = side == 0 ? h.y : h.x; if(d <= 0.0 || h.y < h.x) continue;
          vec3 p = normalize(e + rd * d); float facing = abs(dot(p, rd)); vec3 s = p; s.xz = R * s.xz;
          vec4 k = textureLod(uSky, s, side == 1 ? 0.0 : max(0.0, log2(d))); float t = k.r * 1.45;
          // As the eye would have seen it: an almost even glow.
          vec3 glow = vec3(1.0, 0.40, 0.115) * (0.40 + 0.10 * t + 0.08 * k.g);
          // Then the contrast is turned up, about a hundred thousand times.
          vec3 c = mix(glow, scale(t * uMap + 0.12 * (1.0 - uMap)) * 0.58, smoothstep(0.0, 0.30, uMap));
          // Redshift: the whole spectrum slides out of the visible, warm spots last.
          float left = exp(-uShift * (3.6 - 2.2 * smoothstep(-0.6, 1.2, t + k.g * 0.6)));
          c *= left; c = mix(c, vec3(1.0, 0.085, 0.015) * dot(c, vec3(0.5)), clamp(uShift * 1.5, 0.0, 1.0));
          float front = smoothstep(1.0, 1.35, r), rim = pow(1.0 - facing, 3.0);
          if(side == 0) sky = c * mix(1.0, 0.35, front);
          else sky = mix(sky, c * (0.35 + 0.75 * facing), front * smoothstep(0.02, 0.5, d)) + vec3(1.0, 0.55, 0.26) * rim * left * 0.35 * front;
        }
        if(h.y <= 0.0){ float miss = length(cross(e, rd)); sky += vec3(1.0, 0.42, 0.16) * exp(-(miss - 1.0) * 9.0) * 0.16 * exp(-uShift * 1.6); }

        // The fog itself: thick light, thinning in ragged holes.
        vec3 light = vec3(0.0); float through = 1.0, j = ign(gl_FragCoord.xy, uFrameNo);
        if(uFog > 0.002){
          int N = int(18.0 * uShare + 0.5);
          for(int i = 0; i < N; i++){
            float x = (float(i) + j) / float(N), d = 0.3 + 9.0 * x * x, dt = 18.0 * x / float(N) + 0.01;
            vec3 p = uEye + rd * d, q = p * 0.060 + vec3(uTime * 0.003, 0.0, uTime * 0.005); vec4 a = n4(q * 1.5), b = n4(q * 4.1 + (a.rga - 0.5) * 0.5);
            float body = clamp(a.r * 0.8 + b.r * 0.45 - mix(0.95, 0.10, uFog), 0.0, 1.0), dens = body * mix(0.9, 1.5, uFog);
            vec3 c = mix(vec3(1.0, 0.17, 0.025), vec3(1.0, 0.50, 0.19), smoothstep(0.25, 1.0, body * 0.7 + b.b * 0.6));
            light += through * c * dens * (0.06 + 5.2 * pow(b.b, 4.6) * (0.25 + a.b * a.b)) * dt * 1.5; through *= exp(-dens * dt * 0.80);
          }
        }
        outColor = vec4((light * (0.55 + 0.45 * uFog) + sky * through) * uW, 0.0);
      }`, this.k);

    // Photons: sparks that change course while the fog holds, straight lines
    // toward us once it lets go.
    const n = Math.round(1300 * this.stage.tier), rand = mulberry32(38), a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { a.set([(rand() * 2 - 1) * 7, (rand() * 2 - 1) * 4.6, 3 - rand() * 8, rand()], i * 4); const u = rand() * 2 - 1, th = rand() * 6.283, s = Math.sqrt(1 - u * u); b.set([s * Math.cos(th), s * Math.sin(th), u, rand()], i * 4); }
    this.ribbons(n, { aHome: [a, 4], aDir: [b, 4] }, this.makeMaterial(/* glsl */ `
      ${RIBBON}${TOUCH}${HASH}
      in vec3 position; in vec4 aHome, aDir; uniform float uL, uTime, uFog, uW, uDpr; out vec2 vAt; out vec3 vColor;
      vec3 kick(float n){ return normalize(hash33(vec3(n, aDir.w * 9000.0, aHome.w * 7000.0)) * 2.0 - 1.0 + 1e-3); }
      vec3 path(float s){ float n = floor(s), f = s - n; vec3 p = vec3(0.0); for(float i = max(n - 5.0, 0.0); i < n; i++) p += kick(i) * 0.5; return p + kick(n) * f * 0.5; }
      void main(){
        float go = 0.40 + aHome.w * 0.16, since = max(uL - go, 0.0), walk = uTime * 0.55 + uL * 22.0 + aHome.w * 30.0;
        float held = min(walk, walk - since * 22.0); float free = since * since * 420.0;
        vec3 at = aHome.xyz + path(mod(held, 60.0)) * 0.55, dir = normalize(vec3(aHome.xy * 0.10 + aDir.xy * 0.05, 1.0));
        vec4 head = modelViewMatrix * vec4(at + dir * free, 1.0), tail = modelViewMatrix * vec4(aHome.xyz + path(max(mod(held, 60.0) - 0.16, 0.0)) * 0.55 + dir * max(free - 0.05 - free * 0.22, 0.0), 1.0);
        vAt = position.xy; float d = -head.z;
        gl_Position = head.z > -0.2 || tail.z > -0.2 ? vec4(3.0, 3.0, 3.0, 1.0) : ribbon(gravitate(projectionMatrix * tail, 0.3), gravitate(projectionMatrix * head, 0.3), position.xy, clamp(0.007 * uView.y / d, 0.5 * uDpr, 2.0 * uDpr));
        vColor = mix(vec3(1.0, 0.80, 0.55), vec3(1.0, 0.94, 0.84), aDir.w) * (0.35 + 9.0 * pow(aDir.w, 6.0)) * uW * smoothstep(0.05, 0.22, uL) * exp(-free * 0.10) * smoothstep(0.78, 0.60, uL);
      }`, /* glsl */ `in vec2 vAt; in vec3 vColor; void main(){ float w = 1.0 - vAt.y * vAt.y; outColor = vec4(vColor * w * w * vAt.x, 0.0); }`,
    { ...this.k, uView: { value: this.stage.print.u.uRes.value } }));
    yield;
  }

  frame({ l, time, parallax, reduced }) {
    this.k.uFog.value = 1 - smoothstep(0.30, 0.56, l);
    this.k.uMap.value = smoothstep(0.50, 0.63, l) * (1 - smoothstep(0.88, 1.02, l));
    this.k.uShift.value = smoothstep(0.85, 1.18, l) * 2.2;
    this.k.uTurn.value = l * 0.42 + (reduced ? 0 : time * 0.004);
    // uOut turns eye distance into sphere radii: 0.2 is deep inside, 3.6 far outside.
    const out = flow([[0.5, 0.12], [0.62, 0.5], [0.72, 1.05], [0.84, 2.7], [1.1, 3.4]], l), z = 4;
    this.k.uOut.value = out / z;
    const leave = smoothstep(0.66, 0.84, l), { portrait } = this.stage.size;
    this.rig.aim([parallax.x * 0.3, parallax.y * 0.2, z], [parallax.x * 0.5 * (1 - leave), parallax.y * 0.4 * (1 - leave), 0], { vfov: 62 - 14 * smoothstep(0.55, 0.9, l), hfov: 40, roll: 0.10 - l * 0.12, shift: [0.30 * leave * (1 - portrait), (0.10 + 0.16 * portrait) * leave] });
  }
}
