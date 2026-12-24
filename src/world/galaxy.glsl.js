// A disc galaxy as a volume: a 2D map of its light and dust, given thickness
// and marched with absorption. Stars behind the dust redden and dim, which is
// what makes the lanes read as depth. Galaxy space: radius 1, disc in y = 0.
export const GALAXY_LIGHT = /* glsl */ `
uniform sampler2D uMap;
uniform float uSpin, uForm, uGain, uDisc, uPixel, uBurst, uShare;
vec4 galaxyMap(vec3 p, float lod){
  float loose = 1.0 - uForm;
  if(loose > 0.001){
    vec4 na = n4(p * 0.55 + 0.1), nb = n4(p * 1.7); vec3 n = vec3(na.r, 0.5, na.a) - 0.5, m = vec3(nb.a, 0.5, nb.r) - 0.5;
    p += (n * 1.5 + m * 0.4) * loose;
    float a = loose * (0.8 / (0.25 + dot(p.xz, p.xz))), c = cos(a), s = sin(a); p.xz = mat2(c, -s, s, c) * p.xz;
  }
  vec2 uv = p.xz / 1.12 * 0.5 + 0.5;
  vec4 m = textureLod(uMap, uv, lod);
  vec2 inside = step(abs(uv - 0.5), vec2(0.5));
  return m * inside.x * inside.y;
}
vec4 galaxyLight(vec3 ro, vec3 rd, float jitter){
  float cs = cos(uSpin), sn = sin(uSpin); mat2 R = mat2(cs, sn, -sn, cs);
  ro.xz = R * ro.xz; rd.xz = R * rd.xz;
  float b = dot(ro, rd), disc = b*b - dot(ro, ro) + 1.21; if(disc < 0.0) return vec4(0.0);
  float ta = max(-b - sqrt(disc), 0.0), tb = -b + sqrt(disc); if(tb < 0.0) return vec4(0.0);
  float puff = 1.0 + (1.0 - uForm) * 5.0, H = 0.34, ry = abs(rd.y) < 2e-3 ? (rd.y < 0.0 ? -2e-3 : 2e-3) : rd.y;
  float h0 = (-H - ro.y) / ry, h1 = (H - ro.y) / ry;
  ta = max(ta, min(h0, h1)); tb = min(tb, max(h0, h1)); if(tb <= ta) return vec4(0.0);
  float tm = clamp(-ro.y / ry, ta, tb);
  vec3 light = vec3(0.0), through = vec3(1.0); int N = int(22.0 * uShare + 0.5);
  for(int i = 0; i < N; i++){
    // Samples crowd toward the mid-plane, where the thin dust and young stars are.
    float s = (float(i) + jitter) / float(N) * 2.0 - 1.0, k = sign(s) * pow(abs(s), 2.6);
    float side = k < 0.0 ? tm - ta : tb - tm, t = tm + k * side;
    float dt = 2.6 * pow(max(abs(s), 0.02), 1.6) * (2.0 / float(N)) * side; // the spacing at this sample
    vec3 p = ro + rd * t; float y = p.y; if(abs(y) > 0.075 * puff && dot(p, p) > 0.16) continue; // nothing glows out here
    float lod = log2(max(t * uPixel * float(textureSize(uMap, 0).x) * 0.45 / max(abs(rd.y), 0.35), 1.0));
    vec4 m = uDisc > 0.5 ? galaxyMap(p, lod) : vec4(0.0);
    float a1 = y / (0.030 * puff), a2 = y / (0.0105 * puff), a3 = y / (0.0085 * puff);
    float thick = exp(-a1 * a1), thin = exp(-a2 * a2), lane = exp(-a3 * a3);
    vec3 q = p * vec3(1.0, 1.35, 1.0); float rb = length(q);
    float bulge = exp(-rb * 14.0) * 15.0 + exp(-rb * 46.0) * 90.0 + (uDisc > 0.5 ? 0.0 : exp(-rb * 7.0) * 2.2);
    bulge *= mix(0.35, 1.0, uForm);
    vec3 emit = vec3(1.0, 0.70, 0.40) * m.g * thick * 6.0 + vec3(0.42, 0.60, 1.0) * m.r * thin * 62.0
              + vec3(1.0, 0.20, 0.30) * m.a * thin * 95.0 + vec3(1.0, 0.74, 0.46) * bulge;
    emit += vec3(1.0, 0.55, 0.72) * uBurst * m.r * thin * 80.0;
    vec3 tau = vec3(0.62, 0.95, 1.45) * m.b * lane * 150.0;
    vec3 atten = exp(-tau * dt);
    light += through * emit * dt * mix(vec3(1.0), atten, 0.5); through *= atten;
  }
  return vec4(light * uGain, 1.0 - dot(through, vec3(0.333)));
}
`;
