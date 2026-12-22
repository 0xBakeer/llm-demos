// All WebGL2 GLSL ES 3.00 shaders for Ferrofluid Sculptor.
// Every shader declares explicit precision qualifiers.

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
precision highp int;

out vec2 vUv;

void main() {
  // Fullscreen triangle (3 vertices, no VBO required)
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const RAYMARCH_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uPhase;
uniform vec3 uCamPos;
uniform mat3 uCamBasis;      // columns: right, up, forward
uniform float uTanHalfFov;
uniform mat4 uViewProj;

// Mode & material parameters
uniform vec3 uModeWeights;   // x: Rosensweig Crown, y: Spiral Vortex, z: Crystalline Lattice
uniform float uZeroG;        // 0..1 levitation blend
uniform int uMaterial;       // 0: Obsidian Mercury, 1: Iridescent Bismuth, 2: Molten Gold, 3: Plasma Cobalt
uniform float uStrength;     // Effective field strength (includes surge boost)
uniform float uSharpness;    // 0..1 spike sharpness
uniform float uPulseSpeed;
uniform float uSurge;        // 0..1 instantaneous EM surge energy
uniform float uBoundTop;     // Dynamic cylinder top bound for orbs / Zero-G

// Interactive cursor probe (xyz = world pos, w = active weight 0..1)
uniform vec4 uProbe;
uniform float uProbePress;   // 0..1 extra pull while dragging over dish

// Persistent floating neodymium orbs
uniform int uOrbCount;
uniform vec4 uOrbPos[8];     // xyz = pos, w = radius
uniform vec4 uOrbPol[8];     // x = polarity (+1 N, -1 S), y = spawn weight 0..1

// Precomputed opposite-polarity catenary bridges (x = idxA, y = idxB, z = weight, w = sag)
uniform int uBridgeCount;
uniform vec4 uBridges[6];

// Orbiting / pinching-off levitating chrome droplets (xyz = pos, w = radius)
uniform int uDropCount;
uniform vec4 uDrops[10];

// Capillary ripple ring buffer (x, z, startTime, strength)
uniform vec4 uRipples[10];

// Constants
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float R_POOL = 2.12;
const float R_DISH_INNER = 2.14;
const float R_DISH_OUTER = 2.68;
const float Y_FLOOR = -0.34;
const float Y_DISH_RIM = 0.14;
const int MAX_STEPS = 160;
const int MAX_REFL_STEPS = 32;
const int MAX_SHADOW_STEPS = 16;

// ---- Fast Math & SDF Primitives ----

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(k, 1e-5);
  return min(a, b) - h * h * k * 0.25;
}

float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float sdTaperedCapsule(vec3 p, vec3 a, vec3 b, float ra, float rb, float waist) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float lenSq = max(dot(ba, ba), 1e-6);
  float h = clamp(dot(pa, ba) / lenSq, 0.0, 1.0);
  // Surface-tension neck thinning in the middle of the bridge
  float r = mix(ra, rb, h) * (1.0 - waist * sin(h * PI));
  return length(pa - ba * h) - r;
}

// Compute horizontal magnetic tilt pull vector for pool spikes leaning toward probe & orbs
vec2 evalMagneticPull(vec2 xz) {
  vec2 pull = vec2(0.0);
  if (uProbe.w > 0.005) {
    vec2 d = uProbe.xz - xz;
    float distSq = dot(d, d);
    float w = uProbe.w * (0.55 + 0.55 * uProbePress) * exp(-distSq * 2.15);
    pull += d * w * 0.92;
  }
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    vec4 ob = uOrbPos[i];
    float ow = uOrbPol[i].y;
    vec2 d = ob.xz - xz;
    float distSq = dot(d, d);
    float hAtten = 1.0 / (0.35 + max(ob.y, 0.0) * 0.65);
    float w = ow * hAtten * exp(-distSq * 1.9);
    pull += d * w * 0.85;
  }
  float pm = length(pull);
  if (pm > 0.68) {
    pull *= 0.68 / pm;
  }
  return pull;
}

// Analytic capillary ripples from pointer glides, orb splashes, and EM surge
float evalRipples(vec2 xz) {
  float sum = 0.0;
  for (int i = 0; i < 10; i++) {
    vec4 rp = uRipples[i];
    if (rp.w <= 0.001) continue;
    float age = uTime - rp.z;
    if (age < 0.0 || age > 4.2) continue;
    float d = length(xz - rp.xy);
    float front = age * 1.95;
    float env = exp(-abs(d - front) * 3.1) * exp(-age * 1.15);
    sum += sin((d - front) * 18.5) * env * rp.w;
  }
  return sum;
}

// Mode 0: Rosensweig Crown hexagonal spike lattice
float evalRosensweig(vec2 q, float r, float str, float sharp) {
  float ang = uPhase * 0.042;
  vec2 qr = rot2(ang) * q;
  float freq = mix(10.6, 15.2, sharp);

  vec2 k1 = vec2(1.0, 0.0) * freq;
  vec2 k2 = vec2(0.5, 0.8660254) * freq;
  vec2 k3 = vec2(-0.5, 0.8660254) * freq;

  // Gentle organic harmonic breathing across the hexagonal lattice
  float c1 = cos(dot(qr, k1) + 0.12 * sin(uPhase * 0.85 + r * 2.2));
  float c2 = cos(dot(qr, k2) - 0.12 * cos(uPhase * 0.72 + r * 2.0));
  float c3 = cos(dot(qr, k3) + 0.10 * sin(uPhase * 0.94 - r * 1.9));

  // Normalize hex lattice cleanly into [0, 1] with exact triangular troughs at 0
  float hex = clamp((c1 + c2 + c3 + 1.5) / 4.5, 0.0, 1.0);
  // Subtle concentric crown modulation
  float ring1 = 0.74 + 0.26 * cos(r * 4.8 - uPhase * 1.32);
  float ring2 = 0.86 + 0.14 * cos(r * 9.8 - uPhase * 1.95 + uSurge * 3.8);
  float radialEnv = smoothstep(R_POOL * 0.98, R_POOL * 0.24, r);
  float centralLift = exp(-r * r * 0.56);

  // Smooth C^inf needle spikes with naturally rounded glossy apexes (zero flat caps!)
  float spikeExp = mix(2.0, 4.4, sharp);
  float spikes = pow(max(hex, 0.0001), spikeExp);
  // Slight hyperbolic dome rounding at very peak keeps specular glints crisp
  spikes = spikes / (1.0 + 0.08 * spikes);

  // Tall sculptural central dipole crown peak right at r = 0
  float centerSpike = exp(-r * r * 20.0) * 0.24;

  float baseDome = (0.03 + 0.11 * str) * exp(-r * r * 0.48);
  return baseDome + (spikes * (0.58 * ring1 * ring2 + 0.24 * centralLift) + centerSpike) * radialEnv * str;
}

