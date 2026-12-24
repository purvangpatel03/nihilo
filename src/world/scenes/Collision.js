import * as THREE from 'three';
import Act from '../Act.js';
import { farGalaxies } from '../farGalaxies.js';
import { POINT, SPRITE, TOUCH, RAY } from '../../lib/glsl.js';
import { galaxyPose, pairAt, FRAMES } from '../galaxyPath.js';
import { toHalfArray } from '../../lib/half.js';
import { mulberry32, flow } from '../../lib/math.js';

// VIII. Collisions. The recorded N-body run (sim/merger.js) replayed by scroll.
// Each body is drawn twice: as a sharp star at full resolution, and as a soft
// patch in a small buffer where thousands of them merge into tides of
// starlight. Dust bodies only add optical depth there, so lanes are torn along.
const REPLAY = /* glsl */ `
uniform highp sampler2D uRun; uniform int uFrames; uniform float uFrame;
vec4 body(int i, int k){ int o = i * uFrames + clamp(k, 0, uFrames - 1), w = textureSize(uRun, 0).x; return texelFetch(uRun, ivec2(o % w, o / w), 0); }
// Unpacks (starburst, smoothing length); see pack() in sim/merger.js.
vec2 state(float w){ return vec2(fract(w) / 0.9, floor(w) / 16.0); }
// Catmull-Rom through the recorded positions keeps orbits round between frames.
vec3 replay(int i, out vec2 st){
  int k = int(floor(uFrame)); float t = uFrame - float(k);
  vec4 a = body(i, k-1), b = body(i, k), c = body(i, k+1), d = body(i, k+2);
  st = mix(state(b.w), state(c.w), t);
  vec4 s = 0.5 * (2.0*b + (c-a)*t + (2.0*a-5.0*b+4.0*c-d)*t*t + (3.0*b-a-3.0*c+d)*t*t*t);
  return s.xyz * 0.1;
}`;

export default class Collision extends Act {
  *build() {
    farGalaxies(this);
    const run = this.sim.merger, W = 4096, H = Math.ceil((run.N * run.frames) / W);
    const half = new Uint16Array(W * H * 4); half.set(run.half || toHalfArray(run.data));
    const tex = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
    this.run = run;
    const replay = { uRun: { value: tex }, uFrames: { value: run.frames }, uFrame: (this.at = { value: 0 }) };
    yield;

    const rand = mulberry32(5), info = new Float32Array(run.N * 4);
    for (let i = 0; i < run.N; i++) { info[i * 4] = run.kind[i]; info[i * 4 + 1] = rand(); info[i * 4 + 2] = Math.pow(rand(), 13); info[i * 4 + 3] = rand(); }
    this.haze = this.stage.target(8, 8);
    const hazeMap = { value: this.haze.texture };

    // Pass one: soft light and dust.
    const soft = this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}${REPLAY}
      in vec4 position; out vec4 vColor; uniform float uShrink, uShare;
      void main(){
        vec2 st; vec3 s = replay(gl_VertexID, st); int kind = int(position.x); vec4 mv = modelViewMatrix * vec4(s, 1.0); float dim;
        float size = kind == 3 ? 0.075 : st.y * (kind == 0 ? 0.42 : 0.27) * (0.75 + 0.5 * position.y);
        float want = size * uPx * uShrink / max(-mv.z, 1e-3), px = clamp(want, 2.0, 110.0); dim = (want * want) / (px * px);
        gl_PointSize = px; gl_Position = gravitate(projectionMatrix * mv, 0.16);
        // Every body carries a fixed amount of light, spread over its patch.
        float light = 0.000105 / (size * size) * dim * uShare;
        vec3 c = kind == 3 ? vec3(1.0, 0.70, 0.40) * 2.2 : kind == 0 ? vec3(1.0, 0.70, 0.44) * 1.5 : mix(vec3(0.36, 0.55, 1.0) * 1.25, vec3(1.0, 0.32, 0.46) * 9.0, st.x * st.x);
        vColor = kind == 2 ? vec4(0.0, 0.0, 0.0, light * 11.0) : vec4(c * light, 0.0);
      }`, /* glsl */ `${SPRITE} in vec4 vColor; void main(){ outColor = vColor * softSprite(gl_PointCoord); }`,
    { ...replay, uShrink: (this.shrink = { value: 0.33 }), uShare: { value: 60000 / run.N } }, { alphaAdd: true });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(info, 4)); g.boundingSphere = new THREE.Sphere();
    const cloud = new THREE.Points(g, soft); cloud.frustumCulled = false; cloud.matrixAutoUpdate = false;
    this.hazeScene = new THREE.Scene(); this.hazeScene.add(cloud);

    // Pass two: the soft light, reddened where dust lies in front of it.
    this.makeVolume(/* glsl */ `
      ${RAY} uniform sampler2D uHaze; uniform float uW;
      void main(){
        vec4 h = textureLod(uHaze, vNdc * 0.5 + 0.5, 0.0);
        vec3 pass_ = mix(vec3(0.16), vec3(1.0), exp(-h.a * vec3(0.62, 1.0, 1.55)));
        outColor = vec4(h.rgb * pass_ * uW, 0.0);
      }`, { uHaze: hazeMap });

    // Pass three: resolved stars.
    const sharp = this.makeMaterial(/* glsl */ `
      ${POINT}${TOUCH}${REPLAY}
      in vec4 position; out vec3 vColor; uniform float uTime, uW; uniform sampler2D uHaze;
      void main(){
        vec2 st; vec3 s = replay(gl_VertexID, st); int kind = int(position.x);
        vec4 mv = modelViewMatrix * vec4(s, 1.0), clip = gravitate(projectionMatrix * mv, 0.16); gl_Position = clip; float dim;
        gl_PointSize = pointSize(0.0030 + position.z * 0.012 + st.x * 0.004, -mv.z, 8.0, dim);
        float tau = textureLod(uHaze, clip.xy / clip.w * 0.5 + 0.5, 0.0).a;
        vec3 c = kind == 3 ? vec3(1.0, 0.74, 0.46) : kind == 0 ? vec3(1.0, 0.78, 0.56) : mix(vec3(0.52, 0.69, 1.0), vec3(1.0, 0.62, 0.70), st.x);
        float tw = 0.86 + 0.14 * sin(uTime * (0.6 + position.w) + position.y * 40.0);
        vColor = kind == 2 ? vec3(0.0) : c * dim * tw * (0.16 + position.z * 6.0) * (1.0 + st.x * 5.0) * mix(0.25, 1.0, exp(-tau * 0.8)) * uW;
        if(kind == 2) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`, /* glsl */ `${SPRITE} in vec3 vColor; void main(){ outColor = vec4(vColor * starSprite(gl_PointCoord), 0.0); }`,
    { ...replay, uHaze: hazeMap });
    this.add(new THREE.Points(g, sharp));
    yield;
  }

  prepass(stage) {
    const w = Math.round(stage.size.w * this.shrink.value), h = Math.round(stage.size.h * this.shrink.value);
    if (this.haze.width !== w || this.haze.height !== h) this.haze.setSize(w, h);
    stage.clear(this.haze);
    stage.renderer.render(this.hazeScene, this.camera);
  }

  frame({ p, parallax }) {
    const { frames } = this.run, f = (this.at.value = Math.min(frames - 1.001, Math.max(0, flow(FRAMES, p))));
    const { centre } = pairAt(this.run, f);
    this.shrink.value = this.stage.tier < 1 ? 0.4 : 0.3;
    const pose = galaxyPose(p, { centre, parallax, size: this.stage.size });
    this.rig.aim(pose.eye, pose.target, pose.opts);
  }
}
