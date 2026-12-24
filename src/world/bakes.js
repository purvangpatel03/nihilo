import * as THREE from 'three';
import { pass } from '../core/Stage.js';
import { TILE_NOISE, NOISE, RAY } from '../lib/glsl.js';
import { GALAXY_LIGHT } from './galaxy.glsl.js';

// Everything here is drawn once by the GPU while the doorway is open, so the
// expensive noise never has to run inside a frame of the journey.

// A tileable 3D noise volume, four fields in one texture.
export function* bakeNoise(stage, out) {
  const n = stage.tier < 1 ? 64 : 96;
  const target = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false });
  const t = target.texture;
  t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.generateMipmaps = false;
  const p = pass(/* glsl */ `
    ${TILE_NOISE}
    uniform float uZ; in vec2 vNdc;
    void main(){
      vec3 p = vec3(vNdc * 0.5 + 0.5, uZ);
      float a = 0.0, b = 0.0, c = 0.0, d = 0.0, w = 0.5;
      for(int i = 0; i < 4; i++){
        float f = 4.0 * exp2(float(i));
        a += w * perlin(p * f, f);
        d += w * perlin(p * f * 1.0 + 31.7, f);
        float r = 1.0 - abs(perlin(p * f + 11.3, f)) * 1.35; b += w * r * r;
        w *= 0.5;
      }
      c = (1.0 - worley(p * 4.0, 4.0)) * 0.55 + (1.0 - worley(p * 9.0, 9.0)) * 0.3 + (1.0 - worley(p * 19.0, 19.0)) * 0.15;
      outColor = vec4(a * 0.62 + 0.5, c, b, d * 0.62 + 0.5);
    }`, { uZ: { value: 0 } }, { name: 'bake-noise' });
  for (let z = 0; z < n; z++) {
    p.u.uZ.value = (z + 0.5) / n;
    stage.blit(p, target, z);
    if (z % 24 === 23) yield;
  }
  p.material.dispose();
  out.noise.value = t;
}

// The microwave background as a cube map: one band of noise per multipole
// range, weighted by the measured power spectrum, so the spots have the right
// typical size (about one degree) instead of looking like clouds.
export function* bakeSky(stage, out) {
  const n = stage.tier < 1 ? 512 : 1024;
  const target = new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  target.texture.colorSpace = THREE.NoColorSpace;
  const p = pass(/* glsl */ `
    ${TILE_NOISE}
    uniform int uFace; in vec2 vNdc;
    vec3 dirOf(int f, vec2 s){
      if(f==0) return vec3(1.0,-s.y,-s.x); if(f==1) return vec3(-1.0,-s.y,s.x);
      if(f==2) return vec3(s.x,1.0,s.y);   if(f==3) return vec3(s.x,-1.0,-s.y);
      if(f==4) return vec3(s.x,-s.y,1.0);  return vec3(-s.x,-s.y,-1.0);
    }
    float band(vec3 d, float f){ return perlin(d * f + f * 1.7 + 40.0, 512.0); }
    void main(){
      vec3 d = normalize(dirOf(uFace, vNdc));
      // sqrt of D_l at l ~ 8, 17, 34, 70, 200 (first acoustic peak), 400, 620
      float t = 0.40*band(d,1.3) + 0.40*band(d,2.7) + 0.43*band(d,5.4) + 0.52*band(d,11.0) + 1.0*band(d,29.0) + 0.66*band(d,55.0) + 0.55*band(d,86.0);
      outColor = vec4(t, band(d, 3.0), band(d + 9.0, 1.6), 1.0);
    }`, { uFace: { value: 0 } }, { name: 'bake-sky' });
  for (let f = 0; f < 6; f++) { p.u.uFace.value = f; target.texture.generateMipmaps = f === 5; stage.blit(p, target, f); yield; }
  stage.renderer.setRenderTarget(null);
  p.material.dispose();
  out.sky.value = target.texture;
}

