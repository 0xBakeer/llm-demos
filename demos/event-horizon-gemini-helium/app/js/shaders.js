// All WebGL2 GLSL ES 3.00 shaders for Event Horizon.
// Every shader declares explicit precision qualifiers for portable WebGL2 execution.

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
precision highp int;

out vec2 vUv;

void main() {
  // Single oversized triangle covering NDC [-1, 1]
  vec2 pos = vec2(
    float((gl_VertexID & 1) << 2) - 1.0,
    float((gl_VertexID & 2) << 1) - 1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const BLACK_HOLE_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uTanHalfFov;
uniform mat4 uViewProj;

uniform float uTime;
uniform float uSpin;
uniform float uDiskTemp;
uniform float uDoppler;
uniform float uJetPower;
uniform float uBurst;
uniform int uPalette;
uniform float uHotSpotAngle;
uniform float uHotSpotRadius;
uniform float uHotSpotIntensity;
uniform float uHdrEncode; // 1.0 for float HDR FBO, <1.0 fallback for RGBA8

const float R_S = 1.0;
const float R_H = 1.0;
const float R_OUT = 11.4;
const float PI = 3.14159265359;
const float TAU = 6.28318530718;

// Fast deterministic hashes (zero texture dependency)
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);

  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);

  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);

  return mix(nxy0, nxy1, u.z);
}

float fbm3(vec3 p) {
  float value = 0.0;
  float amp = 0.5;
  mat3 rot = mat3(
    0.80, -0.60, 0.00,
    0.60,  0.80, 0.00,
    0.00,  0.00, 1.00
  );
  for (int i = 0; i < 4; i++) {
    value += amp * noise3(p);
    p = rot * p * 2.04 + vec3(13.7, -7.3, 5.1);
    amp *= 0.5;
  }
  return value;
}

// Starfield layer sampled on deflected ray direction so background stars form authentic Einstein rings
vec3 starLayer(vec3 dir, float scale, float density, float sizePx, float boost) {
  vec3 p = dir * scale;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  vec3 rnd = hash33(id);
  if (rnd.x < density) return vec3(0.0);

  vec3 offset = (rnd - 0.5) * 0.68;
  float d = length(f - offset);
  float starRadius = sizePx * (0.55 + 0.85 * rnd.y);
  float core = smoothstep(starRadius, starRadius * 0.08, d);
  float halo = exp(-d * d / (starRadius * starRadius * 4.2)) * 0.25;
  float mag = pow(fract(rnd.z * 7.31), 3.0) * boost + 0.06;

  // Realistic O/B/A/F/G/K spectral tints
  float spec = rnd.y;
  vec3 col = mix(vec3(0.68, 0.82, 1.0), vec3(1.0, 0.96, 0.90), smoothstep(0.15, 0.55, spec));
  col = mix(col, vec3(1.0, 0.78, 0.58), smoothstep(0.65, 1.0, spec));
  return col * (core + halo) * mag;
}

// Procedural Milky Way nebula + dark dust rift + multi-scale spectral pinpoint stars
vec3 sampleDeepSpace(vec3 dir) {
  vec3 col = vec3(0.0022, 0.0032, 0.0068);

  // Tilt galactic plane diagonally behind the black hole silhouette
  vec3 gDir = dir;
  float ca = cos(0.49), sa = sin(0.49);
  gDir.yz = mat2(ca, -sa, sa, ca) * gDir.yz;
  float cb = cos(-0.32), sb = sin(-0.32);
  gDir.xz = mat2(cb, -sb, sb, cb) * gDir.xz;

  float band = exp(-gDir.y * gDir.y * 12.5);
  float broadBand = exp(-gDir.y * gDir.y * 3.8);

  float n1 = fbm3(gDir * 3.4 + vec3(1.2, 0.4, -2.1));
  float n2 = fbm3(gDir * 7.6 + vec3(-4.1, 2.3, 1.7) + n1 * 0.85);
  float rift = smoothstep(0.42, 0.76, fbm3(gDir * 5.2 + vec3(2.8, -1.5, 4.2)));

  // Cool outer molecular cloud glow + warm subtle galactic core
  vec3 outerCloud = vec3(0.022, 0.036, 0.068) * broadBand * (0.4 + 0.9 * n1);
  vec3 warmCore = vec3(0.095, 0.066, 0.044) * band * pow(max(0.0, n2), 1.65);
  float coreSpot = pow(max(0.0, dot(normalize(gDir), normalize(vec3(-0.35, 0.04, -0.93)))), 6.0);
  vec3 bulge = vec3(0.14, 0.095, 0.062) * coreSpot * broadBand * (0.65 + 0.55 * n1);
  vec3 ionizedWisps = vec3(0.038, 0.062, 0.115) * band * smoothstep(0.48, 0.82, n2);

  // Subtle magenta/hydrogen-alpha star-forming pockets (restrained, photographic)
  float hAlpha = pow(max(0.0, fbm3(gDir * 9.5 + vec3(5.2, 1.1, -3.4)) - 0.56) * 2.2, 2.2);
  vec3 nebula = (outerCloud + warmCore + bulge + ionizedWisps + vec3(0.065, 0.024, 0.032) * hAlpha * band);

  // Dark galactic dust lane absorption
  float extinction = mix(1.0, 0.24, rift * exp(-gDir.y * gDir.y * 28.0));
  col += nebula * extinction;

  // Crisp multi-scale star layers
  vec3 stars = vec3(0.0);
  stars += starLayer(dir, 58.0, 0.86, 0.095, 1.45);
  stars += starLayer(dir + vec3(1.37, 2.91, 0.73), 112.0, 0.84, 0.082, 1.05);
  stars += starLayer(dir + vec3(-3.12, 0.54, 4.19), 185.0, 0.83, 0.072, 0.72) * (0.55 + 0.75 * broadBand);
  col += stars * mix(1.0, 0.45, rift * exp(-gDir.y * gDir.y * 32.0));

  return col;
}

