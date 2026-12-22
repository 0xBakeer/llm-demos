import * as THREE from "./three.js";

const TAU = Math.PI * 2.0;

const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.52;
  mat2 r = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = r * p * 2.05 + vec2(5.2, 9.1);
    a *= 0.48;
  }
  return s;
}

// Smooth organic Voronoi cell distance for dappled constellation rosettes
float voronoi(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(hash21(n + g), hash21(n + g + vec2(17.3, 41.7)));
      vec2 d = g + o * 0.82 - f;
      md = min(md, dot(d, d));
    }
  }
  return sqrt(max(md, 0.0));
}

vec3 safeNorm(vec3 v) {
  float l = length(v);
  return l > 1e-5 ? v / l : vec3(0.0, 1.0, 0.0);
}
`;

// Shared exact manta wing geometry & mobuliform swimming displacement in GLSL
// s in [-1, 1] (left tip -3.9 to right tip +3.9), c in [0, 1] (leading edge to trailing edge)
const GLSL_MANTA_FUNC = /* glsl */ `
uniform float uTime;

float rayZLead(float a) {
  // Broad flat-ish mouth center -> slight rounded cephalic brow -> sweeping Mobula crescent -> sharp tip
  float brow = 0.16 * exp(-pow((a - 0.165) / 0.068, 2.0));
  float sweep = -1.84 * pow(max(a, 0.0), 1.52) - 0.15 * sin(a * 3.14159 * 0.85);
  return 1.04 + brow + sweep;
}

float rayZTrail(float a) {
  // Full rounded pelvic body tapering into a graceful concave sickle trailing margin converging to razor tip
  float body = -1.32 + 0.56 * smoothstep(0.0, 0.52, a);
  float sickle = 0.28 * sin(a * 3.14159) * smoothstep(0.18, 0.90, a);
  float tipMeet = -0.14 * pow(max(a, 0.0), 1.85);
  float raw = body + sickle + tipMeet;
  float tipZ = rayZLead(1.0);
  // Converge smoothly to exact same Z at outer wingtip (a = 1.0) for a razor-sharp sickle silhouette!
  return mix(raw, tipZ, smoothstep(0.42, 1.0, a));
}

// Half-height airfoil thickness at span a = |s| and chord c in [0, 1]
void rayThickness(float a, float c, out float hTop, out float hBot) {
  float chordShape = pow(max(sin(c * 3.14159265), 0.0), 0.72) * mix(1.22, 0.62, c);
  float leadRound = smoothstep(0.0, 0.08, c);
  // Thick sculpted central torso smoothly blending into sleek translucent wing hydrofoils
  float torsoMask = exp(-pow(a / 0.28, 2.0));
  float shoulderMask = exp(-pow(a / 0.50, 2.0));
  float wingBase = 0.052 * (1.0 - 0.82 * pow(max(a, 0.0), 0.95));

  // Subtle sculpted cranial dome and muscular spinal ridge
  float spineRidge = 0.055 * exp(-pow(a / 0.045, 2.0)) * sin(c * 3.14159) * (1.0 - smoothstep(0.55, 0.98, c));
  float dorsalBump = 0.26 * torsoMask + 0.085 * shoulderMask + wingBase;
  float ventralBump = 0.24 * torsoMask + 0.068 * shoulderMask + wingBase * 0.72;

  // Flat-ish recessed mouth entrance right at the anterior center (a < 0.12, c < 0.18)
  float mouthIndent = smoothstep(0.14, 0.05, a) * (1.0 - smoothstep(0.0, 0.20, c));

  hTop = (dorsalBump * chordShape + spineRidge) * mix(0.15, 1.0, leadRound) * (1.0 - 0.42 * mouthIndent);
  hBot = -(ventralBump * chordShape * (1.0 + 0.16 * smoothstep(0.08, 0.45, c) * torsoMask)) * mix(0.12, 1.0, leadRound) * (1.0 - 0.58 * mouthIndent);

  // Taper cleanly to razor edge at outer tips
  float tipPinch = 1.0 - smoothstep(0.84, 1.0, a);
  hTop *= mix(0.02, 1.0, tipPinch);
  hBot *= mix(0.02, 1.0, tipPinch);
}

// Coherent mobuliform swimming motion shared by skin, glow veins, points, fins, eyes, and tail
vec3 mantaSwimDisp(vec3 p, float a, float c) {
  float phase = uTime * 1.48;
  // Spanwise traveling wave from muscular shoulders -> swept wingtips
  float wingDelay = a * 2.15 + c * 0.62;
  float wingAmp = 1.24 * pow(max(a, 0.0), 1.42) * (0.94 + 0.18 * sin(c * 2.5));
  float flapY = sin(phase - wingDelay) * wingAmp;

  // Subtle trailing edge silk lag and secondary curl near razor tips
  float tipCurl = cos(phase - wingDelay - 0.55) * 0.14 * pow(max(a, 0.0), 2.4) * smoothstep(0.25, 1.0, c);
  // Slight spanwise foreshortening on big up/down wing strokes so wing area stays physically constant
  float pullInX = -sign(p.x) * 0.18 * pow(max(a, 0.0), 1.7) * abs(sin(phase - wingDelay));

  // Gentle body heave counter-phase to wing downstroke + subtle pitch gliding
  float heave = 0.12 * sin(phase + 0.95) - 0.035 * p.z * cos(phase + 0.5);
  float glideSway = 0.04 * sin(uTime * 0.62 + p.z * 0.28);

  return vec3(p.x + pullInX + glideSway, p.y + flapY + tipCurl + heave, p.z);
}

