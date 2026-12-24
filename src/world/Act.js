import * as THREE from 'three';
import Rig from '../core/Rig.js';
import { pass, checkUniforms, HEAD } from '../core/Stage.js';

// Base class for the nine worlds. Each owns its camera, an optional raymarched
// volume and an optional particle scene, and is driven only by journey
// progress and a clock, so any moment can be reached from either direction.
export default class Act {
  constructor(world) {
    this.world = world; this.stage = world.stage; this.baked = world.baked; this.sim = world.sim;
    this.rig = new Rig(this.stage);
    this.scene = null; this.volume = null;
    this.weight = { value: 0 }; this.share = { value: 1 }; this.time = { value: 0 }; this.local = { value: 0 };
    this.touch = world.touch;
  }

  get camera() { return this.rig.camera; }

  // Full-screen raymarch pass. Shaders write premultiplied light times uW.
  makeVolume(fragment, uniforms = {}) {
    this.volume = pass(fragment, { ...this.rig.u, uNoise: this.baked.noise, uShare: this.share, uW: this.weight, uTime: this.time, uL: this.local, uTouch: this.touch, ...uniforms }, { blend: 'add', name: this.constructor.name });
    return this.volume;
  }

  // Additive particles or ribbons. `vertex` and `fragment` are GLSL ES 3.00 bodies.
  makeMaterial(vertex, fragment, uniforms = {}, { alphaAdd = false } = {}) {
    const supplied = { ...this.rig.pu, uW: this.weight, uTime: this.time, uL: this.local, uTouch: this.touch, ...uniforms };
    checkUniforms(`${this.constructor.name}-points`, vertex + fragment, supplied);
    return new THREE.RawShaderMaterial({
      name: `${this.constructor.name}-points`, glslVersion: THREE.GLSL3,
      uniforms: supplied,
      vertexShader: `${HEAD}uniform mat4 projectionMatrix, modelViewMatrix, modelMatrix, viewMatrix;\n${vertex}`,
      fragmentShader: `${HEAD}out vec4 outColor;\n${fragment}`,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      ...(alphaAdd ? {} : { blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }),
    });
  }

  add(object) {
    object.frustumCulled = false; object.matrixAutoUpdate = false;
    (this.scene ||= Object.assign(new THREE.Scene(), { matrixWorldAutoUpdate: false })).add(object);
    return object;
  }

  points(attributes, material) {
    const g = new THREE.BufferGeometry();
    for (const [name, [array, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(array, size));
    g.boundingSphere = new THREE.Sphere();
    return this.add(new THREE.Points(g, material));
  }

  // Camera-facing ribbons: one instanced quad per streak.
  ribbons(count, attributes, material) {
    const g = new THREE.InstancedBufferGeometry();
    g.instanceCount = count;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    for (const [name, [array, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.InstancedBufferAttribute(array, size));
    g.boundingSphere = new THREE.Sphere();
    return this.add(new THREE.Mesh(g, material));
  }

  // Subclasses: *build() yields between load steps, frame(ctx) poses one moment.
  *build() {}
  frame() {}
  update(ctx) {
    // While two acts dissolve, they split one budget of samples by visibility.
    this.share.value = 0.25 + 0.75 * ctx.w * ctx.w; this.weight.value = ctx.w; this.time.value = ctx.time; this.local.value = ctx.l;
    this.frame(ctx);
  }
}