// Physically inspired accretion palette curves parameterized by temperature t in [0, 1.5+]
vec3 diskPaletteColor(float t) {
  float x = clamp(t, 0.0, 1.6);
  if (uPalette == 1) {
    // Quasar Blue-White
    vec3 c0 = vec3(0.05, 0.10, 0.26);
    vec3 c1 = vec3(0.16, 0.44, 0.88);
    vec3 c2 = vec3(0.54, 0.82, 1.00);
    vec3 c3 = vec3(0.95, 0.98, 1.00);
    vec3 c = mix(c0, c1, smoothstep(0.0, 0.36, x));
    c = mix(c, c2, smoothstep(0.32, 0.72, x));
    c = mix(c, c3, smoothstep(0.68, 1.18, x));
    return c;
  } else if (uPalette == 2) {
    // Crimson Singularity (M87*-inspired relativistic plasma)
    vec3 c0 = vec3(0.16, 0.015, 0.010);
    vec3 c1 = vec3(0.68, 0.10, 0.045);
    vec3 c2 = vec3(1.00, 0.40, 0.14);
    vec3 c3 = vec3(1.00, 0.88, 0.68);
    vec3 c = mix(c0, c1, smoothstep(0.0, 0.38, x));
    c = mix(c, c2, smoothstep(0.34, 0.78, x));
    c = mix(c, c3, smoothstep(0.75, 1.24, x));
    return c;
  }
  // Default: Gargantua Gold
  vec3 c0 = vec3(0.18, 0.038, 0.012);
  vec3 c1 = vec3(0.78, 0.24, 0.048);
  vec3 c2 = vec3(1.00, 0.62, 0.22);
  vec3 c3 = vec3(1.00, 0.93, 0.80);
  vec3 c = mix(c0, c1, smoothstep(0.0, 0.34, x));
  c = mix(c, c2, smoothstep(0.30, 0.72, x));
  c = mix(c, c3, smoothstep(0.68, 1.16, x));
  return c;
}

// Shift chromatic temperature smoothly under relativistic Doppler beaming
vec3 applyDopplerTint(vec3 baseCol, float gFactor) {
  float shift = clamp((gFactor - 1.0) * 1.42, -0.92, 1.15);
  if (shift > 0.0) {
    vec3 blueTarget = uPalette == 2
      ? vec3(1.00, 0.80, 0.50)
      : (uPalette == 1 ? vec3(0.76, 0.78, 1.00) : vec3(0.42, 0.76, 1.00));
    float lum = dot(baseCol, vec3(0.299, 0.587, 0.114));
    vec3 shifted = mix(baseCol, blueTarget * (lum * 1.18 + 0.12), shift * 0.78);
    return shifted;
  } else {
    vec3 redTarget = uPalette == 1
      ? vec3(0.18, 0.36, 0.74)
      : vec3(0.92, 0.18, 0.032);
    float lum = dot(baseCol, vec3(0.299, 0.587, 0.114));
    return mix(baseCol, redTarget * (lum * 1.08 + 0.025), -shift * 0.84);
  }
}

