import { POINT, TOUCH } from '../lib/glsl.js';
import { mulberry32 } from '../lib/math.js';

// The rest of the universe: faint, far galaxies behind acts VII and VIII. The
// same seed in both, so the backdrop does not change when one hands over.
export function farGalaxies(act, count = 900) {
  const rand = mulberry32(77), a = new Float32Array(count * 4), b = new Float32Array(count * 4), R = 1500;
  for (let i = 0; i < count; i++) {
    const z = rand() * 2 - 1, th = rand() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    a.set([Math.cos(th) * s * R, z * R, Math.sin(th) * s * R, R * (0.003 + 0.017 * rand() ** 5)], i * 4);
    b.set([Math.floor(rand() * 16), rand() * 6.283, rand(), 0.25 + 0.75 * rand() ** 2], i * 4);
  }
  return act.points({ position: [a, 4], aRand: [b, 4] }, act.makeMaterial(/* glsl */ `
    ${POINT}${TOUCH}
    in vec4 position, aRand; uniform float uW; out vec3 vColor; flat out vec4 vTile;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position.xyz, 1.0); float d = max(-mv.z, 0.01), dim;
      gl_PointSize = pointSize(position.w, d, 60.0, dim); gl_Position = gravitate(projectionMatrix * mv, 0.22);
      vColor = mix(vec3(1.0, 0.58, 0.36), vec3(0.72, 0.84, 1.0), aRand.z * aRand.z) * dim * aRand.w * 1.5 * uW;
      vTile = vec4(mod(aRand.x, 4.0), floor(aRand.x / 4.0), cos(aRand.y), sin(aRand.y));
    }`, /* glsl */ `
    in vec3 vColor; flat in vec4 vTile; uniform sampler2D uPortraits;
    void main(){
      vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; if(r > 1.0) discard;
      p = mat2(vTile.z, -vTile.w, vTile.w, vTile.z) * p;
      outColor = vec4(texture(uPortraits, (vTile.xy + 0.5 + p * 0.98) / 4.0).rgb * vColor * smoothstep(1.0, 0.7, r), 0.0);
    }`, { uPortraits: act.baked.portraits }));
}