// Mode 1: Spiral Vortex rotating multipole stator ridges
float evalSpiral(vec2 q, float r, float str, float sharp) {
  float theta = atan(q.y, q.x);
  float twist = theta + 2.35 * log(r + 0.38) - uPhase * 1.08;

  // 6 sweeping logarithmic helical ridges
  float armsRaw = 0.5 + 0.5 * cos(twist * 6.0);
  float arms = pow(max(armsRaw, 0.0001), mix(1.5, 3.0, sharp));

  // Smooth Rosensweig teeth riding outward along the spiral walls
  float teethRaw = 0.5 + 0.5 * cos(r * 12.2 - uPhase * 2.15 + sin(twist * 6.0) * 0.48);
  float teeth = pow(max(teethRaw, 0.0001), mix(1.15, 2.35, sharp));

  // Clean swirling eye encircled by a smooth sculpted collar
  float eyeDip = -0.09 * exp(-r * r * 12.0);
  float collar = exp(-pow(r - 0.46, 2.0) * 14.0) * (0.24 + 0.15 * pow(max(0.5 + 0.5 * cos(twist * 6.0), 0.0001), 1.8));
  float outerEnv = smoothstep(R_POOL * 0.99, R_POOL * 0.55, r);
  float fade = exp(-r * r * 0.20) * outerEnv * smoothstep(0.06, 0.26, r);

  float h = eyeDip + (collar + arms * (0.38 + 0.62 * teeth) * 0.56) * fade * str;
  return h;
}

// Mode 2: Crystalline Lattice standing-wave geometric chrome pyramids (C^inf continuous!)
float evalCrystal(vec2 q, float r, float str, float sharp) {
  vec2 qr = rot2(uPhase * 0.065) * q;
  float freq = mix(6.4, 8.8, sharp);
  vec2 u = qr * freq;

  // Continuous acoustic checkerboard interference beat (ZERO discrete floor() seam lines!)
  float beat = 0.72 + 0.28 * sin(uPhase * 1.45) * cos(u.x * 0.5) * cos(u.y * 0.5);

  // Smooth Chebyshev pyramid (lp-norm p=6 smooths the diagonal ridge while keeping crisp facets!)
  vec2 s = abs(sin(u * 0.5));
  float sMax = pow(max(pow(s.x, 6.0) + pow(s.y, 6.0), 1e-6), 1.0 / 6.0);
  float pyr = clamp(1.0 - sMax, 0.0, 1.0);
  float ortho = clamp(0.5 + 0.5 * (cos(u.x) * cos(u.y)), 0.0, 1.0);

  float shape = mix(pow(max(ortho, 0.0001), mix(1.6, 3.0, sharp)),
                    pow(max(pyr, 0.0001), mix(1.25, 2.25, sharp)),
                    0.76);
  float env = smoothstep(R_POOL * 0.99, R_POOL * 0.40, r) * (0.68 + 0.32 * exp(-r * r * 0.25));

  return shape * beat * 0.62 * env * str;
}

// Combined heightfield for dish pool mode
float evalPoolHeight(vec3 p) {
  float r = length(p.xz);
  float str = uStrength;
  float sharp = uSharpness;

  // Tilt spikes smoothly in 3D toward cursor probe & nearby orbs
  vec2 pull = evalMagneticPull(p.xz);
  vec2 q = p.xz - pull * clamp(p.y * 0.52, 0.0, 0.54);
  float rq = length(q);

  float h = 0.0;
  if (uModeWeights.x > 0.002) {
    h += uModeWeights.x * evalRosensweig(q, rq, str, sharp);
  }
  if (uModeWeights.y > 0.002) {
    h += uModeWeights.y * evalSpiral(q, rq, str, sharp);
  }
  if (uModeWeights.z > 0.002) {
    h += uModeWeights.z * evalCrystal(q, rq, str, sharp);
  }

  // Interactive cursor probe magnetic crown pull (smooth rounded spire apex, zero flat plateau!)
  if (uProbe.w > 0.005) {
    vec2 dpVec = p.xz - uProbe.xz;
    float dp = length(dpVec);
    float pAng = atan(dpVec.y, dpVec.x);
    float boost = 1.0 + 0.35 * uProbePress;
    float peakCap = max(uProbe.y - 0.14, 0.32);
    float rawPull = (0.44 + 0.24 * str) * boost * exp(-dp * dp * 4.8);
    float pullSpire = -smin(-rawPull, 0.0, 0.01);
    pullSpire = smin(pullSpire, peakCap, 0.16);
    // Crown ring of 7 crisp tilted satellite spikes surrounding cursor pole
    float crownAng = pow(max(0.5 + 0.5 * cos(pAng * 7.0 - uPhase * 1.15), 0.0001), mix(2.0, 3.8, sharp));
    float crownRing = exp(-pow(dp - 0.28, 2.0) * 20.0) * crownAng * (0.24 + 0.14 * str) * boost;
    h += uProbe.w * (pullSpire + crownRing);
  }

  // Ripple capillary waves + EM Surge concentric shockwave
  float rip = evalRipples(p.xz);
  h += rip * 0.11 * smoothstep(R_POOL * 0.99, R_POOL * 0.72, r);

  // Subtle ambient capillary shimmer so flat troughs feel liquid
  float shimmer = 0.004 * sin(p.x * 16.0 + uPhase * 1.8) * cos(p.z * 16.0 - uPhase * 1.4);
  h += shimmer * (0.4 + 0.6 * uSurge) * smoothstep(R_POOL, 0.4, r);

  // Containment meniscus hugging the brushed titanium basin wall
  float edgeT = clamp(r / R_POOL, 0.0, 1.04);
  float meniscus = 0.042 * smoothstep(0.84, 0.99, edgeT) * (1.0 - smoothstep(0.992, 1.015, edgeT));
  float dropOff = -0.22 * smoothstep(0.975, 1.03, edgeT);

  // Shrink/drain pool smoothly when morphing into Zero-G Levitation
  float drain = mix(1.0, 0.0, smoothstep(0.0, 0.85, uZeroG));
  return (h + meniscus) * drain + dropOff - uZeroG * 0.18;
}