vec4 evaluateDisk(vec3 p, vec3 rayDir, float r, float rIn, float diskHalfH) {
  // Normalized radial coordinate across active accretion disk
  float rn = (r - rIn) / (R_OUT - rIn);
  if (rn < -0.04 || rn > 1.05) return vec4(0.0);

  // Seamless spiral azimuthal coordinates (uses cos/sin in 3D noise to prevent pi seam)
  float phi = atan(p.z, p.x);
  float omega = 1.25 / (pow(r, 1.42) + 0.35);
  float spinShear = mix(2.2, 4.4, uSpin);

  // Clockwise orbit from +Y so left limb approaches camera & blazes blue-white
  float a1 = phi - spinShear * log(max(r, 0.8)) + uTime * omega * 0.52;
  float a2 = phi - (spinShear * 1.9) * log(max(r, 0.8)) + uTime * omega * 0.88;

  vec3 q1 = vec3(cos(a1) * (1.2 + r * 0.22), sin(a1) * (1.2 + r * 0.22), r * 1.45 - uTime * 0.08);
  vec3 q2 = vec3(cos(a2) * (1.9 + r * 0.32), sin(a2) * (1.9 + r * 0.32), r * 2.85 - uTime * 0.14);

  float nBroad = fbm3(q1);
  float nFine = fbm3(q2 + vec3(nBroad * 1.2, -nBroad * 0.7, 0.0));

  // Crisp concentric relativistic plasma ribbons & magneto-rotational shear filaments
  float bands1 = 0.5 + 0.5 * sin(r * 5.8 - nBroad * 5.2 + cos(a1) * 0.85);
  float bands2 = 0.5 + 0.5 * sin(r * 13.5 - nFine * 4.4 + sin(a2) * 0.65);
  float filament = mix(pow(bands1, 1.45), pow(bands2, 1.85), 0.45) * (0.48 + 0.92 * nFine);
  float wispy = smoothstep(0.14, 0.92, nBroad * 0.62 + filament * 0.72);

  // Vertical Gaussian density decay within flared disk slab
  float verticalFade = exp(- (p.y * p.y) / (diskHalfH * diskHalfH * 0.85));

  // Radial envelope: crisp inner plunge glow, rich mid-disk body, soft feathered outer edge
  float innerFade = smoothstep(-0.02, 0.075, rn);
  float innerHot = exp(-max(rn, 0.0) * 6.8);
  float outerFade = 1.0 - smoothstep(0.56, 1.02, rn);
  float density = innerFade * outerFade * verticalFade * (0.20 + 1.15 * wispy + innerHot * 0.85);

  // Subtle trailing shock hot-spot injected whenever a star is tidally shredded
  float hotSpot = 0.0;
  if (uHotSpotIntensity > 0.001) {
    float dAng = atan(sin(phi - uHotSpotAngle), cos(phi - uHotSpotAngle));
    float armCurve = dAng + 1.65 * log(max(r / max(uHotSpotRadius, 1.5), 0.35));
    float spotAng = exp(-armCurve * armCurve * 4.2);
    float spotRad = exp(-pow((r - uHotSpotRadius) / 1.85, 2.0));
    hotSpot = spotAng * spotRad * uHotSpotIntensity * verticalFade;
    density += hotSpot * 0.65;
  }

  if (density < 0.004) return vec4(0.0);

  // Relativistic orbital 3-velocity tangent to disk (approaching on camera-left)
  vec3 vDir = normalize(vec3(p.z, 0.0, -p.x));
  float beta = clamp(sqrt(0.52 * R_S / max(r - 0.52 * R_S, 0.32)), 0.0, 0.68);
  float gamma = inversesqrt(max(1.0 - beta * beta, 0.08));
  float cosTheta = dot(vDir, -rayDir); // >0 when plasma moves toward camera

  float dopplerG = 1.0 / (gamma * (1.0 - beta * cosTheta));
  float gravRedshift = sqrt(max(0.14, 1.0 - 0.90 * R_S / max(r, 1.02)));
  float gEff = mix(1.0, dopplerG, uDoppler) * mix(1.0, gravRedshift, 0.45);

  // Blackbody temperature profile peaks tightly near inner ISCO edge with rich dark dust lane contrast
  float radialTemp = pow(max(0.0, 1.0 - rn), 1.45) * 0.82 + innerHot * 0.46 + filament * 0.26;
  float temp = radialTemp * uDiskTemp * (1.0 + uBurst * 0.24 + hotSpot * 0.52);
  temp *= mix(1.0, dopplerG, uDoppler * 0.36);

  vec3 col = diskPaletteColor(temp);
  // Crisp icy-blue to fiery-crimson Doppler shift
  if (uDoppler > 0.001) {
    col = mix(col, applyDopplerTint(col, dopplerG), uDoppler * 0.90);
  }

  // Hot-spot flare tints incandescent white-blue from shredded stellar core
  if (hotSpot > 0.01) {
    col = mix(col, vec3(0.72, 0.90, 1.0), clamp(hotSpot * 0.58, 0.0, 0.85));
  }

  // Balanced relativistic beaming preserves filament crispness without flat white blowout
  float beaming = pow(clamp(gEff, 0.32, 1.62), mix(0.0, 2.05, uDoppler));
  float emission = (0.34 + temp * 1.05) * beaming * (1.0 + uBurst * 0.35);

  // Keep thin edge glowing cleanly so far-side lensed arch blazes
  float alpha = clamp(density * (0.64 + innerHot * 0.44), 0.0, 0.98);
  return vec4(col * emission * alpha, alpha);
}

