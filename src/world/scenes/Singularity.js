import Act from '../Act.js';
import { NOISE, RAY, HASH, POINT, SPRITE, TOUCH } from '../../lib/glsl.js';
import { mulberry32, smoothstep, flowLog, flow, lerp } from '../../lib/math.js';
import { pointShift } from '../point.js';

// I. The Quantum Dark. A point so heavy that light cannot pass it in a
// straight line. Each view ray is integrated through curved space (the
// Schwarzschild photon equation), so the thin disc of light behind the point
// is lifted over and under it, and a ring forms by itself.
// It is a picture of density, not a claim: no theory yet describes t = 0.
export default class Singularity extends Act {
  *build() {
    this.k = { uCollapse: { value: 1 }, uDisc: { value: 1 }, uCharge: { value: 0 }, uPoint: { value: 1 }, uSpinTime: { value: 0 } };
    this.makeVolume(/* glsl */ `
      ${HASH}${NOISE}${RAY}
      uniform float uW, uTime, uCollapse, uDisc, uCharge, uPoint, uSpinTime;
      // Streaks that shear with radius. Two copies half a period apart hide the reset.
      float streaks(float r, float a){
        float o = 0.0, T = 9.0;
        for(int k = 0; k < 2; k++){
          float ph = fract(uSpinTime / T + float(k) * 0.5), w = 1.0 - abs(2.0 * ph - 1.0);
          float b = a + (ph - 0.5) * T * 2.1 / (r * sqrt(r)) + 1.9 * log(r) + float(k) * 2.4;
          vec3 q = vec3(cos(b) * 0.42, sin(b) * 0.42, r * 0.17 + float(k) * 0.31);
          float broad = n4(q).b, fine = n4(q * vec3(3.1, 3.1, 4.3) + 0.2).b;
          o += w * (broad * 0.62 + fine * 0.5);
        }
        return o;
      }
      void main(){
        vec3 ro = uEye / uCollapse, rd = rayDir(), col = vec3(0.0); float through = 1.0;
        float b = length(cross(ro, rd)); // impact parameter, in Schwarzschild radii
        vec2 hit = sphereHit(ro, rd, 16.0); bool caught = false; vec3 v = rd; float order = 1.0, crossed = 0.0;
        if(hit.y > 0.0 && uDisc > 0.001){
          vec3 p = ro + rd * (max(hit.x, 0.0) + 0.02); vec3 h = cross(p, v); float h2 = dot(h, h);
          for(int i = 0; i < 84; i++){
            float r2 = dot(p, p), r = sqrt(r2);
            if(r < 1.0){ caught = true; break; }
            if(r > 16.1 && dot(p, v) > 0.0) break;
            float dt = clamp(r * 0.085, 0.05, 0.9);
            vec3 q = p; v += -1.5 * h2 * p / (r2 * r2 * r) * dt; p += v * dt;
            if(q.y * p.y < 0.0){
              vec3 c = mix(q, p, q.y / (q.y - p.y)); float rr = length(c.xz);
              crossed += 1.0; if(crossed > 2.5) order = 0.35; // the innermost ring is finer than a pixel
              if(rr > 2.5 && rr < 15.0){
                float s = streaks(rr, atan(c.z, c.x));
                float body = smoothstep(2.5, 3.4, rr) * exp(-(rr - 3.0) * mix(0.30, 0.42, uCharge)) * smoothstep(15.0, 9.0, rr);
                float dens = body * (mix(0.10, 0.03, uCharge) + 2.3 * pow(s, 3.2 + 1.8 * uCharge)); // charging deepens the grain instead of only the glare
                // Light from the side that turns toward us is brighter.
                vec3 dir = normalize(vec3(-c.z, 0.0, c.x)); float beam = 1.0 / (1.0 + 0.52 * inversesqrt(rr / 2.6) * dot(dir, normalize(v)));
                float g = beam * beam * beam;
                vec3 tint = mix(vec3(1.0, 0.90, 0.98), vec3(0.62, 0.44, 1.0), smoothstep(2.6, 5.5, rr)); tint = mix(tint, vec3(0.20, 0.13, 0.62), smoothstep(5.0, 12.0, rr));
                col += through * tint * dens * g * (1.5 + uCharge * 3.0) * uDisc * order;
                through *= exp(-dens * 1.1);
              }
            }
          }
        }
        // Whatever escapes sees a faint, bent weave of possibility behind it all.
        if(!caught){
          vec3 d = normalize(v); float w = n4(d * 0.62 + vec3(0.0, uTime * 0.002, 0.0)).b * n4(d * 1.7 + 0.4).b;
          col += through * vec3(0.16, 0.12, 0.42) * pow(w, 3.0) * 0.22 * uDisc;
        }
        // The point itself.
        float sz = 0.055 + 0.02 * uCharge, bb = b * uCollapse;
        col += uPoint * (vec3(1.0, 0.96, 1.0) * exp(-bb * bb / (sz * sz)) * 26.0 + vec3(0.55, 0.42, 1.0) * 0.05 / (0.03 + bb * bb * 4.0));
        outColor = vec4(col * uW, 0.0);
      }`, this.k);

    // Vacuum fluctuations: pairs that appear, part, and cancel again.
    const n = Math.round(2600 * this.stage.tier), rand = mulberry32(3), a = new Float32Array(n * 2 * 4), b = new Float32Array(n * 2 * 4);
    for (let i = 0; i < n; i++) {
      const u = rand() * 2 - 1, th = rand() * 6.283, r = 3.5 + Math.pow(rand(), 0.6) * 26, s = Math.sqrt(1 - u * u);
      const d = [rand() - 0.5, rand() - 0.5, rand() - 0.5], ph = rand(), sp = 0.10 + rand() * 0.22, m = rand();
      for (let k = 0; k < 2; k++) {
        a.set([r * s * Math.cos(th), r * u * 0.75, r * s * Math.sin(th), ph], (i * 2 + k) * 4);
        b.set([d[0] * (k ? 1 : -1), d[1] * (k ? 1 : -1), d[2] * (k ? 1 : -1), sp + Math.floor(m * 8)], (i * 2 + k) * 4);
      }
    }
    this.points({ position: [a, 4], aPair: [b, 4] }, this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}
      in vec4 position, aPair; uniform vec3 uEye; uniform float uTime, uW, uCollapse, uCharge, uDisc; out vec3 vColor;
      void main(){
        float life = fract(uTime * fract(aPair.w) + position.w), open = sin(life * 3.14159);
        vec3 p = position.xyz + aPair.xyz * open * 0.9;
        // As the point charges, even the vacuum is drawn in.
        float turn = 0.9 * uCharge * uCharge + uTime * 0.012; float c = cos(turn), s = sin(turn); p.xz = mat2(c, -s, s, c) * p.xz;
        p *= mix(1.0, 0.45, uCharge * uCharge) * uCollapse;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float dim;
        gl_PointSize = pointSize(0.020 + 0.05 * step(7.0, aPair.w), -mv.z, 5.0, dim); gl_Position = gravitate(projectionMatrix * mv, 0.5);
        // Nothing shines through the point's own shadow.
        vec3 toward = normalize(p - uEye); float shadow = smoothstep(2.5, 3.4, length(cross(uEye, toward)) / uCollapse);
        vColor = shadow * mix(vec3(0.42, 0.34, 1.0), vec3(0.95, 0.86, 1.0), step(7.0, aPair.w)) * dim * pow(open, 3.0) * (0.35 + 0.9 * uCharge) * uW * smoothstep(0.5, 2.5, -mv.z) * (0.35 + 0.65 * uDisc);
      }`, /* glsl */ `${SPRITE} in vec3 vColor; void main(){ outColor = vec4(vColor * starSprite(gl_PointCoord), 0.0); }`, { ...this.k, uEye: this.rig.eye }));
    yield;
  }

  frame({ p, time, parallax, veil, reduced }) {
    const { k } = this, charge = smoothstep(0.066, 0.106, p), fall = smoothstep(0.1035, 0.1125, p);
    k.uCharge.value = charge;
    k.uCollapse.value = Math.max(0.004, 1 - 0.996 * Math.pow(fall, 1.6));
    k.uDisc.value = Math.max(veil, smoothstep(0.018, 0.046, p)) * (1 - smoothstep(0.85, 1, fall));
    k.uPoint.value = 1 + charge * 2.5 - 3.5 * smoothstep(0.92, 1, fall);
    k.uSpinTime.value = time * 0.9 + 26 * charge * charge;
    // Outside the door the camera is close; stepping in, everything falls away
    // to one point, and the scroll walks back toward it.
    const inside = flowLog([[0, 74], [0.024, 46], [0.05, 19], [0.075, 12.5], [0.106, 9.6]], p), d = Math.exp(lerp(Math.log(inside), Math.log(15.5), veil));
    const tilt = flow([[0, 1.30], [0.06, 1.42], [0.10, 1.16]], p) - veil * 0.02 + parallax.y * 0.10, turn = 0.4 + p * 5 + parallax.x * 0.16 + (reduced ? 0 : time * 0.006);
    const s = Math.sin(tilt), shake = reduced ? 0 : charge * charge * 0.03;
    const eye = [d * s * Math.sin(turn) + Math.sin(time * 31) * shake, d * Math.cos(tilt) + Math.sin(time * 37) * shake, d * s * Math.cos(turn)];
    this.rig.aim(eye, [0, 0, 0], { vfov: 38, hfov: 30, shift: pointShift(this.stage.size), roll: -0.16 + 0.1 * charge });
  }
}