// 3D Zero-G Levitating ferrofluid sphere with smooth C^inf Gaussian-axis radial Rosensweig spikes!
float sdZeroGBlob(vec3 p) {
  float bob = 0.055 * sin(uPhase * 1.05);
  vec3 center = vec3(0.0, mix(-0.36, 1.06 + bob, smoothstep(0.0, 1.0, uZeroG)), 0.0);
  vec3 d = p - center;
  float r = length(d);
  float baseR = mix(0.18, 0.54 + 0.025 * sin(uPhase * 1.3), uZeroG);

  // Bounding short-circuit far from hovering sphere
  if (r > baseR + 1.15) {
    return r - (baseR + 0.72);
  }

  vec3 n = d / max(r, 1e-5);
  // Rotate gently around dual harmonic axes
  n.xz = rot2(uPhase * 0.24) * n.xz;
  n.xy = rot2(sin(uPhase * 0.18) * 0.30) * n.xy;

  // Narrow exponential Gaussian peaks summed smoothly -> ZERO Voronoi petal seams!
  // 6 golden-ratio icosahedral axes = 12 primary razor-sharp antipodal spikes
  float kp = mix(18.0, 38.0, uSharpness);
  const float invIco = 0.5257311;
  const float phiIco = 0.8506508;
  float pSum = 0.0;
  pSum += exp(-kp * (1.0 - abs(dot(n, vec3(0.0, invIco, phiIco)))));
  pSum += exp(-kp * (1.0 - abs(dot(n, vec3(0.0, -invIco, phiIco)))));
  pSum += exp(-kp * (1.0 - abs(dot(n, vec3(invIco, phiIco, 0.0)))));
  pSum += exp(-kp * (1.0 - abs(dot(n, vec3(-invIco, phiIco, 0.0)))));
  pSum += exp(-kp * (1.0 - abs(dot(n, vec3(phiIco, 0.0, invIco)))));
  pSum += exp(-kp * (1.0 - abs(dot(n, vec3(phiIco, 0.0, -invIco)))));

  // 3 cubic axes + 4 diagonal axes = 14 crisp secondary spikes (26-spike crystalline ferrofluid orb!)
  float ks = kp * 1.25;
  float sSum = 0.0;
  sSum += exp(-ks * (1.0 - abs(n.x)));
  sSum += exp(-ks * (1.0 - abs(n.y)));
  sSum += exp(-ks * (1.0 - abs(n.z)));
  sSum += exp(-ks * (1.0 - abs(dot(n, vec3(0.5773503, 0.5773503, 0.5773503)))));
  sSum += exp(-ks * (1.0 - abs(dot(n, vec3(-0.5773503, 0.5773503, 0.5773503)))));
  sSum += exp(-ks * (1.0 - abs(dot(n, vec3(0.5773503, -0.5773503, 0.5773503)))));
  sSum += exp(-ks * (1.0 - abs(dot(n, vec3(-0.5773503, -0.5773503, 0.5773503)))));

  // Directional magnetic spikes leaning toward cursor probe & floating orbs
  float extPull = 0.0;
  vec3 nw = d / max(r, 1e-5);
  if (uProbe.w > 0.005) {
    vec3 pd = uProbe.xyz - center;
    float pLen = max(length(pd), 1e-4);
    float al = max(dot(nw, pd / pLen), 0.0);
    extPull += uProbe.w * (0.28 + 0.18 * uProbePress) * exp(-10.0 * (1.0 - al));
  }
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    vec3 od = uOrbPos[i].xyz - center;
    float oLen = max(length(od), 1e-4);
    float al = max(dot(nw, od / oLen), 0.0);
    extPull += uOrbPol[i].y * 0.28 * exp(-12.0 * (1.0 - al));
  }

  float breathe = 0.88 + 0.12 * sin(uPhase * 2.0 + pSum * 2.2) + uSurge * 0.34;
  float disp = (pSum * 0.50 + sSum * 0.30) * uStrength * breathe + extPull * uStrength;

  // Conservative radial Lipschitz factor so steep needle cones never tear
  return (r - (baseR + disp)) * mix(0.34, 0.17, uSharpness);
}

// Unified Ferrofluid SDF (pool + Zero-G blob + orb spires + opposite-polarity catenary bridges + droplets)
float mapFluid(vec3 p) {
  float dFluid = 100.0;

  // 1. Dish Pool heightfield (when not fully drained into Zero-G)
  if (uZeroG < 0.94) {
    float r = length(p.xz);
    float h = evalPoolHeight(p);
    // Conservative uniform Lipschitz scale inside the spike height band so tall horizontal rays never overshoot!
    float spikeCeiling = 0.65 + 0.68 * uStrength + uProbe.w * 0.65;
    float dy = p.y - h;
    float lip = mix(0.28, 0.145, uSharpness);
    if (p.y > spikeCeiling) {
      lip = 0.55;
    }
    float dPool = dy * lip;
    // Clip cleanly inside the dish basin wall
    float dClip = r - (R_POOL + 0.02);
    dFluid = max(dPool, dClip);
  }

  // 2. Zero-G Levitating spiked sphere (smooth smin morph during transition!)
  if (uZeroG > 0.005) {
    float dZero = sdZeroGBlob(p);
    if (uZeroG >= 0.94) {
      dFluid = dZero;
    } else {
      dFluid = smin(dFluid, dZero, 0.34);
    }
  }

  // 3. Towering spires reaching from pool / Zero-G core toward floating magnet orbs
  vec3 zeroCenter = vec3(0.0, 1.04 + 0.055 * sin(uPhase * 1.05), 0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    vec4 ob = uOrbPos[i];
    float ow = uOrbPol[i].y;
    if (ow <= 0.005) continue;
    vec3 basePt = mix(vec3(ob.x, -0.04, ob.z), zeroCenter, smoothstep(0.25, 0.85, uZeroG));
    vec3 toBase = basePt - ob.xyz;
    float tbLen = max(length(toBase), 1e-4);
    // Stop liquid crown just shy of the neodymium orb shell (magnetic air gap!)
    vec3 tipPt = ob.xyz + (toBase / tbLen) * (ob.w + 0.095);
    float rBase = mix(0.29 * ow, 0.17 * ow, uZeroG) * (0.85 + 0.22 * uStrength);
    float rTip = 0.052 * ow * (0.9 + 0.18 * uStrength);
    float dSpire = sdTaperedCapsule(p, basePt, tipPt, rBase, rTip, 0.42);
    dFluid = smin(dFluid, dSpire, 0.24 * ow);
  }

  // 4. Opposite-polarity smooth 5-segment quadratic Bezier catenary bridges (ZERO V-elbow kink!)
  for (int i = 0; i < 6; i++) {
    if (i >= uBridgeCount) break;
    vec4 br = uBridges[i];
    int ia = int(br.x + 0.5);
    int ib = int(br.y + 0.5);
    float bw = br.z;
    if (bw <= 0.01) continue;
    vec3 pa = uOrbPos[ia].xyz;
    vec3 pb = uOrbPos[ib].xyz;
    float ra = uOrbPos[ia].w;
    float rb = uOrbPos[ib].w;
    vec3 ab = pb - pa;
    float abLen = max(length(ab), 1e-4);
    vec3 dir = ab / abLen;
    vec3 p0 = pa + dir * (ra + 0.045);
    vec3 p2 = pb - dir * (rb + 0.045);
    vec3 p1 = 0.5 * (p0 + p2) - vec3(0.0, br.w * 1.45 + 0.02 * sin(uPhase * 2.2 + float(i)), 0.0);
    float baseR = (0.042 + 0.012 * sin(uPhase * 2.9 + float(i) * 1.9) + 0.016 * uSurge) * bw;

    float dBr = 100.0;
    vec3 prev = p0;
    float prevR = baseR * 1.52;
    for (int s = 1; s <= 5; s++) {
      float tt = float(s) * 0.2;
      float omt = 1.0 - tt;
      vec3 cur = omt * omt * p0 + 2.0 * omt * tt * p1 + tt * tt * p2;
      // Smooth neck waist thinnest right at the catenary midpoint (tt = 0.5)
      float waistFactor = 1.0 - 0.56 * sin(tt * PI);
      float curR = baseR * (0.95 + 0.57 * waistFactor);
      dBr = min(dBr, sdTaperedCapsule(p, prev, cur, prevR, curR, 0.0));
      prev = cur;
      prevR = curR;
    }
    dFluid = smin(dFluid, dBr, 0.14 * bw);
  }

  // 5. Orbiting / pinching-off levitating chrome droplets
  for (int i = 0; i < 10; i++) {
    if (i >= uDropCount) break;
    vec4 dr = uDrops[i];
    if (dr.w <= 0.002) continue;
    float dDrop = length(p - dr.xyz) - dr.w;
    dFluid = smin(dFluid, dDrop, 0.13);
  }

  return dFluid;
}