// Volumetric inner relativistic polar jet plasma launching softly above the shadow crown
vec3 evaluatePolarJet(vec3 p, float tStep) {
  float ay = abs(p.y);
  if (ay < 1.9 || ay > 22.0) return vec3(0.0);

  float jetBase = uJetPower * (0.20 + 1.48 * uBurst);
  if (jetBase < 0.005) return vec3(0.0);

  float rXZ = length(p.xz);
  float coneR = 0.28 + 0.088 * ay + 0.009 * ay * ay;
  if (rXZ > coneR * 2.6) return vec3(0.0);

  float core = exp(-rXZ * rXZ / (coneR * coneR * 0.34));
  float sheath = exp(-pow((rXZ - coneR * 0.72) / (coneR * 0.38), 2.0)) * 0.45;

  float sgn = sign(p.y);
  float phi = atan(p.z, p.x);
  float helix = 0.5 + 0.5 * sin(phi * 2.0 - sgn * ay * 1.15 + uTime * 3.4);
  float n = fbm3(vec3(cos(phi) * 1.3, ay * 0.62 - uTime * 2.8, sin(phi) * 1.3));

  float rise = smoothstep(1.9, 3.6, ay) * exp(-(ay - 1.9) * 0.13);
  float density = (core * 0.80 + sheath * (0.42 + 0.75 * helix)) * (0.48 + 0.85 * n) * rise * jetBase;

  vec3 jetCol = uPalette == 2
    ? mix(vec3(1.0, 0.42, 0.20), vec3(1.0, 0.82, 0.62), core)
    : mix(vec3(0.24, 0.58, 1.0), vec3(0.84, 0.96, 1.0), core);
  return jetCol * density * tStep * 0.28;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);

  vec3 rd = normalize(
    uCamFwd +
    uCamRight * (ndc.x * aspect * uTanHalfFov) +
    uCamUp * (ndc.y * uTanHalfFov)
  );
  vec3 ro = uCamPos;

  // Frame-jittered tiny initial offset breaks concentric step banding cleanly
  float jitter = hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0);

  vec3 p = ro;
  vec3 v = rd;
  float rIn = mix(2.68, 1.88, uSpin);

  vec3 accum = vec3(0.0);
  float transmit = 1.0;
  bool hitHorizon = false;

  float minR = 1000.0;
  vec3 minRPos = vec3(1.0, 0.0, 0.0);
  float totalDeflection = 0.0;
  vec3 prevDir = v;

  // Conserved Schwarzschild angular momentum scale for exact Binet null-geodesic bending
  vec3 L = cross(p, v);
  float h2 = dot(L, L);

  // Quick escape check for rays pointing away far outside
  float maxDist = max(length(ro) + 22.0, 34.0);
  const int MAX_STEPS = 112;

  for (int i = 0; i < MAX_STEPS; i++) {
    float r = length(p);
    if (r < minR) {
      minR = r;
      minRPos = p;
    }

    if (r <= R_H * 1.005) {
      hitHorizon = true;
      break;
    }
    if (r > maxDist && dot(p, v) > 0.0) {
      break;
    }

    // Adaptive affine step size: ultra-fine near photon sphere & disk plane
    float diskHalfH = mix(0.065, 0.36, smoothstep(rIn, R_OUT, r));
    float planeDist = abs(p.y);
    float dt = clamp(r * 0.072, 0.042, 0.62);
    if (r < 3.6) dt = min(dt, 0.062 + max(r - 1.2, 0.0) * 0.032);
    if (r > rIn - 0.6 && r < R_OUT + 1.2 && planeDist < diskHalfH * 5.0) {
      dt = min(dt, max(0.042, planeDist * 0.42 + diskHalfH * 0.32));
    }
    if (i == 0) dt *= (0.65 + 0.35 * jitter);

    vec3 prevP = p;

    // RK2 midpoint Schwarzschild null geodesic + gentle Kerr frame-dragging twist
    float invR = 1.0 / max(r, 0.1);
    float invR5 = invR * invR * invR * invR * invR;
    vec3 acc1 = -1.5 * R_S * h2 * p * invR5;

    // Subtle gravitomagnetic spin drag (smooth D-shaped Kerr asymmetry with zero ring kinks)
    float invR3 = 1.0 / (r * r * r + 0.85);
    vec3 fd1 = vec3(p.z, 0.0, -p.x) * (uSpin * 0.085 * invR3);

    vec3 pMid = p + v * (0.5 * dt);
    vec3 vMid = normalize(v + (acc1 + fd1) * (0.5 * dt));

    float rMid = length(pMid);
    float invRMid = 1.0 / max(rMid, 0.1);
    float invRMid5 = invRMid * invRMid * invRMid * invRMid * invRMid;
    vec3 acc2 = -1.5 * R_S * h2 * pMid * invRMid5;
    float invRMid3 = 1.0 / (rMid * rMid * rMid + 0.85);
    vec3 fd2 = vec3(pMid.z, 0.0, -pMid.x) * (uSpin * 0.085 * invRMid3);

    v = normalize(v + (acc2 + fd2) * dt);
    p = p + vMid * dt;

    // Track cumulative ray bending for crisp secondary photon ring & light echo
    float dAng = acos(clamp(dot(prevDir, v), -1.0, 1.0));
    totalDeflection += dAng;
    prevDir = v;

    // Sample volumetric polar jet launch glow (bends naturally with curved rays!)
    if (uJetPower > 0.01 && r > 1.05 && r < 18.0 && transmit > 0.03) {
      accum += evaluatePolarJet(pMid, dt) * transmit;
    }

    // Check equatorial disk plane crossing to eliminate banding completely
    float crossed = prevP.y * p.y;
    if (crossed <= 0.0 && transmit > 0.015) {
      float frac = abs(prevP.y) / (abs(prevP.y) + abs(p.y) + 1e-6);
      vec3 pCross = mix(prevP, p, frac);
      float rCross = length(pCross.xz);
      if (rCross > rIn * 0.90 && rCross < R_OUT * 1.03) {
        float hCross = mix(0.065, 0.36, smoothstep(rIn, R_OUT, rCross));
        vec4 dSample = evaluateDisk(pCross, vMid, rCross, rIn, hCross);
        // Grazing-angle optical depth compensation keeps far-side halo silky and blazing
        float slabWeight = clamp(0.13 / max(abs(vMid.y), 0.13), 0.50, 1.55);
        float a = clamp(dSample.a * slabWeight * 0.68, 0.0, 0.94);
        accum += dSample.rgb * slabWeight * 0.72 * transmit;
        transmit *= (1.0 - a);
      }
    } else if (rMid > rIn * 0.92 && rMid < R_OUT * 1.02 && abs(pMid.y) < diskHalfH * 2.1 && transmit > 0.015) {
      vec4 dSample = evaluateDisk(pMid, vMid, rMid, rIn, diskHalfH);
      float stepFactor = clamp(dt * 1.55, 0.0, 1.0);
      float a = clamp(dSample.a * stepFactor * 0.44, 0.0, 0.85);
      accum += dSample.rgb * stepFactor * 0.46 * transmit;
      transmit *= (1.0 - a);
    }

    if (transmit < 0.008) {
      break;
    }
  }

  // Razor-sharp photon ring & secondary lensed light echo hugging the shadow edge
  vec3 ringTint = uPalette == 1
    ? vec3(0.76, 0.92, 1.00)
    : (uPalette == 2 ? vec3(1.00, 0.56, 0.30) : vec3(1.00, 0.86, 0.62));

  if (!hitHorizon) {
    // Escaped rays sample deep space using deflected ray direction -> Einstein rings!
    accum += sampleDeepSpace(v) * transmit;

    // Grazing rays that wound strongly around the photon sphere emit knife-edge ring gleam
    vec2 ringXZ = minRPos.xz;
    vec3 ringVelDir = length(ringXZ) > 0.05 ? normalize(vec3(ringXZ.y, 0.0, -ringXZ.x)) : vec3(0.0, 0.0, 1.0);
    float ringCos = dot(ringVelDir, -rd);
    float windGlow = smoothstep(1.9, 4.4, totalDeflection) * exp(-max(minR - 1.48, 0.0) * 5.2);
    float crispRing = exp(-pow((minR - 1.50) / 0.068, 2.0)) * smoothstep(1.4, 2.9, totalDeflection);
    float dopplerRing = mix(1.0, 0.68 + 0.58 * ringCos, 0.52 * uDoppler);
    accum += ringTint * (windGlow * 0.42 + crispRing * 1.45) * (1.0 + uBurst * 0.48) * dopplerRing * transmit;
  } else {
    // Keep event horizon shadow void-black with only a whisper-thin inner edge anti-alias
    float rim = smoothstep(2.2, 4.0, totalDeflection) * exp(-max(minR - 1.0, 0.0) * 10.0);
    accum += ringTint * rim * 0.07 * transmit;
  }

  // Write exact depth at center plane for captured shadow rays so front 3D stars/grid pass over
  // and back-side stars/grid are cleanly occluded by the black hole shadow.
  if (hitHorizon) {
    float tCenter = max(0.25, dot(-ro, rd) + 0.22);
    vec3 occPos = ro + rd * tCenter;
    vec4 clip = uViewProj * vec4(occPos, 1.0);
    gl_FragDepth = clamp((clip.z / clip.w) * 0.5 + 0.5, 0.0, 1.0);
  } else {
    gl_FragDepth = 1.0;
  }

  fragColor = vec4(accum * uHdrEncode, 1.0);
}
`;

// Bloom threshold extraction shader
export const BLOOM_EXTRACT_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform float uThreshold;
uniform float uHdrDecode;

void main() {
  vec3 c = texture(uSceneTex, vUv).rgb * uHdrDecode;
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = clamp((luma - uThreshold * 0.65) / max(uThreshold * 0.75, 0.01), 0.0, 1.0);
  float contrib = max(luma - uThreshold, 0.0) + soft * soft * uThreshold * 0.28;
  float scale = luma > 0.0001 ? (contrib / luma) : 0.0;
  fragColor = vec4(c * scale / uHdrDecode, 1.0);
}
`;

