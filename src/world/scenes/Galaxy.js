import * as THREE from 'three';
import Act from '../Act.js';
import { farGalaxies } from '../farGalaxies.js';
import { NOISE, RAY, HASH, POINT, SPRITE, TOUCH } from '../../lib/glsl.js';
import { GALAXY_LIGHT } from '../galaxy.glsl.js';
import { galaxyPose, pairAt, FRAMES } from '../galaxyPath.js';
import { PITCH } from '../../sim/merger.js';
import { mulberry32, smoothstep, flow } from '../../lib/math.js';

// VII. Galaxies. Clumps of gas and young stars fall in along the web, and the
// disorder winds itself into a disc. The body is a raymarched volume with
// dust that really absorbs; the resolved stars are points on top of it.
export default class Galaxy extends Act {
  *build() {
    farGalaxies(this);
    const { baked } = this;
    this.g = { uMap: baked.map, uSpin: { value: 0 }, uForm: { value: 0 }, uGain: { value: 1 }, uDisc: { value: 1 }, uPixel: this.rig.pixel, uBurst: { value: 0 } };
    this.makeVolume(/* glsl */ `
      ${HASH}${NOISE}${RAY}${GALAXY_LIGHT}
      uniform float uW;
      void main(){
        vec4 c = galaxyLight(uEye, rayDir(), ign(gl_FragCoord.xy, uFrameNo));
        outColor = vec4(c.rgb * uW, c.a * uW);
      }`, this.g);

    const n = Math.round(90000 * this.stage.tier), rand = mulberry32(41), a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      let r = 0.1, th = 0;
      const young = rand() < 0.62;
      for (let t = 0; t < 40; t++) {
        r = 0.03 + 1.35 * rand(); th = rand() * Math.PI * 2;
        const phase = 2 * (th - Math.log(r) / PITCH), arm = Math.exp(3.0 * (Math.cos(phase) - 1));
        if (rand() < (r * Math.exp(-r * (young ? 2.2 : 3.2)) / 0.17) * (young ? 0.08 + 0.92 * arm : 0.55 + 0.4 * arm)) break;
      }
      const spread = () => (rand() + rand() + rand() - 1.5);
      a[i * 4] = r; a[i * 4 + 1] = th; a[i * 4 + 2] = spread() * (young ? 0.016 : 0.05); a[i * 4 + 3] = young ? 1 : 0;
      b[i * 4] = Math.pow(rand(), 14); b[i * 4 + 1] = rand(); b[i * 4 + 2] = rand() * 6.283; b[i * 4 + 3] = rand();
    }
    this.points({ position: [a, 4], aRand: [b, 4] }, this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}${NOISE}
      in vec4 position, aRand; uniform float uSpin, uForm, uTime, uW; uniform vec3 uEye; out vec3 vColor;
      void main(){
        float r = position.x, loose = 1.0 - uForm;
        // Before the disc settles, stars arrive from a wide, tumbling cloud.
        float late = smoothstep(0.0, 1.0, clamp((uForm * 1.35 - aRand.y * 0.35), 0.0, 1.0));
        float th = position.y - uSpin + (1.0 - late) * (1.4 / (0.25 + r));
        vec3 p = vec3(cos(th) * r, position.z * (1.0 + 4.0 * (1.0 - late)), sin(th) * r);
        vec3 far = (n4(p * 0.35 + aRand.w * 0.05).rga - 0.5) * vec3(3.6, 2.4, 3.6);
        p = mix(p + far * (0.8 + aRand.y), p, late);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float dim;
        gl_PointSize = pointSize(0.0017 + aRand.x * 0.0075, -mv.z, 7.0, dim);
        gl_Position = gravitate(projectionMatrix * mv, 0.16);
        vec3 old = mix(vec3(1.0, 0.66, 0.38), vec3(1.0, 0.86, 0.66), aRand.w), hot = mix(vec3(0.50, 0.67, 1.0), vec3(0.82, 0.90, 1.0), aRand.w);
        float tw = 0.86 + 0.14 * sin(uTime * (0.6 + aRand.w) + aRand.z);
        vColor = mix(old, hot, position.w) * dim * tw * (0.065 + aRand.x * 5.0) * uW * mix(0.55, 1.0, late) * mix(1.0, smoothstep(1.35, 0.85, r), late) * smoothstep(0.02, 0.25, -mv.z);
      }`, /* glsl */ `${SPRITE} in vec3 vColor; void main(){ outColor = vec4(vColor * starSprite(gl_PointCoord), 0.0); }`,
    { ...this.g, uNoise: baked.noise, uEye: this.rig.eye }));
    yield;
  }

  frame({ p, time, parallax, reduced }) {
    const f = flow(FRAMES, p);
    this.g.uForm.value = smoothstep(0.628, 0.712, p);
    this.g.uSpin.value = (0.750 - Math.min(p, 0.750)) * 7 + (reduced ? 0 : 0.05 * Math.sin(time * 0.12) * (1 - smoothstep(0.715, 0.745, p))) - f * 0.235;
    this.g.uGain.value = 0.62 + 0.38 * this.g.uForm.value;
    // The same camera as act VIII, seen from the drifting core of galaxy A.
    const { core, centre } = pairAt(this.sim.merger, f), pose = galaxyPose(p, { centre, parallax, size: this.stage.size });
    this.rig.aim(pose.eye.map((v, i) => v - core[i]), pose.target.map((v, i) => v - core[i]), pose.opts);
  }
}