// Full rest + animated vertex position for wing-body shell (side: +1 dorsal, -1 ventral)
vec3 wingPoint(float s, float c, float side, float normalOffset) {
  float a = abs(s);
  float x = s * 3.9;
  float zL = rayZLead(a);
  float zT = rayZTrail(a);
  float z = mix(zL, zT, c);

  // Subtle natural dihedral arch across wings even at rest
  float restArch = 0.14 * sin(a * 2.65) - 0.12 * pow(max(a, 0.0), 2.0);
  float hTop, hBot;
  rayThickness(a, c, hTop, hBot);
  float y = restArch + (side > 0.0 ? hTop : hBot) + side * normalOffset;

  vec3 base = vec3(x, y, z);
  return mantaSwimDisp(base, a, c);
}

vec3 wingNormal(float s, float c, float side, float normalOffset) {
  float es = 0.008;
  float ec = 0.012;
  float s0 = max(-1.0, s - es);
  float s1 = min(1.0, s + es);
  float c0 = max(0.002, c - ec);
  float c1 = min(0.998, c + ec);
  vec3 ps = wingPoint(s1, c, side, normalOffset) - wingPoint(s0, c, side, normalOffset);
  vec3 pc = wingPoint(s, c1, side, normalOffset) - wingPoint(s, c0, side, normalOffset);
  vec3 n = side > 0.0 ? cross(ps, pc) : cross(pc, ps);
  return safeNorm(n);
}
`;

// 1) Closed hydrodynamic airfoil body + wings (dorsal + ventral stitched cleanly along edges)
function makeWingBodyGeometry() {
  const segS = 128;
  const segC = 56;
  const verts = [];
  const meta = []; // (s in -1..1, c in 0..1, side +1 top / -1 bot)
  const idx = [];

  for (const side of [1.0, -1.0]) {
    const start = verts.length / 3;
    for (let j = 0; j <= segC; j++) {
      const c = j / segC;
      for (let i = 0; i <= segS; i++) {
        const s = (i / segS) * 2.0 - 1.0;
        verts.push(s, c, side);
        meta.push(s, c, side);
      }
    }
    const stride = segS + 1;
    for (let j = 0; j < segC; j++) {
      for (let i = 0; i < segS; i++) {
        const a = start + j * stride + i;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        if (side > 0.0) {
          idx.push(a, b, c, b, d, c);
        } else {
          idx.push(a, c, b, b, c, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 2) Dorsal-only additive bioluminescent Glasswing tracery shell
function makeDorsalGlowShellGeometry() {
  const segS = 96;
  const segC = 44;
  const verts = [];
  const meta = [];
  const idx = [];
  for (let j = 0; j <= segC; j++) {
    const c = j / segC;
    for (let i = 0; i <= segS; i++) {
      const s = (i / segS) * 2.0 - 1.0;
      verts.push(s, c, 1.0);
      meta.push(s, c, 1.0);
    }
  }
  const stride = segS + 1;
  for (let j = 0; j < segC; j++) {
    for (let i = 0; i < segS; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 3) Sculpted curved cephalic horn lobes flanking the wide mouth (batched L + R)
function makeCephalicFinsGeometry() {
  const verts = [];
  const meta = []; // (sideSign -1/+1, v along 0..1, u across ribbon 0..1)
  const idx = [];
  const segL = 40;
  const segU = 18;

  for (const sideSign of [-1.0, 1.0]) {
    const start = verts.length / 3;
    for (let j = 0; j <= segL; j++) {
      const v = j / segL; // 0 = base attached at shoulder brow, 1 = curled forward tip
      // Center spine curve anchored deep inside shoulder/jaw muscle (z=0.58 -> z=1.46)
      const cx = sideSign * (0.64 - 0.18 * Math.sin(v * Math.PI * 0.62) - 0.15 * v * v);
      const cy = 0.01 + 0.03 * Math.sin(v * Math.PI) + 0.04 * v * v;
      const cz = 0.58 + v * 0.88;

      // Fuller vertical feeding-paddle height tapering smoothly to curled anterior tip
      const h = (0.26 + 0.05 * Math.sin(v * Math.PI)) * (1.0 - 0.58 * Math.pow(v, 1.45));
      const curlRoll = (0.42 + 1.25 * Math.pow(v, 1.3)) * sideSign;

      for (let i = 0; i <= segU; i++) {
        const u = i / segU; // 0 = bottom edge, 1 = top edge
        const angle = (u - 0.5) * 2.25;
        // Curved C-section rolled delicately inward like real manta feeding horns
        const localR = 0.085 + 0.04 * v;
        const dx = -sideSign * (1.0 - Math.cos(angle)) * localR * 1.4;
        const dy = Math.sin(angle) * h * 0.55;
        const dz = -Math.sin(angle) * 0.04 * v;

        const cs = Math.cos(curlRoll * 0.25);
        const sn = Math.sin(curlRoll * 0.25);
        const rx = dx * cs - dy * sn;
        const ry = dx * sn + dy * cs;

        verts.push(cx + rx, cy + ry, cz + dz);
        meta.push(sideSign, v, u);
      }
    }
    const stride = segU + 1;
    for (let j = 0; j < segL; j++) {
      for (let i = 0; i < segU; i++) {
        const a = start + j * stride + i;
        idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 4) Recessed velvety dark mouth cavity nestled between cephalic bases
function makeMouthGeometry() {
  const geo = new THREE.PlaneGeometry(0.92, 0.26, 20, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const arch = 1.0 - Math.pow(x / 0.46, 2.0);
    pos.setZ(i, 0.90 + 0.14 * arch - Math.abs(y) * 0.22);
    pos.setY(i, y * (0.55 + 0.45 * arch) - 0.02);
  }
  geo.computeVertexNormals();
  return geo;
}

// 5) Paired lateral eyes mounted on outer anterior cephalic bases
function makeEyesGeometry() {
  const verts = [];
  const norms = [];
  const meta = []; // (sideSign, u, v)
  const idx = [];
  const sGeo = new THREE.SphereGeometry(0.068, 22, 16);
  const sp = sGeo.attributes.position;
  const sn = sGeo.attributes.normal;
  const su = sGeo.attributes.uv;
  const si = sGeo.index;

  for (const sideSign of [-1.0, 1.0]) {
    const start = verts.length / 3;
    const cx = sideSign * 0.655;
    const cy = 0.055;
    const cz = 1.015;
    for (let i = 0; i < sp.count; i++) {
      verts.push(cx + sp.getX(i) * 0.85, cy + sp.getY(i) * 0.9, cz + sp.getZ(i) * 1.12);
      norms.push(sn.getX(i), sn.getY(i), sn.getZ(i));
      meta.push(sideSign, su.getX(i), su.getY(i));
    }
    for (let i = 0; i < si.count; i++) idx.push(start + si.getX(i));
  }
  sGeo.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norms, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 6) Paired pelvic fins + iconic swept dorsal fin right over the tail root
function makeSecondaryFinsGeometry() {
  const verts = [];
  const meta = []; // (kind: 0=pelvic, 1=dorsal, u, v)
  const idx = [];

  // Paired rounded pelvic fins flanking tail base
  for (const sideSign of [-1.0, 1.0]) {
    const start = verts.length / 3;
    const segU = 16;
    const segV = 18;
    for (let j = 0; j <= segV; j++) {
      const v = j / segV; // 0 = attached root, 1 = outer rounded tip
      const len = 0.44 * v;
      for (let i = 0; i <= segU; i++) {
        const u = i / segU; // 0 = front, 1 = aft
        const spread = Math.sin(u * Math.PI);
        const x = sideSign * (0.20 + len * (0.45 + 0.55 * spread));
        const z = -1.06 - u * 0.58 - v * 0.22;
        const y = -0.05 - 0.04 * v + 0.025 * Math.sin(u * Math.PI) * (1.0 - v * 0.6);
        verts.push(x, y, z);
        meta.push(0.0, u, v);
      }
    }
    const stride = segU + 1;
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = start + j * stride + i;
        idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
      }
    }
  }

  // Swept triangular curved dorsal fin riding above the tail base
  const startD = verts.length / 3;
  const dSegU = 18;
  const dSegV = 14;
  for (let side of [-1.0, 1.0]) {
    const sOff = verts.length / 3;
    for (let j = 0; j <= dSegV; j++) {
      const v = j / dSegV; // 0 = base, 1 = fin tip
      const finH = 0.30 * v;
      const zFront = -0.96 - v * 0.34;
      const zBack = -1.48 - v * 0.08 + 0.14 * Math.pow(v, 1.5);
      for (let i = 0; i <= dSegU; i++) {
        const u = i / dSegU;
        const z = zFront + (zBack - zFront) * u;
        const thick = 0.036 * (1.0 - v * 0.85) * Math.sin(u * Math.PI);
        verts.push(side * thick, 0.02 + finH - 0.03 * u * (1.0 - v), z);
        meta.push(1.0, u, v);
      }
    }
    const stride = dSegU + 1;
    for (let j = 0; j < dSegV; j++) {
      for (let i = 0; i < dSegU; i++) {
        const a = sOff + j * stride + i;
        idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 7) Long graceful curling tapered whip tail (z = -1.16 all the way to z = -5.0!)
function makeTailGeometry() {
  const segL = 72;
  const segR = 16;
  const verts = [];
  const meta = []; // (v along 0..1, angle u 0..1, rad)
  const idx = [];

  for (let j = 0; j <= segL; j++) {
    const v = j / segL;
    const z = -0.88 - v * 4.12; // tucked deep inside pelvic body, exact tail end at z = -5.0
    const rad = Math.max(0.008, 0.155 * Math.pow(1.0 - v, 1.56) + 0.006);
    const ovalY = 1.0 + 0.22 * (1.0 - v);
    for (let i = 0; i <= segR; i++) {
      const u = i / segR;
      const a = u * TAU;
      verts.push(rad * Math.cos(a), rad * ovalY * Math.sin(a), z);
      meta.push(v, u, rad);
    }
  }
  const stride = segR + 1;
  for (let j = 0; j < segL; j++) {
    for (let i = 0; i < segR; i++) {
      const a = j * stride + i;
      idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 8) Trailing whisper-thin bioluminescent wing-edge silk ribbon
function makeTrailingVeilGeometry() {
  const segS = 96;
  const segV = 8;
  const verts = [];
  const meta = []; // (s, v along trail 0..1, 0)
  const idx = [];
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    for (let i = 0; i <= segS; i++) {
      const s = (i / segS) * 2.0 - 1.0;
      verts.push(s, v, 0.0);
      meta.push(s, v, 0.0);
    }
  }
  const stride = segS + 1;
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segS; i++) {
      const a = j * stride + i;
      idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// 9) Luminous ice-mint constellation dust points anchored on dorsal wing surfaces & tail
function makeConstellationPointsGeometry() {
  const verts = []; // (s, c, kind: 0=wing, 1=tail)
  const meta = [];  // (size, seed, hueMix, extra)
  let rng = 9001;
  const rand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  // Symmetrical constellations mirrored gently across wings for iconic biological artistry
  for (let i = 0; i < 620; i++) {
    const a = 0.08 + Math.pow(rand(), 0.72) * 0.89;
    const c = 0.08 + Math.pow(rand(), 0.9) * 0.84;
    const sz = 1.6 + Math.pow(rand(), 2.4) * 5.6;
    const seed = rand() * TAU;
    const hue = rand();
    for (const sign of [-1.0, 1.0]) {
      // Tiny organic asymmetry so constellations feel natural, not stamped
      const s = Math.max(-0.99, Math.min(0.99, sign * (a + (rand() - 0.5) * 0.015)));
      const cj = Math.max(0.03, Math.min(0.97, c + (rand() - 0.5) * 0.02));
      verts.push(s, cj, 0.0);
      meta.push(sz, seed + sign * 0.3, hue, rand());
    }
  }

  // Sparkling ice-mint nodes running down the dorsal tail ridge
  for (let i = 0; i < 160; i++) {
    const v = 0.02 + Math.pow(rand(), 0.88) * 0.96;
    verts.push(0.0, v, 1.0);
    meta.push(1.8 + Math.pow(rand(), 2.2) * 4.4, rand() * TAU, rand(), rand());
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 4));
  return geo;
}

export function makeRay() {
  const group = new THREE.Group();
  const timeUniform = { value: 0.0 };

  // 1) Main hero closed airfoil wing-body mesh (dorsal glasswing turquoise/lapis + pearly white ventral belly & 5 gill slits!)
  const bodyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      varying vec3 vLocalPos;

      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}

      void main() {
        float s = aMeta.x;
        float c = aMeta.y;
        float side = aMeta.z;
        vec3 p = wingPoint(s, c, side, 0.0);
        vec3 n = wingNormal(s, c, side, 0.0);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vLocalPos = p;
        vNormalW = safeNorm(mat3(modelMatrix) * n);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vMeta = aMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      varying vec3 vLocalPos;

      ${GLSL_NOISE}

      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        float s = vMeta.x;
        float a = abs(s);
        float c = vMeta.y;
        float side = vMeta.z;

        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(max(1.0 - ndv, 0.0), 2.35);
        float fresSharp = pow(max(1.0 - ndv, 0.0), 4.6);

        // Cinematic light rig matching main.js
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        vec3 Lrim = safeNorm(vec3(-3.0, 1.0, -4.0));
        vec3 Hkey = safeNorm(Lkey + V);
        float diffKey = max(dot(N, Lkey), 0.0);
        float diffRim = max(dot(N, Lrim), 0.0);
        float spec = pow(max(dot(N, Hkey), 0.0), 42.0);
        float specSoft = pow(max(dot(N, Hkey), 0.0), 12.0);

        // Procedural organic underwater caustics shimmer rippling across skin
        vec2 symP = vec2(a * 7.2, c * 4.8);
        float skinFbm = fbm(symP * 1.45 + vec2(0.0, uTime * 0.03));
        float caust = pow(max(vnoise(symP * 4.2 + vec2(uTime * 0.25, -uTime * 0.18)), 0.0), 3.0);

        // Shared luminous accents
        vec3 cGold = vec3(0.98, 0.84, 0.48);
        vec3 cMint = vec3(0.68, 1.00, 0.92);
        vec3 cIceWhite = vec3(0.91, 1.00, 0.98);
        vec3 cCyanRim = vec3(0.32, 0.95, 1.00);

        vec3 col;

        if (side > 0.0) {
          // DORSAL GLASSWING: celestial lapis -> sapphire -> lagoon blue -> luminous turquoise wingtips
          vec3 cLapis = vec3(0.04, 0.14, 0.36);
          vec3 cSapphire = vec3(0.06, 0.28, 0.62);
          vec3 cLagoon = vec3(0.05, 0.64, 0.74);
          vec3 cTurquoise = vec3(0.16, 0.92, 0.86);

          float tipGrad = smoothstep(0.18, 0.92, a);
          float chordGrad = smoothstep(0.0, 0.75, c);
          col = mix(cLapis, cSapphire, smoothstep(0.04, 0.42, a) + 0.22 * (1.0 - c));
          col = mix(col, cLagoon, smoothstep(0.32, 0.78, a + 0.18 * (1.0 - c) + 0.12 * skinFbm));
          col = mix(col, cTurquoise, smoothstep(0.62, 0.98, a) * 0.78 + smoothstep(0.08, 0.0, c) * 0.38);

          // Iconic oceanic manta sweeping chevron shoulder patches (soft pearly aqua-mint crescents)
          float shoulderBand = exp(-pow((a - 0.24 - 0.18 * c) / 0.11, 2.0)) * smoothstep(0.04, 0.22, c) * smoothstep(0.75, 0.28, c);
          col = mix(col, mix(cLagoon, cMint, 0.55), shoulderBand * (0.48 + 0.25 * skinFbm));

          // Flowing Glasswing stained-glass vein ribs radiating gracefully from shoulder core across wing blade
          float veinCoord = a * 28.0 - c * 4.5 + 0.42 * sin(c * 9.0 + skinFbm * 3.0);
          float ribs = pow(max(0.5 + 0.5 * cos(veinCoord * 3.14159), 0.0), 42.0) * smoothstep(0.14, 0.36, a) * smoothstep(0.02, 0.18, c);
          float ribPulse = 0.6 + 0.4 * sin(uTime * 1.48 - a * 4.2 - c * 1.6);

          // Multi-scale luminous ice-mint constellation rosettes across wings
          float vor1 = voronoi(vec2(a * 16.0, c * 9.5));
          float vor2 = voronoi(vec2(a * 32.0 + 4.2, c * 19.0 - 1.7));
          float dots1 = smoothstep(0.20, 0.05, vor1) * smoothstep(0.14, 0.36, a) * smoothstep(0.95, 0.32, c);
          float dots2 = smoothstep(0.16, 0.03, vor2) * smoothstep(0.24, 0.52, a);
          float constel = (dots1 * 0.85 + dots2 * 0.65) * (0.65 + 0.35 * sin(uTime * 2.1 + a * 12.0));

          // Hairline gold filigree along cranial brow, spinal keel & razor wing edges
          float spineLine = exp(-pow(a / 0.0055, 2.0)) * smoothstep(0.05, 0.22, c) * smoothstep(0.98, 0.72, c);
          float leadEdge = smoothstep(0.034, 0.002, c);
          float trailEdge = smoothstep(0.935, 0.996, c);
          float wingTipRim = smoothstep(0.94, 0.998, a);

          // Subsurface ocean glow & directional illumination
          float hemi = 0.55 + 0.45 * N.y;
          col *= (0.50 * hemi + 0.58 * diffKey + 0.18 * skinFbm);
          col += cLagoon * caust * 0.14 * (0.4 + 0.6 * diffKey);

          // Bioluminescent veins, constellations, & delicate golden highlights
          col += mix(cLagoon, cMint, 0.68) * ribs * 0.58 * ribPulse;
          col += mix(cMint, cIceWhite, 0.65) * constel * 0.76;
          col += cGold * (spineLine * 0.65 + leadEdge * (0.46 + 0.24 * tipGrad) + trailEdge * 0.36 * (0.5 + 0.5 * sin(uTime * 1.48 - a * 5.0)));
          col += cGold * wingTipRim * 0.45;

          // Backlit wing blade translucency & Fresnel glass edge
          float bladeThin = smoothstep(0.26, 0.92, a);
          col += cCyanRim * fres * (0.55 + 0.45 * diffRim) * (0.45 + 0.55 * bladeThin);
          col += mix(cTurquoise, cGold, 0.35) * fresSharp * 0.52;

          // Wet silky pelagic skin specular
          col += vec3(0.88, 0.99, 1.00) * spec * 0.58;
          col += cTurquoise * specSoft * 0.18;
        } else {
          // VENTRAL BELLY: pearly luminous ivory-white with cool aqua border & 5 paired dark curved gill slits
          vec3 cPearl = vec3(0.90, 0.95, 0.98);
          vec3 cOpalescent = vec3(0.76, 0.89, 0.95);
          vec3 cEdgeAqua = vec3(0.18, 0.64, 0.76);
          vec3 cDeepSlate = vec3(0.08, 0.24, 0.44);

          float margin = smoothstep(0.54, 0.98, a) + smoothstep(0.72, 0.99, c) * 0.65;
          col = mix(cPearl, cOpalescent, smoothstep(0.14, 0.62, a) + 0.16 * skinFbm);
          col = mix(col, cEdgeAqua, clamp(margin * 0.78, 0.0, 0.85));
          col = mix(col, cDeepSlate, smoothstep(0.88, 1.0, c) * 0.42);

          // 5 distinct paired curved crescent gill slits on the ventral throat/chest
          float gillMask = 0.0;
          float gillRim = 0.0;
          for (int g = 0; g < 5; g++) {
            float fg = float(g);
            float gc = 0.24 + fg * 0.068;
            float gaCenter = 0.095 - fg * 0.008;
            float gLen = 0.056 - fg * 0.0055;
            float curve = -0.022 * pow((a - gaCenter) / max(gLen, 0.01), 2.0);
            float distC = abs(c - (gc + curve));
            float insideA = smoothstep(gLen + 0.008, gLen - 0.008, abs(a - gaCenter));
            gillMask = max(gillMask, smoothstep(0.013, 0.003, distC) * insideA);
            gillRim = max(gillRim, smoothstep(0.024, 0.010, distC) * insideA);
          }
          vec3 cGillDark = vec3(0.04, 0.13, 0.24);
          vec3 cGillWarm = vec3(0.45, 0.56, 0.68);
          col = mix(col, cGillWarm, gillRim * 0.45);
          col = mix(col, cGillDark, gillMask * 0.92);

          // Subtle ventral wingtip gold edging + delicate lagoon mottling
          float vLead = smoothstep(0.045, 0.002, c);
          float vTrail = smoothstep(0.92, 0.996, c);
          float mot = smoothstep(0.55, 0.85, skinFbm) * smoothstep(0.32, 0.85, a);
          col = mix(col, cEdgeAqua, mot * 0.35);
          col = mix(col, cGold, (vLead * 0.45 + vTrail * 0.25) * (0.5 + 0.5 * a));

          // Soft pearlescent underwater bounce lighting from below
          float bounce = 0.62 + 0.38 * (-N.y * 0.5 + 0.5);
          col *= (0.72 * bounce + 0.32 * diffKey);
          col += cCyanRim * fres * 0.42;
          col += vec3(0.95, 0.99, 1.00) * spec * 0.28;
        }

        gl_FragColor = vec4(clamp(col, 0.0, 1.45), 1.0);
      }
    `,
  });
  const body = new THREE.Mesh(makeWingBodyGeometry(), bodyMat);
  body.renderOrder = 1;
  group.add(body);

  // 2) Additive dorsal bioluminescent flowing streamlines & glowing wing tracery
  const glowShellMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec3 vMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}
      void main() {
        vec3 p = wingPoint(aMeta.x, aMeta.y, 1.0, 0.008);
        vec3 n = wingNormal(aMeta.x, aMeta.y, 1.0, 0.008);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * n);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vMeta = aMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      ${GLSL_NOISE}
      void main() {
        float a = abs(vMeta.x);
        float c = vMeta.y;
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.8);

        // Animated luminous pulse gliding from shoulders -> wingtips
        float wave = pow(max(0.5 + 0.5 * sin(uTime * 1.48 - a * 5.2 - c * 1.4), 0.0), 3.2);
        // Flowing calligraphic chordwise streams (razor-crisp Glasswing tracery)
        float stream = pow(max(0.5 + 0.5 * cos((a * 16.0 - c * 3.1 + 0.35 * sin(c * 7.0)) * 3.14159), 0.0), 48.0);
        float arcBand = exp(-pow((a - 0.52 - 0.24 * c) / 0.009, 2.0)) * smoothstep(0.06, 0.22, c) * smoothstep(0.95, 0.72, c);
        float arcBand2 = exp(-pow((a - 0.72 - 0.16 * c) / 0.008, 2.0)) * smoothstep(0.08, 0.25, c) * smoothstep(0.95, 0.72, c);
        float leadGlow = smoothstep(0.028, 0.002, c) * (0.45 + 0.55 * wave);
        float trailGlow = smoothstep(0.95, 0.996, c) * (0.4 + 0.6 * wave);

        vec3 cCyan = vec3(0.20, 0.94, 0.92);
        vec3 cMint = vec3(0.75, 1.00, 0.93);
        vec3 cGold = vec3(1.00, 0.85, 0.46);

        float lines = (stream * 0.48 + arcBand * 0.52 + arcBand2 * 0.42) * smoothstep(0.10, 0.28, a) * (0.42 + 0.68 * wave);
        float energy = lines + leadGlow * 0.40 + trailGlow * 0.38 + fres * 0.14;
        vec3 col = mix(cCyan, cMint, stream + arcBand * 0.6);
        col = mix(col, cGold, clamp(leadGlow * 0.8 + arcBand2 * 0.55, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(energy, 0.0, 0.72));
      }
    `,
  });
  const glowShell = new THREE.Mesh(makeDorsalGlowShellGeometry(), glowShellMat);
  glowShell.renderOrder = 3;
  group.add(glowShell);

  // 3) Sculpted curled cephalic horn fins (left & right)
  const cephalicMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}
      void main() {
        vec3 p = position;
        float v = aMeta.y;
        float sideSign = aMeta.x;
        // Gentle breathing curl flexing slightly inward/outward with swimming
        float curlWave = sin(uTime * 1.48 + 0.6 - v * 1.4);
        p.x += -sideSign * 0.032 * curlWave * v * v;
        p.y += 0.025 * cos(uTime * 1.48 - v * 1.2) * v;
        // Lock root rigidly to body heave/pitch swim motion
        p = mantaSwimDisp(p, 0.14, 0.04);

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vMeta = aMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        if (dot(N, V) < 0.0) N = -N;
        float v = vMeta.y;
        float u = vMeta.z;
        float fres = pow(max(1.0 - dot(N, V), 0.0), 2.2);

        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        float diff = 0.50 + 0.50 * max(dot(N, Lkey), 0.0);
        float spec = pow(max(dot(reflect(-Lkey, N), V), 0.0), 32.0);

        // Dark sapphire outer shell, pearly turquoise inner curl, champagne-gold horn rim
        vec3 outerBlue = vec3(0.05, 0.22, 0.52);
        vec3 innerPearl = vec3(0.58, 0.90, 0.94);
        vec3 gold = vec3(0.98, 0.84, 0.48);

        vec3 col = mix(innerPearl, outerBlue, smoothstep(0.18, 0.72, u));
        float rim = smoothstep(0.84, 0.99, u) + smoothstep(0.16, 0.01, u) * 0.6 + smoothstep(0.86, 1.0, v) * 0.5;
        col = mix(col, gold, clamp(rim * 0.58, 0.0, 0.82));
        col *= diff;
        col += vec3(0.28, 0.96, 0.98) * fres * 0.58;
        col += vec3(0.92, 1.0, 1.0) * spec * 0.42;
        gl_FragColor = vec4(clamp(col, 0.0, 1.35), 1.0);
      }
    `,
  });
  const cephalic = new THREE.Mesh(makeCephalicFinsGeometry(), cephalicMat);
  cephalic.renderOrder = 1;
  group.add(cephalic);

  // 4) Recessed dark velvety mouth cavity
  const mouthMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}
      void main() {
        vUv = uv;
        vec3 p = mantaSwimDisp(position, 0.06, 0.03);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float depth = smoothstep(0.0, 0.5, abs(vUv.x - 0.5) * 2.0) * 0.5 + smoothstep(0.0, 0.5, abs(vUv.y - 0.5) * 2.0) * 0.5;
        vec3 col = mix(vec3(0.012, 0.03, 0.09), vec3(0.10, 0.24, 0.36), depth);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mouth = new THREE.Mesh(makeMouthGeometry(), mouthMat);
  mouth.renderOrder = 0;
  group.add(mouth);

  // 5) Lateral glossy obsidian eyes with glowing turquoise-gold iris ring
  const eyeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vLocalNorm;
      varying float vSide;
      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}
      void main() {
        vec3 p = mantaSwimDisp(position, 0.145, 0.045);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vLocalNorm = normal;
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vSide = aMeta.x;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vLocalNorm;
      varying float vSide;
      ${GLSL_NOISE}
      void main() {
        vec3 lookDir = safeNorm(vec3(vSide * 0.88, 0.06, 0.46));
        float gaze = dot(safeNorm(vLocalNorm), lookDir);
        float pupil = smoothstep(0.84, 0.90, gaze);
        float irisRing = smoothstep(0.56, 0.72, gaze) * (1.0 - smoothstep(0.80, 0.88, gaze));
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        float spec = pow(max(dot(reflect(-Lkey, N), V), 0.0), 64.0);
        float fres = pow(max(1.0 - dot(N, V), 0.0), 3.0);

        vec3 sclera = vec3(0.03, 0.12, 0.24);
        vec3 irisCol = mix(vec3(0.22, 0.98, 0.88), vec3(1.0, 0.85, 0.45), smoothstep(0.65, 0.80, gaze));
        vec3 col = mix(sclera, irisCol, irisRing * 1.1);
        col = mix(col, vec3(0.005, 0.01, 0.02), pupil);
        col += vec3(0.95, 1.0, 1.0) * spec * 1.1;
        col += vec3(0.32, 0.92, 1.0) * fres * 0.35;
        gl_FragColor = vec4(clamp(col, 0.0, 1.45), 1.0);
      }
    `,
  });
  const eyes = new THREE.Mesh(makeEyesGeometry(), eyeMat);
  eyes.renderOrder = 2;
  group.add(eyes);

  // 6) Paired pelvic fins & swept dorsal fin
  const secFinsMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}
      void main() {
        vec3 p = mantaSwimDisp(position, 0.08, 0.92);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vMeta = aMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        if (dot(N, V) < 0.0) N = -N;
        float v = vMeta.z;
        float fres = pow(max(1.0 - dot(N, V), 0.0), 2.3);
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        float diff = 0.45 + 0.55 * max(dot(N, Lkey), 0.0);
        vec3 base = mix(vec3(0.05, 0.22, 0.52), vec3(0.14, 0.78, 0.82), smoothstep(0.2, 0.95, v));
        vec3 gold = vec3(0.98, 0.84, 0.48);
        vec3 col = mix(base, gold, smoothstep(0.84, 1.0, v) * 0.55) * diff;
        col += vec3(0.32, 0.95, 1.0) * fres * 0.52;
        gl_FragColor = vec4(clamp(col, 0.0, 1.3), 1.0);
      }
    `,
  });
  const secFins = new THREE.Mesh(makeSecondaryFinsGeometry(), secFinsMat);
  secFins.renderOrder = 1;
  group.add(secFins);

  // 7) Long graceful curling tapered whip tail (z = -1.16 to z = -5.0)
  const tailMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta; // (v 0..1, u 0..1, rad)
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}

      vec3 tailCenter(float v) {
        float z = -0.88 - v * 4.12;
        float phase = uTime * 1.48;
        // Graceful S-whip curving laterally & vertically trailing swim heave
        float swayX = sin(phase * 0.88 - v * 4.2) * (0.04 + 0.54 * pow(v, 1.35)) + 0.14 * sin(v * 3.14159) * cos(uTime * 0.45);
        float swayY = cos(phase - v * 3.6) * (0.03 + 0.44 * pow(v, 1.25)) + 0.12 * sin(phase + 0.95) - 0.14 * v * v;
        return vec3(swayX, swayY, z);
      }

      void main() {
        float v = aMeta.x;
        float u = aMeta.y;
        float rad = aMeta.z;
        float a = u * 6.2831853;
        vec3 c0 = tailCenter(v);
        vec3 c1 = tailCenter(min(1.0, v + 0.02));
        vec3 tang = safeNorm(c0 - c1);
        vec3 upRef = vec3(0.0, 1.0, 0.0);
        vec3 right = safeNorm(cross(upRef, tang));
        vec3 up = safeNorm(cross(tang, right));
        float ovalY = 1.0 + 0.22 * (1.0 - v);
        vec3 offset = right * (rad * cos(a)) + up * (rad * ovalY * sin(a));
        vec3 p = c0 + offset;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * offset);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vMeta = aMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vMeta;
      ${GLSL_NOISE}
      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        float v = vMeta.x;
        float a = vMeta.y * 6.2831853;
        float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 2.2);
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        float diff = 0.45 + 0.55 * max(dot(N, Lkey), 0.0);
        float spec = pow(max(dot(reflect(-Lkey, N), V), 0.0), 34.0);

        float dorsal = smoothstep(-0.15, 0.35, sin(a));
        float pulse = pow(max(0.5 + 0.5 * sin(uTime * 2.2 - v * 9.0), 0.0), 3.0);
        vec3 cTop = mix(vec3(0.04, 0.16, 0.40), vec3(0.18, 0.90, 0.86), smoothstep(0.35, 0.96, v));
        vec3 cBot = mix(vec3(0.84, 0.92, 0.96), vec3(0.32, 0.78, 0.86), v);
        vec3 col = mix(cBot, cTop, dorsal) * diff;
        // Luminous gold/mint node pulse down the tail whip
        float spine = pow(max(sin(a), 0.0), 10.0);
        col += mix(vec3(0.68, 1.0, 0.92), vec3(1.0, 0.86, 0.48), v) * spine * (0.35 + 0.55 * pulse);
        col += vec3(0.30, 0.95, 1.0) * fres * 0.55;
        col += vec3(0.95, 1.0, 1.0) * spec * 0.32;
        gl_FragColor = vec4(clamp(col, 0.0, 1.35), 1.0);
      }
    `,
  });
  const tail = new THREE.Mesh(makeTailGeometry(), tailMat);
  tail.renderOrder = 1;
  group.add(tail);

  // 8) Whisper-thin trailing bioluminescent wake veil behind wing edges
  const veilMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec2 vUv;
      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}
      void main() {
        float s = aMeta.x;
        float v = aMeta.y;
        float a = abs(s);
        vec3 edge = wingPoint(s, 0.995, 1.0, 0.0);
        float ripple = sin(uTime * 2.8 - a * 9.0 - v * 6.0) * 0.045 * v;
        vec3 p = edge + vec3(0.0, ripple, -v * (0.28 + 0.16 * sin(a * 3.14159)));
        vUv = vec2(a, v);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float a = vUv.x;
        float v = vUv.y;
        float fade = pow(max(1.0 - v, 0.0), 2.1) * smoothstep(0.14, 0.32, a) * smoothstep(1.0, 0.88, a);
        float shimmer = 0.55 + 0.45 * sin(uTime * 1.48 - a * 6.0 - v * 4.0);
        vec3 col = mix(vec3(0.18, 0.92, 0.92), vec3(0.95, 0.88, 0.62), v * 0.45);
        gl_FragColor = vec4(col, fade * shimmer * 0.30);
      }
    `,
  });
  const veil = new THREE.Mesh(makeTrailingVeilGeometry(), veilMat);
  veil.renderOrder = 4;
  group.add(veil);

  // 9) Luminous ice-mint constellation dust points anchored directly to the dorsal wings & tail
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aMeta; // (size, seed, hueMix, extra)
      varying vec3 vColor;
      varying float vAlpha;
      ${GLSL_NOISE}
      ${GLSL_MANTA_FUNC}

      vec3 tailSimple(float v) {
        float z = -0.88 - v * 4.12;
        float phase = uTime * 1.48;
        float swayX = sin(phase * 0.88 - v * 4.2) * (0.04 + 0.54 * pow(v, 1.35)) + 0.14 * sin(v * 3.14159) * cos(uTime * 0.45);
        float swayY = cos(phase - v * 3.6) * (0.03 + 0.44 * pow(v, 1.25)) + 0.12 * sin(phase + 0.95) - 0.14 * v * v;
        return vec3(swayX, swayY + 0.035 * (1.0 - v * 0.7), z);
      }

      void main() {
        vec3 p;
        float tw;
        if (position.z < 0.5) {
          p = wingPoint(position.x, position.y, 1.0, 0.015);
          tw = 0.45 + 0.55 * sin(uTime * 2.2 + aMeta.y * 2.0 + abs(position.x) * 4.0);
        } else {
          p = tailSimple(position.y);
          tw = 0.45 + 0.55 * sin(uTime * 2.6 - position.y * 7.0 + aMeta.y);
        }
        vColor = mix(vec3(0.66, 1.00, 0.92), vec3(1.00, 0.89, 0.56), smoothstep(0.65, 1.0, aMeta.z));
        vAlpha = tw * (0.45 + 0.45 * aMeta.w);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(1.5, -mv.z);
        gl_PointSize = clamp(aMeta.x * (8.5 / dist), 1.4, 10.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r2 = dot(c, c);
        float glow = exp(-r2 * 18.0) * 0.45 + exp(-r2 * 72.0) * 0.92;
        gl_FragColor = vec4(vColor, glow * vAlpha);
      }
    `,
  });
  const stars = new THREE.Points(makeConstellationPointsGeometry(), starMat);
  stars.renderOrder = 4;
  group.add(stars);

  return {
    group,
    update(t) {
      timeUniform.value = t;
    },
  };
}