// Brushed Titanium Containment Dish + Recessed Glass Coil Ring + Rivets
// Returns vec2(dist, matId)
vec2 mapDish(vec3 p) {
  float r = length(p.xz);
  float y = p.y;

  // Outer machined beveled titanium bowl ring: r in [2.12, 2.68], y in [-0.34, 0.14]
  vec2 qRim = vec2(r - 2.41, y + 0.10);
  vec2 dBox = abs(qRim) - vec2(0.28, 0.24);
  float dRim = length(max(dBox, 0.0)) + min(max(dBox.x, dBox.y), 0.0) - 0.045;

  // Stepped inner chamfer collar around the fluid pool
  vec2 qStep = vec2(r - 2.15, y - 0.02);
  vec2 dSB = abs(qStep) - vec2(0.055, 0.115);
  float dInnerCollar = length(max(dSB, 0.0)) + min(max(dSB.x, dSB.y), 0.0) - 0.018;
  dRim = min(dRim, dInnerCollar);

  // Subtle recessed dark-glass viewport groove along top rim exposing outer glowing coil ring
  float dOuterGroove = max(abs(r - 2.38) - 0.075, abs(y - 0.155) - 0.032);
  float dRimCarved = smax(dRim, -dOuterGroove, 0.008);

  // Outer glowing coil dielectric glass ring inlaid flush inside groove
  float dCoilOuter = max(abs(r - 2.38) - 0.068, abs(y - 0.115) - 0.02);

  // Inner submerged dish floor (visible cleanly during Zero-G Levitation!)
  float dBasin = max(r - 2.15, abs(y + 0.20) - 0.045);

  vec2 res = vec2(min(dRimCarved, dBasin), 1.0);
  if (dBasin < dRimCarved && r < 2.08 && y > -0.18) {
    res.y = 2.0; // inner induction coil glass stator floor
  }
  if (dCoilOuter < res.x) {
    res = vec2(dCoilOuter, 2.0);
  }

  // 12 precision machined hex bolt heads around outer flange
  if (r > 2.46 && r < 2.72 && y > 0.10) {
    float ang = atan(p.z, p.x);
    float seg = TAU / 12.0;
    float aMod = mod(ang + seg * 0.5, seg) - seg * 0.5;
    vec2 bp = vec2(cos(aMod) * r - 2.57, sin(aMod) * r);
    float dBolt = max(length(bp) - 0.034, abs(y - 0.188) - 0.015);
    if (dBolt < res.x) {
      res = vec2(dBolt, 6.0);
    }
  }

  return res;
}

// Floating Neodymium Magnetic Orbs (mat 4 = brushed chrome shell, mat 5 = glowing polarity ring)
vec2 mapOrbs(vec3 p) {
  vec2 res = vec2(100.0, 4.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    vec4 ob = uOrbPos[i];
    if (uOrbPol[i].y <= 0.005) continue;
    float d = length(p - ob.xyz) - ob.w;
    if (d < res.x) {
      float band = abs(p.y - ob.y);
      res = vec2(d, band < 0.028 * ob.w / 0.16 ? 5.0 : 4.0);
    }
  }
  return res;
}

// Full scene SDF with material ID
vec2 mapScene(vec3 p) {
  float dFluid = mapFluid(p);
  vec2 res = vec2(dFluid, 0.0);

  vec2 dDish = mapDish(p);
  if (dDish.x < res.x) res = dDish;

  vec2 dOrbs = mapOrbs(p);
  if (dOrbs.x < res.x) res = dOrbs;

  return res;
}

// Distance-only SDF for fast normals, AO, shadows, and reflections
float mapDistOnly(vec3 p) {
  float d = mapFluid(p);
  d = min(d, mapDish(p).x);
  for (int i = 0; i < 8; i++) {
    if (i >= uOrbCount) break;
    if (uOrbPol[i].y <= 0.005) continue;
    d = min(d, length(p - uOrbPos[i].xyz) - uOrbPos[i].w);
  }
  return d;
}

// Fluid-only normal helper isn't enough around orbs/dish; use unified tetrahedron normal
vec3 calcNormal(vec3 p, float t) {
  float eps = 0.0016 * (1.0 + t * 0.22);
  const vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * mapDistOnly(p + k.xyy * eps) +
    k.yyx * mapDistOnly(p + k.yyx * eps) +
    k.yxy * mapDistOnly(p + k.yxy * eps) +
    k.xxx * mapDistOnly(p + k.xxx * eps)
  );
}

// 5-tap ambient occlusion tucked into spike crevices and dish junctions
float calcAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 5; i++) {
    float h = 0.025 + 0.095 * float(i);
    float d = mapDistOnly(p + n * h);
    occ += (h - d) * sca;
    sca *= 0.72;
  }
  return clamp(1.0 - 2.35 * occ, 0.08, 1.0);
}

// Soft SDF shadow march toward studio key light
float calcShadow(vec3 ro, vec3 rd) {
  float res = 1.0;
  float t = 0.04;
  for (int i = 0; i < MAX_SHADOW_STEPS; i++) {
    vec3 p = ro + rd * t;
    if (p.y > uBoundTop + 0.3) break;
    float d = mapDistOnly(p);
    res = min(res, 7.5 * d / t);
    if (res < 0.02) return 0.02;
    t += clamp(d, 0.045, 0.24);
  }
  return clamp(res, 0.02, 1.0);
}

// Analytic intersection with bounded vertical cylinder (r <= R, y in [yMin, yMax])
bool intersectCylinder(vec3 ro, vec3 rd, float R, float yMin, float yMax, out float tEnter, out float tExit) {
  // Y-slab
  float tY0 = -1e6;
  float tY1 = 1e6;
  if (abs(rd.y) > 1e-6) {
    float ta = (yMin - ro.y) / rd.y;
    float tb = (yMax - ro.y) / rd.y;
    tY0 = min(ta, tb);
    tY1 = max(ta, tb);
  } else if (ro.y < yMin || ro.y > yMax) {
    tEnter = 1e6;
    tExit = -1e6;
    return false;
  }

  // XZ cylinder
  float a = dot(rd.xz, rd.xz);
  float tC0 = -1e6;
  float tC1 = 1e6;
  if (a > 1e-6) {
    float b = dot(ro.xz, rd.xz);
    float c = dot(ro.xz, ro.xz) - R * R;
    float disc = b * b - a * c;
    if (disc < 0.0) {
      tEnter = 1e6;
      tExit = -1e6;
      return false;
    }
    float sd = sqrt(max(disc, 0.0));
    tC0 = (-b - sd) / a;
    tC1 = (-b + sd) / a;
  } else if (dot(ro.xz, ro.xz) > R * R) {
    tEnter = 1e6;
    tExit = -1e6;
    return false;
  }

  tEnter = max(max(tC0, tY0), 0.0);
  tExit = min(tC1, tY1);
  return tExit >= tEnter && tExit > 0.0;
}