// Separable Gaussian blur pass (9-tap with linear sampling weights)
export const BLUR_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uDirection; // (1/w, 0) or (0, 1/h)

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDirection * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDirection * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDirection * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDirection * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

// Final HDR composite: bloom blend + subtle lens flare glint + ACES Filmic tone mapping + vignette + grain
export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform float uHdrDecode;
uniform float uExposure;
uniform float uBurst;
uniform float uTime;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 scene = texture(uSceneTex, vUv).rgb * uHdrDecode;
  vec3 b1 = texture(uBloom1, vUv).rgb * uHdrDecode;
  vec3 b2 = texture(uBloom2, vUv).rgb * uHdrDecode;

  vec3 color = scene + b1 * (0.24 + 0.14 * uBurst) + b2 * (0.30 + 0.18 * uBurst);

  // Subtle anamorphic edge vignette
  vec2 centered = vUv - 0.5;
  float vig = 1.0 - dot(centered, centered) * 0.54;
  color *= mix(0.72, 1.0, clamp(vig, 0.0, 1.0));

  color = acesFilm(color * uExposure);
  color = pow(max(color, 0.0), vec3(1.0 / 2.2));

  // Ultra-subtle cinema dither eliminates 8-bit sky banding
  float grain = (hash12(gl_FragCoord.xy + fract(uTime) * 19.7) - 0.5) * 0.008;
  color = clamp(color + grain, 0.0, 1.0);

  fragColor = vec4(color, 1.0);
}
`;

// 3D Warped Spacetime Fabric Grid with Flamm's paraboloid funnel + frame-dragging twist + GW ripples
export const GRID_VERT = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aBasePos; // x, yWeight(unused=0), z
layout(location = 1) in float aKind;   // 0 = cartesian/radial, 1 = deep funnel ring

uniform mat4 uViewProj;
uniform float uTime;
uniform float uSpin;
uniform float uOpacity;
uniform vec4 uWaves[8]; // xy = origin xz, z = age, w = amplitude

out float vRadius;
out float vWaveGlow;
out float vDepthFactor;
out float vKind;

void main() {
  float x = aBasePos.x;
  float z = aBasePos.z;
  float r = length(vec2(x, z));

  // Subtle Kerr frame-dragging swirl near the throat
  float twist = uSpin * 1.15 / (r * r + 1.45);
  float ct = cos(twist);
  float st = sin(twist);
  vec2 pXZ = mat2(ct, -st, st, ct) * vec2(x, z);

  // Smooth deep gravity well funnel dropping elegantly beneath the black hole halo
  float funnel = -10.8 / pow(r * r * 0.32 + 1.02, 0.74);
  float y = -2.85 + funnel;

  // Superpose smooth expanding gravitational wave ripple rings
  float waveDisp = 0.0;
  float waveGlow = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 w = uWaves[i];
    if (w.w <= 0.001) continue;
    float age = w.z;
    float dist = length(pXZ - w.xy);
    float front = age * 4.4;
    float env = exp(-pow((dist - front) / 2.6, 2.0)) * exp(-age * 0.32) * smoothstep(0.0, 0.32, age);
    float osc = sin((dist - front) * 1.85);
    waveDisp += osc * env * w.w * 0.56;
    waveGlow += max(0.0, osc * 0.62 + 0.38) * env * w.w;
  }

  // Taper vertical ripples right inside the throat so lines never fold over
  float throatDamp = smoothstep(1.2, 3.0, r);
  y += waveDisp * throatDamp;

  vRadius = r;
  vWaveGlow = clamp(waveGlow, 0.0, 2.0);
  vDepthFactor = clamp((-y - 2.35) / 8.5, 0.0, 1.0);
  vKind = aKind;

  gl_Position = uViewProj * vec4(pXZ.x, y, pXZ.y, 1.0);
}
`;

