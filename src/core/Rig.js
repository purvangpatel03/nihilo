import * as THREE from 'three';

// One act's camera. The same pose drives both the particle pass (a three.js
// camera) and the raymarched pass (a ray basis), including lens shift, which
// moves the subject in the frame without changing its perspective.
export default class Rig {
  constructor(stage) {
    this.stage = stage;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 4000);
    this.camera.matrixAutoUpdate = false;
    this.eye = { value: new THREE.Vector3() };
    this.cam = { value: new THREE.Matrix3() };
    this.px = { value: 1 };
    this.dpr = { value: 1 };
    this.pixel = { value: 0.001 }; // world size of a gas pixel at distance 1
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3();
    this._up = new THREE.Vector3(); this._m = new THREE.Matrix4();
    this.u = { uEye: this.eye, uCam: this.cam, uFrameNo: stage.frameNo, uJitter: stage.jitter };
    this.pu = { uPx: this.px, uDpr: this.dpr };
  }

  // vfov and hfov are minimum coverages in degrees: the tighter axis wins, so a
  // subject that must fit sideways also fits on a tall phone.
  aim(eye, target, { vfov = 45, hfov = 0, shift = [0, 0], roll = 0, up = [0, 1, 0] } = {}) {
    const { aspect, h, dpr } = this.stage.size, rad = Math.PI / 360;
    const ty = Math.max(Math.tan(vfov * rad), Math.tan(hfov * rad) / aspect), tx = ty * aspect;
    const { _x: x, _y: y, _z: z } = this, c = this.camera;
    this.eye.value.set(eye[0], eye[1], eye[2]);
    z.set(target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]).normalize();
    this._up.set(up[0], up[1], up[2]);
    x.crossVectors(z, this._up).normalize(); y.crossVectors(x, z);
    if (roll) { const cr = Math.cos(roll), sr = Math.sin(roll), xx = x.clone(); x.multiplyScalar(cr).addScaledVector(y, sr); y.multiplyScalar(cr).addScaledVector(xx, -sr); }
    const [sx, sy] = shift, X = x, Y = y, Z = z;
    this.cam.value.set(
      X.x * tx, Y.x * ty, Z.x - X.x * tx * sx - Y.x * ty * sy,
      X.y * tx, Y.y * ty, Z.y - X.y * tx * sx - Y.y * ty * sy,
      X.z * tx, Y.z * ty, Z.z - X.z * tx * sx - Y.z * ty * sy);
    c.matrix.set(X.x, Y.x, -Z.x, eye[0], X.y, Y.y, -Z.y, eye[1], X.z, Y.z, -Z.z, eye[2], 0, 0, 0, 1);
    c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert();
    const n = c.near, f = c.far;
    c.projectionMatrix.set(1 / tx, 0, -sx, 0, 0, 1 / ty, -sy, 0, 0, 0, -(f + n) / (f - n), (-2 * f * n) / (f - n), 0, 0, -1, 0);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.px.value = h / (2 * ty); this.dpr.value = dpr;
    this.pixel.value = (2 * ty) / this.stage.gas.height;
    return this;
  }
}