// ---- Moody Obsidian Studio Softbox Environment ----
vec3 sampleStudioEnv(vec3 rd) {
  // Deep obsidian charcoal cyclorama — rich negative fill so liquid metal pops with Leica contrast!
  float horiz = exp(-abs(rd.y + 0.02) * 8.0);
  vec3 col = mix(vec3(0.004, 0.006, 0.010), vec3(0.014, 0.018, 0.028), smoothstep(-0.35, 0.75, rd.y));
  col += vec3(0.010, 0.015, 0.024) * horiz;

  // High-contrast overhead curved pure-white studio softbox strips
  vec3 keyDir = normalize(vec3(0.14, 0.95, 0.22));
  float stripMain = smoothstep(0.095, 0.042, abs(rd.x - 0.12 * rd.z)) * smoothstep(0.52, 0.74, rd.y) * smoothstep(0.99, 0.91, rd.y + 0.05 * abs(rd.z));
  float stripCross = smoothstep(0.068, 0.024, abs(rd.z + 0.34)) * smoothstep(0.45, 0.65, rd.y) * smoothstep(0.68, 0.42, abs(rd.x));
  col += vec3(4.2, 4.15, 4.05) * (stripMain * 1.05 + stripCross * 0.78);
  col += vec3(0.85, 0.88, 0.95) * pow(max(dot(rd, keyDir), 0.0), 18.0) * 0.42;

  // Tight, sculptural Cool-Cyan left-rear rim strip (never floods the flat mirror pool!)
  vec3 rimL = normalize(vec3(-0.88, 0.36, -0.30));
  float rL = dot(rd, rimL);
  float rimLStrip = smoothstep(0.90, 0.975, rL) * smoothstep(0.16, 0.045, abs(rd.y - 0.32));
  float rimLGlow = pow(max(rL, 0.0), 28.0);
  col += vec3(0.32, 1.85, 3.15) * (rimLStrip * 1.65 + rimLGlow * 0.28);

  // Tight, sculptural Warm-Gold right rim strip
  vec3 rimR = normalize(vec3(0.88, 0.30, 0.34));
  float rR = dot(rd, rimR);
  float rimRStrip = smoothstep(0.905, 0.978, rR) * smoothstep(0.16, 0.045, abs(rd.y - 0.26));
  float rimRGlow = pow(max(rR, 0.0), 30.0);
  col += vec3(3.35, 1.90, 0.64) * (rimRStrip * 1.55 + rimRGlow * 0.26);

  // Fine low horizon chrome ribbon sculpting vertical spike silhouettes
  float lowBandL = smoothstep(0.032, 0.008, abs(rd.y - 0.09)) * smoothstep(-0.1, 0.85, -rd.z * 0.65 - rd.x * 0.45);
  float lowBandR = smoothstep(0.028, 0.007, abs(rd.y - 0.13)) * smoothstep(-0.1, 0.85, rd.z * 0.4 + rd.x * 0.72);
  col += vec3(0.85, 0.94, 1.12) * lowBandL * 0.92;
  col += vec3(1.15, 0.92, 0.62) * lowBandR * 0.65;

  // Rear crisp white rim bar
  float backBar = smoothstep(0.042, 0.010, abs(rd.y - 0.46)) * smoothstep(0.68, 0.94, -rd.z);
  col += vec3(2.2, 2.3, 2.5) * backBar * 0.92;

  // Subtle downward coil reflection bounce
  float downRing = exp(-pow(rd.y + 0.50, 2.0) * 18.0);
  vec3 coilHue = mix(vec3(0.14, 0.55, 0.92), vec3(0.92, 0.52, 0.14), 0.35 + 0.3 * sin(atan(rd.z, rd.x) * 2.0 + uPhase * 0.7));
  col += coilHue * downRing * (0.16 + 0.48 * uSurge);

  // Subtle material mood harmonization
  if (uMaterial == 2) {
    col *= vec3(1.08, 0.98, 0.86);
  } else if (uMaterial == 3) {
    col = mix(col, col * vec3(0.82, 0.98, 1.22), 0.48);
  }

  return col;
}

// Glowing electromagnetic induction coil texture inside the dish rings
vec3 evalInductionCoils(vec3 p) {
  float r = length(p.xz);
  float ang = atan(p.z, p.x);

  // Segmented copper-gold & electric-cyan toroidal coil windings
  float pulse = 0.72 + 0.28 * sin(uPhase * 2.2 - r * 3.8);
  float surgeBoost = 1.0 + uSurge * 2.4;

  // Outer perimeter ring (r in 2.31..2.45) — visible in ALL modes!
  if (r > 2.22) {
    float segs = smoothstep(0.0, 0.35, abs(sin(ang * 18.0 - uPhase * 0.95)));
    float track = smoothstep(2.455, 2.415, r) * smoothstep(2.305, 2.345, r);
    vec3 cCyan = vec3(0.16, 0.85, 1.45);
    vec3 cGold = vec3(1.35, 0.72, 0.22);
    float mixWave = 0.5 + 0.5 * sin(ang * 3.0 + uPhase * 0.9);
    vec3 baseCol = mix(cCyan, cGold, mixWave * 0.55);
    if (uMaterial == 2) baseCol = mix(cGold * 1.1, vec3(1.35, 0.86, 0.25), 0.5);
    if (uMaterial == 3) baseCol = mix(cCyan * 1.2, vec3(0.28, 0.50, 1.45), 0.3);
    return baseCol * track * (0.20 + 0.62 * segs) * pulse * surgeBoost * 0.72;
  }

  // Inner concentric stator windings (revealed dramatically during Zero-G Levitation!)
  float ring1 = smoothstep(0.075, 0.018, abs(r - 0.55));
  float ring2 = smoothstep(0.085, 0.020, abs(r - 1.08));
  float ring3 = smoothstep(0.090, 0.020, abs(r - 1.62));
  float spokes = smoothstep(0.09, 0.02, abs(sin(ang * 12.0)));
  float wind = smoothstep(0.25, 0.85, abs(sin(ang * 24.0 + r * 6.0 - uPhase * 1.4)));
  float coilMask = (ring1 + ring2 + ring3) * (0.45 + 0.55 * wind);
  float centerEmitter = exp(-r * r * 10.0) * (0.85 + 0.35 * sin(uPhase * 3.0));

  vec3 col = vec3(0.02, 0.025, 0.036); // dark recessed ceramic floor
  vec3 cCore = vec3(0.22, 0.92, 1.65);
  vec3 cCopper = vec3(1.32, 0.68, 0.24);
  col += cCopper * ring2 * (0.4 + 0.7 * wind) * 0.72 * pulse;
  col += cCore * (ring1 + ring3 * 0.85) * (0.5 + 0.5 * wind) * 0.75 * pulse;
  col += cCore * spokes * smoothstep(2.0, 0.2, r) * 0.14;
  col += mix(cCore, vec3(1.3, 1.5, 1.8), 0.45) * centerEmitter * 1.25;
  return col * surgeBoost * (0.28 + 0.72 * smoothstep(0.05, 0.8, uZeroG) + uSurge * 0.5);
}

// Physical thin-film interference color curve for Iridescent Bismuth
vec3 thinFilmBismuth(float ndv, float h, float cur) {
  float opd = 0.52 + 0.78 * (1.0 - ndv) + 0.42 * h + 0.18 * cur + 0.06 * sin(uPhase * 0.8);
  vec3 phase = TAU * (opd + vec3(0.0, 0.32, 0.66));
  vec3 irid = 0.52 + 0.48 * cos(phase);
  // Boost spectral purity across teal, violet, magenta, and champagne gold
  irid = pow(max(irid, 0.0001), vec3(0.85));
  return mix(vec3(0.22, 0.26, 0.34), irid * 1.18, 0.88);
}