export const GRID_FRAG = `#version 300 es
precision highp float;
precision highp int;

in float vRadius;
in float vWaveGlow;
in float vDepthFactor;
in float vKind;

out vec4 fragColor;

uniform float uOpacity;
uniform float uHdrEncode;

void main() {
  // Translucent cyan-teal outer lattice shifting into deep violet inside the funnel
  vec3 outerCol = vec3(0.18, 0.78, 1.00);
  vec3 innerCol = vec3(0.56, 0.34, 1.00);
  vec3 crestCol = vec3(0.84, 0.96, 1.00);

  vec3 col = mix(outerCol, innerCol, smoothstep(0.05, 0.82, vDepthFactor));
  col = mix(col, crestCol, clamp(vWaveGlow * 0.72, 0.0, 0.88));

  float outerFade = 1.0 - smoothstep(16.0, 25.0, vRadius);
  float innerFade = smoothstep(0.95, 1.65, vRadius);
  float ringBoost = mix(1.0, 1.35, vKind);

  float alpha = outerFade * innerFade * uOpacity * (0.20 + 0.30 * vDepthFactor + 0.58 * vWaveGlow) * ringBoost;
  if (alpha < 0.004) discard;

  float hdrBoost = 0.80 + vWaveGlow * 1.55;
  fragColor = vec4(col * alpha * hdrBoost * uHdrEncode, alpha);
}
`;