// A spiral galaxy seen from above: r young blue stars, g old disc, b dust, a glowing hydrogen.
const MAP = /* glsl */ `
${TILE_NOISE}
${NOISE}
uniform float uSeed, uPitch, uFloc; in vec2 vNdc;
const float TAU = 6.2831853;
float clusters(vec2 p, float f, float size, float keep, float s){
  vec2 c = floor(p * f), g = fract(p * f); float o = 0.0;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){
    vec3 h = hash33(vec3(c + vec2(x,y), s)); if(h.z > keep) continue;
    vec2 d = vec2(x,y) + h.xy - g; float w = size * (0.35 + 1.3 * fract(h.z * 91.7)); o += exp(-dot(d,d) / (w*w)) * (0.4 + fract(h.z * 57.3));
  }
  return o;
}
void main(){
  vec2 p = vNdc * 1.12; float r0 = length(p);
  vec2 w = vec2(fbm2(vec3(p * 0.42, uSeed)), fbm2(vec3(p * 0.42 + 3.1, uSeed + 0.4))) - 0.5;
  vec2 w2 = vec2(n4(vec3(p * 1.9, uSeed)).r, n4(vec3(p * 1.9, uSeed + 0.5)).a) - 0.5;
  p += w * 0.17 * smoothstep(0.08, 0.6, r0) + w2 * 0.035 * smoothstep(0.05, 0.3, r0);
  float r = length(p), lr = log(max(r, 0.015)), th = atan(p.y, p.x), un = th - lr / uPitch;
  // Coordinates that follow the arms: long features along them, fine across.
  vec3 along = vec3(cos(un), sin(un), lr * 0.55);
  float feather = ridge2(along * vec3(0.62, 0.62, 0.8) + uSeed), grainy = ridge2(vec3(p * 1.35, uSeed * 1.7));
  float clump = fbm2(vec3(p * 1.15, uSeed + 0.21)), fine = n4(vec3(p * 5.3, uSeed)).b;

  float phase = 2.0 * un + (clump - 0.5) * 2.2 * uFloc;
  float arm = exp(2.9 * (cos(phase) - 1.0)), wide = exp(0.9 * (cos(phase + 0.35) - 1.0));
  float spur = exp(3.4 * (cos(phase * 2.0 + 1.1 + (feather - 0.5) * 3.0) - 1.0));
  float inner = smoothstep(0.10, 0.23, r), outer = smoothstep(1.02, 0.62, r + (clump - 0.5) * 0.35);

  float body = arm * 1.15 + spur * 0.16 * smoothstep(0.2, 0.5, r) + wide * 0.10;
  float curds = n4(vec3(p * 2.6, uSeed + 0.37)).g; // billows of young stars along the arm
  float young = body * exp(-r * 1.75) * inner * outer * (0.10 + 2.6 * pow(clump, 2.4) * (0.35 + 1.3 * smoothstep(0.30, 0.75, curds)) + 1.6 * pow(feather, 4.0));
  float knots = clusters(p, 34.0, 0.10, 0.34, uSeed * 77.0) + clusters(p, 71.0, 0.13, 0.40, uSeed * 91.0) * 0.7;
  young += knots * smoothstep(0.16, 0.75, arm * (0.45 + clump)) * exp(-r * 1.5) * inner * outer * 2.6;

  float old = exp(-r * 3.6) * (0.75 + 0.55 * wide) * outer;

  // Dust: a dark lane on the inner edge of each arm, plus branching feathers.
  float lane = exp(7.5 * (cos(phase - 0.78 + (feather - 0.5) * 1.3) - 1.0));
  float web = pow(grainy, 5.0) * 1.7 + pow(feather, 6.0) * 1.2;
  float dust = (lane * (0.35 + 2.4 * pow(grainy, 2.2)) * 2.5 + web * (0.5 + 1.5 * wide)) * smoothstep(0.045, 0.12, r) * exp(-r * 1.15) * outer * (0.35 + 1.3 * fine);

  float hii = clusters(p, 25.0, 0.15, 0.22, uSeed * 53.0) * smoothstep(0.35, 0.9, exp(5.0 * (cos(phase - 0.22) - 1.0)) * (0.5 + clump)) * inner * outer * exp(-r * 0.9);
  outColor = vec4(young, old, dust, hii);
}`;
export function* bakeGalaxyMaps(stage, out) {
  const n = stage.tier < 1 ? 1024 : 2048;
  const make = (seed, pitch, floc) => {
    const target = stage.target(n, n, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    target.texture.anisotropy = 4;
    const p = pass(MAP, { uNoise: out.noise, uSeed: { value: seed }, uPitch: { value: pitch }, uFloc: { value: floc } }, { name: 'bake-galaxy' });
    stage.blit(p, target);
    stage.renderer.setRenderTarget(null);
    p.material.dispose();
    return target.texture;
  };
  out.map.value = make(0.13, 0.335, 1);
  yield;
}

// Portraits of the same galaxy from many angles: the faint background galaxies
// of the last act are small pictures of it, tinted by their redshift.
export function* bakePortraits(stage, out) {
  const tile = stage.tier < 1 ? 128 : 256, grid = 4;
  const target = stage.target(tile * grid, tile * grid, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const u = {
    uNoise: out.noise, uMap: out.map, uFrameNo: { value: 0 }, uJitter: { value: new THREE.Vector2() }, uEye: { value: new THREE.Vector3() }, uCam: { value: new THREE.Matrix3() },
    uSpin: { value: 0 }, uForm: { value: 1 }, uGain: { value: 1 }, uDisc: { value: 1 }, uPixel: { value: 0.004 }, uBurst: { value: 0 }, uShare: { value: 1 },
  };
  const p = pass(/* glsl */ `${NOISE}${RAY}${GALAXY_LIGHT}
    void main(){ vec4 c = galaxyLight(uEye, rayDir(), 0.5); float v = smoothstep(1.0, 0.82, length(vNdc)); outColor = vec4(c.rgb * v, 1.0); }`, u, { name: 'bake-portraits' });
  const r = stage.renderer, eye = u.uEye.value, x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  stage.clear(target);
  for (let i = 0; i < grid * grid; i++) {
    const elliptical = i % 4 === 3, incl = 0.12 + (((i * 7) % 16) / 16) * 1.36, az = i * 2.4;
    eye.set(Math.cos(az) * Math.sin(incl), Math.cos(incl), Math.sin(az) * Math.sin(incl)).multiplyScalar(4.4);
    z.copy(eye).negate().normalize(); x.set(Math.cos(i), 0.2, Math.sin(i)).cross(z).normalize(); y.crossVectors(z, x);
    const f = elliptical ? 0.13 : 0.26;
    u.uCam.value.set(x.x * f, y.x * f, z.x, x.y * f, y.y * f, z.y, x.z * f, y.z * f, z.z);
    u.uDisc.value = elliptical ? 0 : 1; u.uSpin.value = i * 1.7;
    target.viewport.set((i % grid) * tile, Math.floor(i / grid) * tile, tile, tile);
    target.texture.generateMipmaps = i === grid * grid - 1;
    stage.blit(p, target);
    if (i % 4 === 3) yield;
  }
  r.setRenderTarget(null);
  p.material.dispose();
  out.portraits.value = target.texture;
}