// Shade a raymarch hit point (with secondary real reflection for ferrofluid!)
vec3 shadeHit(vec3 ro, vec3 rd, float t, float matId) {
  vec3 p = ro + rd * t;
  vec3 N = calcNormal(p, t);
  vec3 V = -rd;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float ao = calcAO(p, N);
  vec3 keyDir = normalize(vec3(0.25, 0.90, 0.32));
  float shadow = calcShadow(p + N * 0.015, keyDir);

  // ---- Material 0: Ferrofluid Liquid Metal ----
  if (matId < 0.5) {
    vec3 R = reflect(rd, N);
    vec3 envCol = sampleStudioEnv(R);

    // Real fast secondary reflection ray so spikes mirror neighboring spikes, orbs & glowing coils!
    float rt = 0.035;
    float rHit = -1.0;
    float rMat = 0.0;
    vec3 rOrigin = p + N * 0.018;
    for (int i = 0; i < MAX_REFL_STEPS; i++) {
      vec3 rp = rOrigin + R * rt;
      if (length(rp.xz) > 2.95 || rp.y > uBoundTop + 0.5 || rp.y < Y_FLOOR) break;
      vec2 rs = mapScene(rp);
      if (rs.x < 0.0045) {
        rHit = rt;
        rMat = rs.y;
        break;
      }
      rt += max(rs.x * 0.72, 0.018);
    }

    if (rHit > 0.0) {
      vec3 rp = rOrigin + R * rHit;
      if (rMat < 0.5) {
        // Reflected neighboring ferrofluid spike — glossy dark self-reflection with rim trace!
        vec3 rN = calcNormal(rp, t + rHit);
        float rF = pow(max(1.0 - clamp(dot(rN, -R), 0.0, 1.0), 0.0001), 3.0);
        envCol = mix(envCol * 0.06, sampleStudioEnv(reflect(R, rN)) * 0.55, rF * 0.72 + 0.08);
      } else if (rMat > 1.5 && rMat < 2.5) {
        // Reflecting glowing induction coils in the liquid metal!
        envCol = evalInductionCoils(rp) * 1.15;
      } else if (rMat > 4.5 && rMat < 5.5) {
        // Reflecting floating orb polarity ring!
        envCol = vec3(1.6, 0.9, 0.35);
        for (int oi = 0; oi < 8; oi++) {
          if (oi >= uOrbCount) break;
          if (length(rp - uOrbPos[oi].xyz) < uOrbPos[oi].w + 0.04) {
            envCol = uOrbPol[oi].x > 0.0 ? vec3(2.8, 0.72, 0.25) : vec3(0.25, 1.85, 2.95);
            break;
          }
        }
      } else if (rMat > 3.5 && rMat < 4.5) {
        envCol = sampleStudioEnv(normalize(rp)) * 0.75 + vec3(0.12);
      } else {
        envCol *= 0.28;
      }
    }

    // Subtle specular crispness boost from studio key light
    float ndh = max(dot(N, normalize(keyDir + V)), 0.0);
    float specSharp = pow(ndh, 320.0) * shadow * 2.8;
    float rimFres = pow(max(1.0 - ndv, 0.0001), 4.2);

    // Measure height relative to pool or Zero-G center for material gradients
    float relH = mix(clamp(p.y, 0.0, 1.2), clamp(length(p - vec3(0.0, 1.04, 0.0)) - 0.55, 0.0, 0.9), uZeroG);
    float curvatureProxy = clamp(1.0 - ao, 0.0, 1.0);

    vec3 col = vec3(0.0);
    if (uMaterial == 0) {
      // Obsidian Mercury: deep jet-black glossy liquid mirror + razor-sharp pure white softbox strips
      vec3 f0 = vec3(0.62, 0.66, 0.72);
      vec3 fres = f0 + (vec3(1.0) - f0) * pow(max(1.0 - ndv, 0.0001), 3.4);
      vec3 baseDark = vec3(0.002, 0.003, 0.005);
      col = mix(baseDark, envCol * fres, 0.92) + vec3(1.0, 0.99, 0.96) * specSharp * 1.15;
      col += vec3(0.28, 0.52, 0.82) * rimFres * 0.12 * ao;
      col *= (0.34 + 0.66 * ao);
    } else if (uMaterial == 1) {
      // Iridescent Bismuth: spectral thin-film interference sweeping across curvature & view angle
      vec3 film = thinFilmBismuth(ndv, relH, curvatureProxy);
      vec3 fres = film + (vec3(1.0) - film) * rimFres * 0.72;
      col = mix(film * 0.04, envCol * fres * 1.32, 0.93) + film * specSharp * 0.95;
      col += film * rimFres * 0.28 * ao;
      col *= (0.38 + 0.62 * ao);
    } else if (uMaterial == 2) {
      // Molten Gold: rich 24K liquid gold with warm incandescent inner heat on spike tips
      vec3 goldF0 = vec3(1.0, 0.74, 0.28);
      vec3 fres = goldF0 + (vec3(1.0, 0.90, 0.68) - goldF0) * rimFres;
      vec3 deepAmber = vec3(0.065, 0.022, 0.002);
      col = mix(deepAmber, envCol * fres * 1.38, 0.92) + vec3(1.0, 0.90, 0.66) * specSharp * 1.25;
      // Incandescent molten tip glow accentuated by EM Surge
      float incan = pow(clamp(relH * 1.1, 0.0, 1.0), 2.3) * (0.20 + 0.72 * uSurge) + curvatureProxy * 0.08;
      col += vec3(1.75, 0.64, 0.10) * incan;
      col *= (0.42 + 0.58 * ao);
    } else {
      // Plasma Cobalt: deep sapphire metallic liquid + electric cyan flux luminescence in troughs
      vec3 cobaltF0 = vec3(0.24, 0.52, 1.0);
      vec3 fres = cobaltF0 + (vec3(0.82, 0.94, 1.0) - cobaltF0) * rimFres;
      vec3 deepSapphire = vec3(0.003, 0.012, 0.052);
      col = mix(deepSapphire, envCol * fres * 1.22, 0.90) + vec3(0.75, 0.95, 1.0) * specSharp * 1.15;
      // Magnetic flux luminescence pooling in concave troughs & rim menisci
      float troughGlow = clamp(1.0 - relH * 2.1, 0.0, 1.0) * (0.38 + 0.62 * curvatureProxy);
      float edgeGlow = smoothstep(1.82, 2.12, length(p.xz)) * (1.0 - uZeroG) * 0.58;
      col += vec3(0.05, 0.76, 1.65) * (troughGlow * 0.78 + edgeGlow * 0.48) * (0.72 + 1.45 * uSurge);
      col *= (0.44 + 0.56 * ao);
    }

    // Subtle localized illumination cast directly down onto spikes by the hovering cursor probe
    if (uProbe.w > 0.01) {
      float pd = length(p - uProbe.xyz);
      col += vec3(0.18, 0.82, 1.35) * exp(-pd * pd * 6.5) * uProbe.w * (0.28 + 0.35 * uProbePress);
    }

    // Subtle warm/cyan illumination cast onto liquid metal from nearby floating orbs
    for (int i = 0; i < 8; i++) {
      if (i >= uOrbCount) break;
      float od = length(p - uOrbPos[i].xyz);
      vec3 oc = uOrbPol[i].x > 0.0 ? vec3(1.5, 0.52, 0.16) : vec3(0.16, 0.95, 1.55);
      col += oc * exp(-od * od * 4.2) * uOrbPol[i].y * 0.32;
    }

    // EM Surge dramatic rim flash
    col += mix(vec3(0.3, 0.85, 1.4), vec3(1.3, 0.85, 0.35), 0.35) * uSurge * rimFres * 0.45;
    return col;
  }

  // ---- Material 1: Brushed Dark Anodized Titanium Containment Dish ----
  if (matId < 1.5) {
    float r = length(p.xz);
    float ang = atan(p.z, p.x);
    // Fine anisotropic radial brushed metal grooves
    float brush = 0.82 + 0.18 * sin(r * 220.0 + sin(ang * 14.0) * 0.4);
    float micro = 0.92 + 0.08 * hash21(floor(vec2(r * 160.0, ang * 90.0)));
    vec3 baseCol = vec3(0.044, 0.050, 0.062) * brush * micro;
    vec3 R = reflect(rd, N);
    float fres = 0.18 + 0.65 * pow(max(1.0 - ndv, 0.0001), 4.0);
    vec3 col = baseCol * (0.28 + 0.72 * shadow) * ao + sampleStudioEnv(R) * fres * 0.24 * brush;
    // Soft rim bounce from adjacent outer glowing coil ring
    float coilBounce = exp(-pow(r - 2.38, 2.0) * 58.0) * smoothstep(-0.08, 0.15, p.y);
    col += vec3(0.10, 0.44, 0.76) * coilBounce * (0.20 + 0.45 * uSurge);
    return col;
  }

  // ---- Material 2: Induction Coil Glass Aperture & Glowing Windings ----
  if (matId < 2.5) {
    vec3 coil = evalInductionCoils(p);
    vec3 R = reflect(rd, N);
    float glassFres = 0.06 + 0.58 * pow(max(1.0 - ndv, 0.0001), 5.0);
    return coil * ao + sampleStudioEnv(R) * glassFres * 0.35;
  }

  // ---- Material 4: Floating Neodymium Orb Body (Brushed Chrome Sphere) ----
  if (matId < 4.5) {
    vec3 R = reflect(rd, N);
    vec3 envCol = sampleStudioEnv(R);
    float fres = 0.65 + 0.35 * pow(max(1.0 - ndv, 0.0001), 3.8);
    return envCol * fres * vec3(0.92, 0.95, 1.0) * (0.5 + 0.5 * ao);
  }

  // ---- Material 5: Orb Polarity Glow Equator Band ----
  if (matId < 5.5) {
    float pol = 1.0;
    for (int i = 0; i < 8; i++) {
      if (i >= uOrbCount) break;
      if (length(p - uOrbPos[i].xyz) < uOrbPos[i].w + 0.05) {
        pol = uOrbPol[i].x;
        break;
      }
    }
    vec3 glow = pol > 0.0 ? vec3(2.8, 0.82, 0.24) : vec3(0.24, 1.85, 3.15);
    return glow * (0.95 + 0.55 * uSurge);
  }

  // ---- Material 6: Machined Titanium Hex Fasteners ----
  vec3 R = reflect(rd, N);
  return vec3(0.18, 0.20, 0.24) * ao + sampleStudioEnv(R) * 0.34;
}