// 3D Star Core + Corona billboard sprites with tidal spaghettification stretch + lensing deflection
export const STAR_VERT = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aQuad; // [-1, 1] quad

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;

uniform vec3 uStarPos;
uniform vec3 uStretchDir; // unit vector along tidal axis
uniform float uStretch;   // 1.0 = sphere, up to ~8.0 = needle
uniform float uRadius;
uniform vec3 uColor;
uniform float uIntensity;

out vec2 vQuad;
out vec3 vColor;
out float vIntensity;

// Mild analytic Einstein deflection pushes far-side stars smoothly outside the shadow rim
vec3 applyLensingDeflection(vec3 worldPos) {
  vec3 rel = worldPos - uCamPos;
  vec3 toBh = -uCamPos;
  float bhDist = length(toBh);
  vec3 bhDir = toBh / max(bhDist, 0.001);
  float z = dot(rel, bhDir);
  if (z <= bhDist) return worldPos; // in front of black hole

  vec3 perp = rel - bhDir * z;
  float b = length(perp);
  if (b < 0.01) return worldPos;

  float behind = clamp((z - bhDist) / 4.5, 0.0, 1.0);
  float rE = 1.65;
  float bDefl = mix(b, 0.5 * (b + sqrt(b * b + 4.0 * rE * rE)), behind * 0.72);
  vec3 newPerp = perp * (bDefl / b);
  return uCamPos + bhDir * z + newPerp;
}

void main() {
  vec3 center = applyLensingDeflection(uStarPos);

  // Project tidal stretch direction onto billboard plane
  vec2 sProj = vec2(dot(uStretchDir, uCamRight), dot(uStretchDir, uCamUp));
  float sLen = length(sProj);
  vec2 axis = sLen > 0.02 ? sProj / sLen : vec2(1.0, 0.0);
  vec2 ortho = vec2(-axis.y, axis.x);

  float longScale = uRadius * mix(1.0, uStretch, clamp(sLen * 1.15, 0.25, 1.0));
  float shortScale = uRadius / sqrt(max(uStretch * 0.75, 1.0));
  shortScale = max(shortScale, uRadius * 0.42);

  // Soft wide corona envelope around crisp bright stellar core
  vec2 offset = axis * (aQuad.x * longScale * 3.8) + ortho * (aQuad.y * shortScale * 3.8);
  vec3 worldPos = center + uCamRight * offset.x + uCamUp * offset.y;

  vQuad = aQuad;
  vColor = uColor;
  vIntensity = uIntensity;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

export const STAR_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec2 vQuad;
in vec3 vColor;
in float vIntensity;

out vec4 fragColor;

uniform float uHdrEncode;

void main() {
  float r = length(vQuad);
  if (r > 1.0) discard;

  float core = exp(-r * r * 34.0);
  float inner = exp(-r * r * 9.5);
  float halo = exp(-r * 3.6) * (1.0 - r);

  // Subtle 4-point diffraction glint for supergiants / neutron stars
  float glint = exp(-abs(vQuad.y) * 28.0) * exp(-abs(vQuad.x) * 3.2) * 0.24
              + exp(-abs(vQuad.x) * 28.0) * exp(-abs(vQuad.y) * 3.2) * 0.24;

  vec3 col = mix(vColor, vec3(1.0), clamp(core * 0.92 + inner * 0.25, 0.0, 1.0));
  float lum = (core * 2.4 + inner * 0.95 + halo * 0.35 + glint) * vIntensity;
  fragColor = vec4(col * lum * uHdrEncode, clamp(lum, 0.0, 1.0));
}
`;

// GPU Tidal Disruption Plasma Particles & Crystalline Debris (instanced / point sprites)
export const PARTICLE_VERT = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aSize;
layout(location = 3) in float aAlpha;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uViewportHeight;
uniform float uPixelRatio;

out vec3 vColor;
out float vAlpha;

vec3 applyLensingDeflection(vec3 worldPos) {
  vec3 rel = worldPos - uCamPos;
  vec3 toBh = -uCamPos;
  float bhDist = length(toBh);
  vec3 bhDir = toBh / max(bhDist, 0.001);
  float z = dot(rel, bhDir);
  if (z <= bhDist) return worldPos;

  vec3 perp = rel - bhDir * z;
  float b = length(perp);
  if (b < 0.05) return worldPos;

  float behind = clamp((z - bhDist) / 4.2, 0.0, 1.0);
  float rE = 1.48;
  float bDefl = mix(b, 0.5 * (b + sqrt(b * b + 4.0 * rE * rE)), behind * 0.65);
  return uCamPos + bhDir * z + perp * (bDefl / b);
}

void main() {
  if (aAlpha <= 0.004) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vColor = vec3(0.0);
    return;
  }

  vec3 pos = applyLensingDeflection(aPos);
  vec4 clip = uViewProj * vec4(pos, 1.0);
  gl_Position = clip;

  float dist = max(clip.w, 0.5);
  gl_PointSize = clamp((aSize * uViewportHeight * 0.72) / dist, 1.5, 42.0 * uPixelRatio);

  // Fade gently right near event horizon swallow
  float r = length(aPos);
  float swallowFade = smoothstep(0.95, 1.32, r);
  vColor = aColor;
  vAlpha = aAlpha * swallowFade;
}
`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec3 vColor;
in float vAlpha;

out vec4 fragColor;

uniform float uHdrEncode;

void main() {
  if (vAlpha <= 0.004) discard;
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;

  float core = exp(-r2 * 5.2);
  float soft = (1.0 - r2);
  float energy = (core * 1.15 + soft * soft * 0.35) * vAlpha;

  vec3 col = mix(vColor, vec3(1.0), core * 0.42);
  fragColor = vec4(col * energy * uHdrEncode, clamp(energy, 0.0, 1.0));
}
`;

// 3D Helical Magnetic Polar Jet Filaments (surging dramatically on TDE outbursts)
export const JET_VERT = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aParam; // x = height param [0..1], y = side [-1..1]
layout(location = 1) in float aStrand; // strand index [0..5]

uniform mat4 uViewProj;
uniform float uTime;
uniform float uJetPower;
uniform float uBurst;
uniform int uPalette;

out float vH;
out float vSide;
out vec3 vColor;
out float vEnergy;

void main() {
  float h = aParam.x;
  float side = aParam.y;
  float sgn = aStrand < 3.0 ? 1.0 : -1.0;
  float localIdx = mod(aStrand, 3.0);

  float y = sgn * (2.25 + h * 19.5);
  float coneR = 0.34 + h * 1.85 + h * h * 0.95;
  float twist = localIdx * 2.094395 + h * 9.5 - sgn * uTime * 3.1;
  float cx = cos(twist) * coneR;
  float cz = sin(twist) * coneR;

  // Soft wide synchrotron plasma ribbons (subtle when calm, blazing during TDE outbursts)
  float width = (0.34 + h * 0.92) * (0.85 + 0.65 * uBurst);
  vec3 pos = vec3(cx - sin(twist) * width * side, y, cz + cos(twist) * width * side);

  vec3 baseCol = uPalette == 2
    ? mix(vec3(1.0, 0.58, 0.32), vec3(0.95, 0.22, 0.12), h)
    : mix(vec3(0.68, 0.92, 1.0), vec3(0.22, 0.54, 1.0), h);

  vH = h;
  vSide = side;
  vColor = baseCol;
  vEnergy = uJetPower * (0.14 + 1.35 * uBurst);

  gl_Position = uViewProj * vec4(pos, 1.0);
}
`;

export const JET_FRAG = `#version 300 es
precision highp float;
precision highp int;

in float vH;
in float vSide;
in vec3 vColor;
in float vEnergy;

out vec4 fragColor;

uniform float uTime;
uniform float uHdrEncode;

void main() {
  if (vEnergy < 0.005) discard;
  float edge = exp(-vSide * vSide * 2.6);
  float pulse = 0.65 + 0.35 * sin(vH * 14.0 - uTime * 6.8);
  float fade = smoothstep(0.0, 0.18, vH) * (1.0 - smoothstep(0.38, 1.0, vH));
  float alpha = edge * fade * pulse * vEnergy * 0.28;
  fragColor = vec4(vColor * alpha * 1.35 * uHdrEncode, alpha);
}
`;

// Slingshot trajectory preview arc shader
export const TRAJ_VERT = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aAlpha;

uniform mat4 uViewProj;

out vec3 vColor;
out float vAlpha;

void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const TRAJ_FRAG = `#version 300 es
precision highp float;
precision highp int;

in vec3 vColor;
in float vAlpha;

out vec4 fragColor;

uniform float uHdrEncode;

void main() {
  if (vAlpha <= 0.005) discard;
  fragColor = vec4(vColor * vAlpha * 1.5 * uHdrEncode, vAlpha);
}
`;