// Shade dark obsidian studio table floor at y = Y_FLOOR
vec3 shadeFloor(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;
  float r = length(p.xz);
  float ang = atan(p.z, p.x);

  // Subtle concentric machined calibration grooves (purely geometric, zero text/numbers)
  float groove1 = smoothstep(0.014, 0.004, abs(r - 3.35));
  float groove2 = smoothstep(0.012, 0.003, abs(r - 4.45));
  float groove3 = smoothstep(0.010, 0.003, abs(r - 5.60));
  float tick = smoothstep(0.012, 0.003, abs(sin(ang * 18.0))) * smoothstep(3.45, 3.40, r) * smoothstep(3.25, 3.30, r);
  float grain = 0.96 + 0.04 * sin(r * 95.0);

  vec3 base = vec3(0.006, 0.008, 0.013) * grain;
  base += vec3(0.022, 0.032, 0.048) * (groove1 * 0.9 + groove2 * 0.55 + groove3 * 0.3 + tick * 0.8);

  // Contact AO & soft shadow around the containment dish base
  float dishAO = smoothstep(2.42, 3.45, r);
  float shadow = 0.32 + 0.68 * dishAO;

  // Glossy subtle table reflection of the studio softboxes + dish rim
  vec3 N = vec3(0.0, 1.0, 0.0);
  float ndv = clamp(dot(N, -rd), 0.0, 1.0);
  float fres = 0.03 + 0.36 * pow(max(1.0 - ndv, 0.0001), 5.0);
  vec3 refl = sampleStudioEnv(reflect(rd, N));

  // Subtle caustic coil rim bounce onto the dark obsidian table around dish perimeter
  float rimGlow = exp(-pow(max(r - 2.74, 0.0), 2.0) * 2.15) * smoothstep(2.58, 2.74, r);
  vec3 glowCol = mix(vec3(0.06, 0.42, 0.82), vec3(0.92, 0.48, 0.12), 0.35 + 0.25 * sin(ang * 2.0 + uPhase * 0.5));
  if (uMaterial == 2) glowCol = vec3(0.95, 0.52, 0.14);
  if (uMaterial == 3) glowCol = vec3(0.06, 0.58, 1.25);

  vec3 col = base * shadow + refl * fres * 0.20 * shadow + glowCol * rimGlow * (0.14 + 0.42 * uSurge);

  // Blend smoothly into deep obsidian studio horizon distance fog
  float fog = smoothstep(5.5, 19.0, r);
  vec3 bg = sampleStudioEnv(rd);
  return mix(col, bg, fog);
}

void main() {
  // Normalized screen ray
  vec2 uv = (vUv * 2.0 - 1.0);
  uv.x *= uResolution.x / max(uResolution.y, 1.0);
  vec3 rd = normalize(
    uCamBasis[0] * (uv.x * uTanHalfFov) +
    uCamBasis[1] * (uv.y * uTanHalfFov) +
    uCamBasis[2]
  );
  vec3 ro = uCamPos;

  // Analytic studio floor intersection distance
  float tFloor = (rd.y < -1e-4 && ro.y > Y_FLOOR) ? (Y_FLOOR - ro.y) / rd.y : 1e6;

  // Fast analytic cylinder bounding test for the entire dish + sculpture + orbs
  float tEnter = 0.0;
  float tExit = 0.0;
  bool hitsCyl = intersectCylinder(ro, rd, 2.86, Y_FLOOR, uBoundTop, tEnter, tExit);

  float tHit = -1.0;
  float matHit = -1.0;

  if (hitsCyl && tEnter < tFloor) {
    float tMax = min(tExit, tFloor);
    float t = max(tEnter, 0.0);
    float prevT = t;
    float prevD = 1e6;

    for (int i = 0; i < MAX_STEPS; i++) {
      vec3 p = ro + rd * t;
      vec2 h = mapScene(p);
      float d = h.x;
      if (d < 0.0014) {
        // 8-iteration binary refinement on crossing for razor-sharp spike tips!
        float lo = prevT;
        float hi = t;
        if (prevD < 1e5 && d < 0.0) {
          for (int b = 0; b < 8; b++) {
            float mid = 0.5 * (lo + hi);
            float dm = mapDistOnly(ro + rd * mid);
            if (dm < 0.0) hi = mid;
            else lo = mid;
          }
          tHit = 0.5 * (lo + hi);
          matHit = mapScene(ro + rd * tHit).y;
        } else {
          tHit = t;
          matHit = h.y;
        }
        break;
      }
      prevT = t;
      prevD = d;
      t += max(d, 0.0028);
      if (t > tMax) break;
    }
  }

  vec3 col;
  vec3 hitPos;
  bool wroteDepth = false;

  if (tHit > 0.0) {
    hitPos = ro + rd * tHit;
    col = shadeHit(ro, rd, tHit, matHit);
    wroteDepth = true;
  } else if (tFloor < 1e5) {
    hitPos = ro + rd * tFloor;
    col = shadeFloor(ro, rd, tFloor);
    wroteDepth = true;
  } else {
    // Moody studio cyclorama background (slightly darker, softened softbox glow)
    col = sampleStudioEnv(rd) * 0.28 + vec3(0.008, 0.011, 0.018);
    // Faint vertical obsidian vignette glow behind sculpture
    float centerGlow = exp(-dot(uv, uv) * 1.15);
    col += vec3(0.016, 0.025, 0.042) * centerGlow;
  }

  // Write exact hardware depth so Pass 2 flux lines & halo rings occlude cleanly behind spikes/orbs!
  if (wroteDepth) {
    vec4 clipPos = uViewProj * vec4(hitPos, 1.0);
    float ndcZ = clipPos.z / max(clipPos.w, 1e-5);
    gl_FragDepth = clamp(ndcZ * 0.5 + 0.5, 0.0, 1.0);
  } else {
    gl_FragDepth = 1.0;
  }

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// ---- Pass 2: 3D Volumetric Magnetic Dipole Flux Lines & Probe Rings ----
export const FLUX_VERT = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aTangent;
layout(location = 2) in float aSide;     // -1 or +1 across screen-facing ribbon
layout(location = 3) in float aProgress; // 0..1 along field line
layout(location = 4) in float aKind;     // 0 = dipole field line, 1 = probe ring, 2 = orb halo
layout(location = 5) in float aSeed;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uLineWidth;

out float vSide;
out float vProgress;
out float vKind;
out float vSeed;

void main() {
  vec3 toCam = normalize(uCamPos - aPos);
  vec3 perp = normalize(cross(aTangent, toCam) + vec3(1e-5, 0.0, 0.0));
  float widthScale = (aKind > 0.5) ? 1.35 : 1.0;
  float dist = max(length(uCamPos - aPos), 0.5);
  float w = uLineWidth * widthScale * (0.65 + 0.14 * dist);
  vec3 worldPos = aPos + perp * (aSide * w);
  gl_Position = uViewProj * vec4(worldPos, 1.0);
  vSide = aSide;
  vProgress = aProgress;
  vKind = aKind;
  vSeed = aSeed;
}
`;

export const FLUX_FRAG = `#version 300 es
precision highp float;
precision highp int;

in float vSide;
in float vProgress;
in float vKind;
in float vSeed;

uniform float uTime;
uniform float uSurge;
uniform float uFluxAlpha;

out vec4 fragColor;

void main() {
  float across = max(1.0 - abs(vSide), 0.0);
  float core = pow(across, 2.2);
  float halo = pow(across, 0.9) * 0.35;

  if (vKind < 0.5) {
    // Dipole field line flowing energy dashes from North (+) to South (-)
    float fadeEnds = smoothstep(0.0, 0.14, vProgress) * smoothstep(1.0, 0.86, vProgress);
    float pulse = pow(max(0.5 + 0.5 * sin((vProgress * 5.0 - uTime * 0.95 + vSeed * 6.28318) * 6.28318 / 3.0), 0.0001), 3.0);
    vec3 colN = vec3(1.45, 0.72, 0.28);
    vec3 colS = vec3(0.26, 1.05, 1.65);
    vec3 col = mix(colN, colS, vProgress);
    float alpha = (core * 0.8 + halo) * fadeEnds * (0.34 + 0.66 * pulse) * uFluxAlpha * (1.0 + uSurge * 0.9);
    fragColor = vec4(col * alpha, 1.0);
  } else if (vKind < 1.5) {
    // Cursor magnetic attractor probe flux rings
    float shimmer = 0.75 + 0.25 * sin(vProgress * 18.8495 - uTime * 3.8 + vSeed * 4.0);
    vec3 col = mix(vec3(0.32, 1.25, 1.85), vec3(1.45, 1.05, 0.45), vSeed * 0.65);
    float alpha = (core * 0.95 + halo) * shimmer * (0.95 + uSurge * 0.6);
    fragColor = vec4(col * alpha, 1.0);
  } else {
    // Subtle polar field halo
    vec3 col = vSeed > 0.0 ? vec3(1.5, 0.7, 0.26) : vec3(0.26, 1.15, 1.8);
    float alpha = (core * 0.7 + halo) * 0.42 * uFluxAlpha;
    fragColor = vec4(col * alpha, 1.0);
  }
}
`;

// ---- Pass 3: HDR Bright-Pass Extraction ----
export const BRIGHT_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform float uThreshold;

void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = 0.45;
  float soft = clamp((luma - uThreshold + knee) / (2.0 * knee), 0.0, 1.0);
  float contrib = max(luma - uThreshold, soft * soft * knee) / max(luma, 1e-4);
  fragColor = vec4(c * clamp(contrib, 0.0, 1.4), 1.0);
}
`;

// ---- Pass 4: Separable Gaussian Blur ----
export const BLUR_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uDir; // texelSize * direction

void main() {
  // 9-tap separable Gaussian kernel
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  vec2 o1 = uDir * 1.38461538;
  vec2 o2 = uDir * 3.23076923;
  sum += texture(uTex, vUv + o1).rgb * 0.31621622;
  sum += texture(uTex, vUv - o1).rgb * 0.31621622;
  sum += texture(uTex, vUv + o2).rgb * 0.07027027;
  sum += texture(uTex, vUv - o2).rgb * 0.07027027;
  fragColor = vec4(sum, 1.0);
}
`;

// ---- Pass 5: ACES Filmic Composite, Optical Vignette & Anti-Banding Dither ----
export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform float uTime;

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float ditherHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233)) + fract(uTime) * 43.17) * 43758.5453);
}

void main() {
  vec2 centered = vUv - 0.5;
  float r2 = dot(centered, centered);

  // Subtle corner lens chromatic dispersion (barely perceptible cinema realism)
  vec2 ca = centered * r2 * 0.0042;
  vec3 sceneCol;
  sceneCol.r = texture(uScene, vUv + ca).r;
  sceneCol.g = texture(uScene, vUv).g;
  sceneCol.b = texture(uScene, vUv - ca).b;

  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 hdr = sceneCol + bloom * uBloomStrength;

  // Delicate vignette focusing eye onto the ferrofluid sculpture
  float vig = 1.0 - smoothstep(0.28, 0.88, r2 * 1.45);
  hdr *= mix(0.68, 1.03, vig);

  // Exposure + ACES Filmic + sRGB gamma
  vec3 mapped = acesToneMap(hdr * 1.06);
  vec3 srgb = pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2));

  // Fine dithering prevents 8-bit banding in dark obsidian gradients
  float dither = (ditherHash(gl_FragCoord.xy) - 0.5) / 255.0;
  fragColor = vec4(clamp(srgb + dither, 0.0, 1.0), 1.0);
}
`;
