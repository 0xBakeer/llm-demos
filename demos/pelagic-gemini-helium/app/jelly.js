import * as THREE from "./three.js";

const TAU = Math.PI * 2.0;

// Shared GLSL noise & safe math helpers
const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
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
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = rot * p * 2.04 + vec2(13.7, 7.1);
    a *= 0.48;
  }
  return s;
}

vec3 safeNorm(vec3 v) {
  float l = length(v);
  return l > 1e-5 ? v / l : vec3(0.0, 1.0, 0.0);
}
`;

// Shared bell kinematic profile so outer dome, inner subumbrella, meridian veins,
// rim lace, dome speckles, and tentacle roots move as ONE seamless living organism.
const GLSL_BELL_FUNC = /* glsl */ `
uniform float uTime;

// Asymmetric jellyfish propulsion wave: brisk contraction, slow billowing relaxation
float jellyPulse(float phase) {
  float s = sin(phase - 0.36 * sin(phase));
  return s;
}

vec3 bellPoint(float theta, float u, float layerOffset) {
  float phase = uTime * 1.62;
  float uCl = clamp(u, 0.0, 1.0);

  // Base pelagic dome: apex crown at y = 2.28, center near y = 1.05, rim near y = 0.76, max r = 1.52
  float baseArch = sin(uCl * 1.68);
  float baseR = 1.52 * pow(max(baseArch, 0.0), 0.78);
  // Subtle flare near the skirt margin so scallops fan gracefully outward
  float flare = smoothstep(0.68, 1.0, uCl);
  baseR += flare * 0.19 * (uCl - 0.68) / 0.32;

  float baseY = 1.05 + 1.23 * cos(uCl * 1.66) - 0.17 * pow(uCl, 2.4);
  // Crown sits cleanly at 2.28 and rim settles right around y = 0.76
  float rimShift = smoothstep(0.76, 1.0, uCl) * 0.015;
  baseY += rimShift;

  // Traveling azimuthal wave around the rim + radial contraction wave crown -> margin
  float rimWave = sin(phase - theta * 1.0) * 0.032 + sin(phase * 1.3 - theta * 3.0) * 0.014;
  float travel = jellyPulse(phase - uCl * 1.28 + rimWave * 2.5);
  float bellBreath = jellyPulse(phase - 0.25);

  // Radial expansion/contraction grows strongly toward the scalloped rim
  float rPulse = mix(0.02, 0.175, pow(uCl, 1.35)) * travel;
  // Vertical compression/elongation in phase opposition to radial expansion
  float yPulse = -0.14 * bellBreath * (1.0 - uCl * 0.85) + 0.09 * travel * pow(uCl, 2.0);

  // 16 soft organic rounded umbrella lappets (scallops) + gentle 32 secondary undulation
  float lappet16 = cos(theta * 16.0);
  float lappet32 = cos(theta * 32.0 + 0.25 * sin(theta * 4.0));
  float organicVar = 0.90 + 0.18 * sin(theta * 3.0 + 0.7) * sin(theta * 5.0 - 0.4);
  float scallopMask = smoothstep(0.58, 1.0, uCl);
  scallopMask = scallopMask * scallopMask;

  // Rounded scalloped rim drop & soft bell flare (no spiky sharp points)
  float scallopR = scallopMask * (0.062 * lappet16 + 0.010 * lappet32) * organicVar;
  float scallopY = scallopMask * (-0.056 * lappet16 - 0.008 * lappet32) * organicVar;
  // Subtle billowing vertical rim wave traveling around the perimeter
  float azimuthY = scallopMask * (0.038 * sin(phase - theta * 2.0) + 0.016 * sin(phase * 1.2 + theta * 3.0));

  // Mesoglea thickness: thick translucent glass dome at crown, razor-delicate at margin
  float wallThick = layerOffset * mix(1.0, 0.16, pow(uCl, 1.7));

  float r = max(0.002, baseR * (1.0 + rPulse) + scallopR + wallThick);
  float y = baseY + yPulse + scallopY + azimuthY + wallThick * 0.55 * cos(uCl * 1.45);

  // Very subtle organic sway of the upper crown so it feels weightless
  float swayX = 0.028 * sin(uTime * 0.75 + uCl * 1.2) * (1.0 - uCl * 0.5);
  float swayZ = 0.024 * cos(uTime * 0.62 + uCl * 1.1) * (1.0 - uCl * 0.5);

  return vec3(r * cos(theta) + swayX, y, r * sin(theta) + swayZ);
}

vec3 bellNormal(float theta, float u, float layerOffset) {
  float eu = 0.008;
  float ea = 0.012;
  float u0 = max(0.001, u - eu);
  float u1 = min(0.999, u + eu);
  vec3 p0 = bellPoint(theta, u, layerOffset);
  vec3 pu = bellPoint(theta, u1, layerOffset) - bellPoint(theta, u0, layerOffset);
  vec3 pa = bellPoint(theta + ea, u, layerOffset) - bellPoint(theta - ea, u, layerOffset);
  // Outward normal: dP/dtheta x dP/du points radially outward on (r cos t, y(u), r sin t)
  vec3 n = cross(pa, pu);
  if (u < 0.02) {
    n = mix(vec3(0.0, 1.0, 0.0), safeNorm(n), u / 0.02);
  }
  return safeNorm(n);
}
`;

// Helper: build indexed parametric grid geometry storing (theta, u, layer) in position
function makeBellGrid(segTheta, segU, layerFlag) {
  const geo = new THREE.BufferGeometry();
  const verts = [];
  const uvs = [];
  const idx = [];
  for (let j = 0; j <= segU; j++) {
    const u = j / segU;
    for (let i = 0; i <= segTheta; i++) {
      const f = i / segTheta;
      const theta = f * TAU;
      verts.push(theta, u, layerFlag);
      uvs.push(f, u);
    }
  }
  const stride = segTheta + 1;
  for (let j = 0; j < segU; j++) {
    for (let i = 0; i < segTheta; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

// Helper: build batched 6 central crinkled silk oral arms
function makeOralArmsGeometry() {
  const arms = 6;
  const segW = 16;
  const segL = 96;
  const verts = [];
  const attr = []; // (across -1..1, along 0..1, armIndex)
  const meta = []; // (length, baseRadius, twistRate, widthScale)
  const idx = [];

  for (let a = 0; a < arms; a++) {
    const isOuter = a % 2 === 0;
    const baseAngle = (a / arms) * TAU + (isOuter ? 0.12 : 0.0);
    const armLen = isOuter
      ? 3.18 + 0.18 * Math.sin(a * 2.1)
      : 2.52 + 0.16 * Math.cos(a * 1.7);
    const baseRad = isOuter ? 0.34 : 0.21;
    const twist = (a % 2 === 0 ? 1.0 : -1.0) * (1.85 + 0.25 * (a % 3));
    const widthScale = isOuter ? 0.36 : 0.30;
    const start = verts.length / 3;

    for (let j = 0; j <= segL; j++) {
      const v = j / segL;
      for (let i = 0; i <= segW; i++) {
        const w = (i / segW) * 2.0 - 1.0;
        verts.push(baseAngle, v, w);
        attr.push(w, v, a);
        meta.push(armLen, baseRad, twist, widthScale);
      }
    }
    const stride = segW + 1;
    for (let j = 0; j < segL; j++) {
      for (let i = 0; i < segW; i++) {
        const p0 = start + j * stride + i;
        const p1 = p0 + 1;
        const p2 = p0 + stride;
        const p3 = p2 + 1;
        idx.push(p0, p2, p1, p1, p2, p3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aAttr", new THREE.Float32BufferAttribute(attr, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 4));
  geo.setIndex(idx);
  return geo;
}

// Helper: build batched sinuous ribbon filaments (cross-bladed so visible from every azimuth)
function makeTentaclesGeometry() {
  const verts = [];
  const params = []; // (len, seed, width, attachU)
  const sideAttr = []; // (across -1..1, along 0..1, bladeAngle, kind 0=primary 1=marginal)
  const idx = [];

  function addFilament(theta, len, seed, width, attachU, segs, blades, kind) {
    for (let b = 0; b < blades; b++) {
      const bladeAngle = b * (Math.PI / blades);
      const start = verts.length / 3;
      for (let j = 0; j <= segs; j++) {
        const v = j / segs;
        for (let i = 0; i < 2; i++) {
          const w = i === 0 ? -1.0 : 1.0;
          verts.push(theta, v, w);
          params.push(len, seed, width, attachU);
          sideAttr.push(w, v, bladeAngle, kind);
        }
      }
      for (let j = 0; j < segs; j++) {
        const p0 = start + j * 2;
        idx.push(p0, p0 + 2, p0 + 1, p0 + 1, p0 + 2, p0 + 3);
      }
    }
  }

  // Deterministic pseudo-random helper for consistent curated layout
  let rng = 1337;
  const rand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  // 48 long sinuous primary tentacles clustered near scalloped notches & inner ring
  const primCount = 48;
  for (let i = 0; i < primCount; i++) {
    const theta = (i / primCount) * TAU + (rand() - 0.5) * 0.05;
    const isLong = i % 3 === 0;
    const len = isLong
      ? 3.15 + rand() * 0.52 // reaches y ~ -2.75!
      : 2.05 + rand() * 1.15;
    const width = isLong ? 0.017 + rand() * 0.008 : 0.011 + rand() * 0.006;
    const attachU = 0.96 + rand() * 0.035;
    addFilament(theta, len, i * 1.73 + rand() * 5.0, width, attachU, 56, 2, 0.0);
  }

  // 48 delicate short marginal fringe filaments nestled around the outer scallop edges
  const fringeCount = 48;
  for (let i = 0; i < fringeCount; i++) {
    const theta = ((i + 0.5) / fringeCount) * TAU + (rand() - 0.5) * 0.04;
    const len = 0.72 + rand() * 0.95;
    const width = 0.0085 + rand() * 0.004;
    const attachU = 0.99;
    addFilament(theta, len, 100.0 + i * 2.17 + rand() * 3.0, width, attachU, 24, 1, 1.0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aParam", new THREE.Float32BufferAttribute(params, 4));
  geo.setAttribute("aSide", new THREE.Float32BufferAttribute(sideAttr, 4));
  geo.setIndex(idx);
  return geo;
}

// Helper: build internal glowing 4-lobed horseshoe gonads + fluted gastric pouch + 4 radial pillars
function makeInternalOrgansGeometry() {
  const verts = [];
  const meta = []; // (partId: 0=gonad, 1=stomach, 2=pillar, localU, localV)
  const idx = [];

  // 1) 4-lobed soft ruffled clover gonad petals nestled high inside the upper dome
  const segU = 96;
  const segV = 20;
  const startG = 0;
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    const phi = v * TAU;
    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const theta = u * TAU;
      // Soft undulating organic clover ribbon tucked inside dome crown
      const petal = 0.44 + 0.26 * Math.pow(Math.abs(Math.cos(theta * 2.0)), 1.35) + 0.04 * Math.sin(theta * 12.0);
      const ruffle = 0.024 * Math.sin(theta * 24.0 + v * 6.0);
      const tubeR = 0.072 * (0.75 + 0.35 * Math.sin(phi * 2.0)) + ruffle;
      const r = petal + tubeR * Math.cos(phi);
      const y = 1.62 + tubeR * Math.sin(phi) * 1.45 - 0.22 * Math.pow(petal, 1.8) + 0.035 * Math.cos(theta * 4.0);
      verts.push(r * Math.cos(theta), y, r * Math.sin(theta));
      meta.push(0.0, u, v);
    }
  }
  const strideG = segU + 1;
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = startG + j * strideG + i;
      idx.push(a, a + strideG, a + 1, a + 1, a + strideG, a + strideG + 1);
    }
  }

  // 2) Central fluted glowing gastric lantern / manubrium core
  const segSU = 48;
  const segSV = 24;
  const startS = verts.length / 3;
  for (let j = 0; j <= segSV; j++) {
    const v = j / segSV;
    for (let i = 0; i <= segSU; i++) {
      const u = i / segSU;
      const theta = u * TAU;
      const flute = 1.0 + 0.22 * Math.cos(theta * 8.0) * Math.sin(v * Math.PI) + 0.10 * Math.cos(theta * 16.0);
      const r = 0.42 * Math.sin(v * Math.PI * 0.92 + 0.12) * flute * (1.0 - 0.22 * v);
      const y = 1.78 - v * 0.88;
      verts.push(r * Math.cos(theta), y, r * Math.sin(theta));
      meta.push(1.0, u, v);
    }
  }
  const strideS = segSU + 1;
  for (let j = 0; j < segSV; j++) {
    for (let i = 0; i < segSU; i++) {
      const a = startS + j * strideS + i;
      idx.push(a, a + strideS, a + 1, a + 1, a + strideS, a + strideS + 1);
    }
  }

  // 3) 4 curved glowing inner core ribbons connecting apex to oral arm bases
  for (let k = 0; k < 4; k++) {
    const baseA = (k / 4) * TAU + Math.PI * 0.25;
    const pSegU = 10;
    const pSegV = 22;
    const startP = verts.length / 3;
    for (let j = 0; j <= pSegV; j++) {
      const v = j / pSegV;
      const twistA = baseA + v * 0.55;
      const dist = 0.18 + 0.34 * Math.sin(v * Math.PI * 0.85);
      const y = 1.92 - v * 1.15;
      const w = 0.08 + 0.06 * Math.sin(v * Math.PI);
      for (let i = 0; i <= pSegU; i++) {
        const u = i / pSegU;
        const a = twistA + (u - 0.5) * 0.9 * (w / Math.max(dist, 0.15));
        const r = dist + 0.045 * Math.sin(u * Math.PI);
        verts.push(r * Math.cos(a), y, r * Math.sin(a));
        meta.push(2.0, u, v);
      }
    }
    const strideP = pSegU + 1;
    for (let j = 0; j < pSegV; j++) {
      for (let i = 0; i < pSegU; i++) {
        const a = startP + j * strideP + i;
        idx.push(a, a + strideP, a + 1, a + 1, a + strideP, a + strideP + 1);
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

// Helper: radial canals radiating inside the bell + circular canal right inside margin
function makeRadialCanalsGeometry() {
  const verts = [];
  const meta = []; // (across -1..1, u 0..1, canalType 0=radial 1=ring)
  const idx = [];
  const count = 16;
  const segL = 32;

  for (let c = 0; c < count; c++) {
    const theta = (c / count) * TAU;
    const isMajor = c % 2 === 0;
    const halfW = isMajor ? 0.022 : 0.013;
    const start = verts.length / 3;
    for (let j = 0; j <= segL; j++) {
      const u = 0.08 + (j / segL) * 0.89;
      for (let i = 0; i < 2; i++) {
        const w = i === 0 ? -1.0 : 1.0;
        verts.push(theta + w * halfW / Math.max(0.2, Math.sin(u * 1.5)), u, w);
        meta.push(w, u, isMajor ? 0.0 : 0.5);
      }
    }
    for (let j = 0; j < segL; j++) {
      const a = start + j * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  // Scalloped ring canal ribbon around u = 0.90..0.94
  const segR = 128;
  const startR = verts.length / 3;
  for (let i = 0; i <= segR; i++) {
    const theta = (i / segR) * TAU;
    for (let j = 0; j < 2; j++) {
      const u = j === 0 ? 0.885 : 0.935;
      verts.push(theta, u, j === 0 ? -1.0 : 1.0);
      meta.push(j === 0 ? -1.0 : 1.0, u, 1.0);
    }
  }
  for (let i = 0; i < segR; i++) {
    const a = startR + i * 2;
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setIndex(idx);
  return geo;
}

// Helper: rim lace frill hugging the scalloped margin
function makeRimLaceGeometry() {
  const segT = 192;
  const segH = 6;
  const verts = [];
  const uvs = [];
  const idx = [];
  for (let j = 0; j <= segH; j++) {
    const v = j / segH;
    for (let i = 0; i <= segT; i++) {
      const f = i / segT;
      verts.push(f * TAU, v, 0.0);
      uvs.push(f, v);
    }
  }
  const stride = segT + 1;
  for (let j = 0; j < segH; j++) {
    for (let i = 0; i < segT; i++) {
      const a = j * stride + i;
      idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

// Helper: luminous pearlescent dome speckles + drifting tentacle nematocyst pearls
function makeSpecklePointsGeometry() {
  const verts = [];
  const meta = []; // (kind: 0=dome, 1=tentacle, size, seed, extra)
  let rng = 4242;
  const rand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  // 1,600 pearlescent speckles mapped precisely on the pulsing bell dome
  for (let i = 0; i < 1600; i++) {
    const theta = rand() * TAU;
    // Denser on mid-dome shoulders and along meridian bands
    const bandBias = Math.pow(rand(), 0.72);
    const u = 0.08 + bandBias * 0.90;
    const isMeridian = rand() < 0.36;
    const snappedTheta = isMeridian
      ? (Math.round((theta / TAU) * 32.0) / 32.0) * TAU + (rand() - 0.5) * 0.025
      : theta;
    verts.push(snappedTheta, u, 0.0);
    meta.push(0.0, 2.0 + Math.pow(rand(), 2.2) * 5.2, rand() * TAU, isMeridian ? 1.0 : 0.0);
  }

  // 900 tiny glowing nematocyst pearls running along the 48 primary tentacles
  for (let i = 0; i < 900; i++) {
    const tIdx = i % 48;
    const theta = (tIdx / 48) * TAU;
    const isLong = tIdx % 3 === 0;
    const len = isLong ? 3.22 : 2.55;
    const v = 0.04 + rand() * 0.93;
    verts.push(theta, v, len);
    meta.push(1.0, 1.8 + Math.pow(rand(), 2.0) * 4.5, tIdx * 1.73, rand());
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("aMeta", new THREE.Float32BufferAttribute(meta, 4));
  return geo;
}

export function makeJelly() {
  const group = new THREE.Group();
  const timeUniform = { value: 0.0 };

  // 1) Internal luminous organs (4-lobed clover gonads + gastric lantern + pillars)
  const organMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec3 aMeta;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vMeta;
      varying vec3 vViewDir;

      ${GLSL_NOISE}

      void main() {
        vec3 p = position;
        float phase = uTime * 1.62 - 0.55;
        float breathe = sin(phase - 0.32 * sin(phase));
        // Gentle coupled contraction around bell core (0, 1.38, 0)
        float radScale = 1.0 + 0.085 * breathe;
        p.xz *= radScale;
        p.y = 1.38 + (p.y - 1.38) * (1.0 - 0.055 * breathe);
        // Subtle organic undulation
        float w = sin(uTime * 2.1 + aMeta.y * 12.566 + aMeta.z * 6.283) * 0.018;
        p += normal * w;
        p.x += 0.024 * sin(uTime * 0.75);
        p.z += 0.020 * cos(uTime * 0.62);

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = safeNorm(mat3(modelMatrix) * normal);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vMeta = aMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vMeta;
      varying vec3 vViewDir;

      ${GLSL_NOISE}

      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        float ndv = abs(dot(N, V));
        float fres = pow(max(1.0 - ndv, 0.0), 2.1);

        float pulse = 0.85 + 0.25 * sin(uTime * 1.62 - 0.45 + vMeta.y * 12.566);
        float cell = fbm(vec2(vMeta.y * 18.0, vMeta.z * 14.0 + uTime * 0.14));

        // Incandescent molten amber-gold heart melting smoothly into vermilion-rose petals
        vec3 deepRose = vec3(0.84, 0.12, 0.30);
        vec3 ember = vec3(1.00, 0.36, 0.10);
        vec3 gold = vec3(1.00, 0.84, 0.48);

        vec3 col = mix(deepRose, ember, clamp(cell * 1.05 + 0.30, 0.0, 1.0));
        col = mix(col, gold, smoothstep(0.32, 0.88, 1.0 - ndv * 0.72) * 0.76 + (1.0 - vMeta.z) * 0.18);

        // Soft volumetric inner glow (edges dissolve smoothly like glowing tissue!)
        float coreBoost = vMeta.x < 0.5 ? (0.88 + 0.38 * pow(max(ndv, 0.0), 1.4)) : 1.12;
        col *= (0.72 + 0.48 * ndv + 0.36 * fres) * pulse * coreBoost;

        float softEdge = pow(max(ndv, 0.0), 0.75);
        float alpha = (vMeta.x < 0.5 ? 0.62 : (vMeta.x < 1.5 ? 0.72 : 0.48)) * (0.45 + 0.55 * softEdge);
        gl_FragColor = vec4(clamp(col, 0.0, 1.45), alpha);
      }
    `,
  });
  const organs = new THREE.Mesh(makeInternalOrgansGeometry(), organMat);
  organs.renderOrder = 1;
  group.add(organs);

  // 2) Glowing radial canals + circular canal inside the bell
  const canalMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      varying vec3 vMeta;
      varying float vTheta;
      ${GLSL_NOISE}
      ${GLSL_BELL_FUNC}
      void main() {
        vec3 p = bellPoint(position.x, position.y, -0.028);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vMeta = aMeta;
        vTheta = position.x;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vMeta;
      varying float vTheta;
      void main() {
        float across = abs(vMeta.x);
        float soft = exp(-across * across * 3.8);
        // Bioluminescent traveling pulse from apex out to ring canal
        float travel = pow(max(0.5 + 0.5 * sin(uTime * 1.62 * 2.0 - vMeta.y * 6.5 - vTheta * 0.5), 0.0), 3.0);
        float ringWave = 0.55 + 0.45 * sin(uTime * 1.62 - vTheta * 1.0);
        vec3 cGold = vec3(1.00, 0.86, 0.54);
        vec3 cTangerine = vec3(1.00, 0.46, 0.22);
        vec3 col = mix(cTangerine, cGold, 0.45 + 0.55 * travel);
        float strength = vMeta.z > 0.75 ? 0.52 * ringWave : (vMeta.z < 0.25 ? 0.46 : 0.28) * (0.55 + 0.75 * travel);
        float fadeEnd = smoothstep(0.06, 0.16, vMeta.y) * smoothstep(0.99, 0.90, vMeta.y);
        float alpha = soft * strength * (vMeta.z > 0.75 ? 1.0 : fadeEnd);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const canals = new THREE.Mesh(makeRadialCanalsGeometry(), canalMat);
  canals.renderOrder = 2;
  group.add(canals);

  // 3) 6 central twisting, richly ruffled crinkled-silk oral arms (coral pink / sunset rose / champagne edges)
  const oralMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec3 aAttr;
      attribute vec4 aMeta;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vAttr;
      varying float vArmSeed;

      ${GLSL_NOISE}

      vec3 oralPos(float baseAngle, float v, float w, float armLen, float baseRad, float twist, float wScale, float armIdx) {
        float phase = uTime * 1.62;
        // Root pulses seamlessly with subumbrella core
        float pulse = sin(phase - 0.35 * sin(phase) - v * 2.65);
        float rootBreath = sin(phase - 0.35 * sin(phase));

        float rBase = baseRad * (1.0 + 0.16 * rootBreath * (1.0 - v * 0.7)) * (1.0 - 0.32 * v);
        float spinAngle = baseAngle + v * twist + 0.42 * sin(uTime * 0.85 + armIdx * 1.3 - v * 3.1);

        // Sinuous trailing wave carried down the oral arms
        float swayAmp = pow(v, 1.35) * 0.46;
        vec2 sway = vec2(
          sin(phase * 0.82 - v * 4.2 + armIdx * 1.15) * swayAmp + 0.12 * v * cos(uTime * 0.52 + armIdx),
          cos(phase * 0.74 - v * 3.8 + armIdx * 1.55) * swayAmp * 0.85
        );

        vec3 center = vec3(
          rBase * cos(spinAngle) + sway.x,
          1.08 - v * armLen + 0.08 * pulse * (1.0 - v * 0.35),
          rBase * sin(spinAngle) + sway.y
        );

        // Width profile: lush full crinkled ribbon near middle, tapering delicately to silk tip
        float widthEnv = sin(min(v * 0.88 + 0.12, 1.0) * 3.14159);
        widthEnv = pow(max(widthEnv, 0.0), 0.62) * (1.0 - 0.16 * v);
        float halfWidth = wScale * (0.28 + 0.72 * widthEnv);

        // Multi-octave silk frill / hyperbolic pleating growing rapidly near margins (|w| -> 1)
        float edgeMask = pow(abs(w), 1.35);
        float ruff1 = sin(v * 26.0 - phase * 1.65 + armIdx * 2.1 + w * 2.5);
        float ruff2 = sin(v * 58.0 - phase * 2.1 + armIdx * 3.7 - w * 4.2);
        float ruff3 = cos(v * 94.0 + w * 7.0 - phase * 2.8);
        float crinkle = edgeMask * (0.068 * ruff1 + 0.032 * ruff2 + 0.014 * ruff3);

        // Ribbon tangent basis rotating helically along arm length
        float ribAngle = spinAngle + 1.5708 + v * twist * 1.45;
        vec3 sideDir = vec3(cos(ribAngle), 0.12 * ruff1 * edgeMask, sin(ribAngle));
        vec3 normDir = vec3(-sin(ribAngle), 0.0, cos(ribAngle));

        // Slight cupped V-channel so each oral arm reads as rich folded silk from all angles
        float foldZ = -0.055 * (1.0 - w * w) * widthEnv + crinkle;
        float foldW = w * halfWidth * (1.0 + 0.14 * edgeMask * ruff1);

        return center + sideDir * foldW + normDir * foldZ + vec3(0.0, -0.03 * abs(w) * ruff2 * widthEnv, 0.0);
      }

      void main() {
        float baseAngle = position.x;
        float v = position.y;
        float w = position.z;
        float armIdx = aAttr.z;
        vec3 p = oralPos(baseAngle, v, w, aMeta.x, aMeta.y, aMeta.z, aMeta.w, armIdx);

        float dv = 0.008;
        float dw = 0.04;
        vec3 pv = oralPos(baseAngle, min(1.0, v + dv), w, aMeta.x, aMeta.y, aMeta.z, aMeta.w, armIdx) -
                  oralPos(baseAngle, max(0.0, v - dv), w, aMeta.x, aMeta.y, aMeta.z, aMeta.w, armIdx);
        vec3 pw = oralPos(baseAngle, v, min(1.0, w + dw), aMeta.x, aMeta.y, aMeta.z, aMeta.w, armIdx) -
                  oralPos(baseAngle, v, max(-1.0, w - dw), aMeta.x, aMeta.y, aMeta.z, aMeta.w, armIdx);

        vec3 n = safeNorm(cross(pw, pv));
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * n);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vAttr = aAttr;
        vArmSeed = armIdx;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec3 vAttr;
      varying float vArmSeed;

      ${GLSL_NOISE}

      void main() {
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        if (dot(N, V) < 0.0) N = -N;

        float w = vAttr.x;
        float v = vAttr.y;
        float edge = abs(w);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(max(1.0 - ndv, 0.0), 1.9);

        // Lighting matching main.js directional rig
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        vec3 Lrim = safeNorm(vec3(-3.0, 1.0, -4.0));
        float diff = 0.45 + 0.55 * max(dot(N, Lkey), 0.0);
        // Backlit silk subsurface glow
        float backLit = pow(max(dot(-V, Lkey), 0.0) * 0.4 + max(dot(N, Lrim), 0.0) * 0.65, 1.8);
        float spec = pow(max(dot(reflect(-Lkey, N), V), 0.0), 22.0);

        // Delicate pleated silk micro-striations
        float pleats = 0.5 + 0.5 * sin(v * 72.0 + w * 11.0 + vArmSeed * 3.1);
        float silkNoise = fbm(vec2(w * 7.5 + vArmSeed * 2.3, v * 22.0));

        // Saturated coral pink, sunset rose folds, glowing champagne-apricot ruffled hem
        vec3 deepMagenta = vec3(0.82, 0.12, 0.36);
        vec3 coralPink = vec3(1.00, 0.30, 0.48);
        vec3 sunsetRose = vec3(1.00, 0.52, 0.56);
        vec3 champagne = vec3(1.00, 0.86, 0.58);
        vec3 warmGlow = vec3(1.00, 0.54, 0.22);

        vec3 col = mix(deepMagenta, coralPink, smoothstep(0.0, 0.65, 1.0 - v * 0.35 + 0.25 * pleats));
        col = mix(col, sunsetRose, smoothstep(0.28, 0.88, edge) * 0.62 + 0.18 * silkNoise);
        // Warm glow descending from bell core along upper oral arms
        col = mix(col, warmGlow, (1.0 - smoothstep(0.0, 0.38, v)) * 0.58);
        // Crisp luminous champagne-gold margin lining on crinkled edge
        float hem = smoothstep(0.72, 0.99, edge);
        col = mix(col, champagne, hem * (0.68 + 0.32 * pleats));

        // Flowing bioluminescent wave traveling downward
        float wave = pow(max(0.5 + 0.5 * sin(uTime * 1.62 - v * 7.0 + vArmSeed * 0.7), 0.0), 4.0);
        col *= diff * (0.85 + 0.25 * wave);
        col += vec3(1.00, 0.62, 0.44) * backLit * 0.38;
        col += vec3(0.32, 0.90, 1.00) * fres * max(dot(N, Lrim), 0.0) * 0.26;
        col += champagne * fres * 0.55;
        col += vec3(1.0, 0.92, 0.78) * spec * 0.22;

        // Rich silk core opacity tapering to gossamer sheer edges & tips
        float tipFade = 1.0 - smoothstep(0.78, 1.0, v);
        float alpha = mix(0.72, 0.24, pow(edge, 1.8)) * (0.65 + 0.35 * fres) + hem * 0.26;
        alpha *= (0.28 + 0.72 * tipFade);
        gl_FragColor = vec4(clamp(col, 0.0, 1.35), clamp(alpha, 0.0, 0.92));
      }
    `,
  });
  const oralArms = new THREE.Mesh(makeOralArmsGeometry(), oralMat);
  oralArms.renderOrder = 3;
  group.add(oralArms);

  // 4) Batched long fine sinuous filament tentacles + delicate marginal fringe
  const tentacleMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aParam; // (len, seed, width, attachU)
      attribute vec4 aSide;  // (across -1..1, along 0..1, bladeAngle, kind)
      varying vec4 vInfo;    // (along, across, seed, kind)
      varying float vLit;

      ${GLSL_NOISE}
      ${GLSL_BELL_FUNC}

      vec3 tentaclePos(float theta, float v, float len, float seed, float attachU, float kind) {
        vec3 root = bellPoint(theta, attachU, kind > 0.5 ? 0.01 : -0.02);
        // Velocity-coupled whip wave delayed smoothly along filament length
        float phase = uTime * 1.62;
        float rootDelay = phase - v * (kind > 0.5 ? 2.4 : 4.6) + seed * 0.35;
        float driftScale = pow(v, 1.28) * (kind > 0.5 ? 0.30 : 0.62);

        float radOut = 0.08 * sin(phase - 0.6 - v * 2.5) * v;
        vec2 radialDir = vec2(cos(theta), sin(theta));
        vec2 tangentDir = vec2(-sin(theta), cos(theta));

        // Gentle helical silk corkscrew + broad pelagic drift
        float curl = sin(rootDelay + sin(seed + v * 3.0)) * driftScale;
        float curl2 = cos(rootDelay * 0.85 + seed * 1.7 + v * 5.2) * driftScale * 0.65;
        float micro = sin(v * 20.0 - phase * 1.7 + seed * 3.1) * 0.032 * pow(v, 0.8);

        float x = root.x + radialDir.x * (radOut + curl * 0.42 + micro) + tangentDir.x * (curl2 * 0.55);
        float z = root.z + radialDir.y * (radOut + curl * 0.42 + micro) + tangentDir.y * (curl2 * 0.55);
        // Slight outward bell billow near top then silky vertical drop all the way to y ~ -2.75
        float y = root.y - v * len + 0.09 * sin(phase - v * 3.2 + seed * 0.4) * v;
        return vec3(x, y, z);
      }

      void main() {
        float theta = position.x;
        float v = position.y;
        float w = position.z;
        float len = aParam.x;
        float seed = aParam.y;
        float baseW = aParam.z;
        float attachU = aParam.w;
        float bladeA = aSide.z;
        float kind = aSide.w;

        vec3 p = tentaclePos(theta, v, len, seed, attachU, kind);
        vec3 pNext = tentaclePos(theta, min(1.0, v + 0.015), len, seed, attachU, kind);
        vec3 tang = safeNorm(pNext - p);
        vec3 axisA = vec3(cos(theta + bladeA), 0.0, sin(theta + bladeA));
        vec3 side = safeNorm(cross(tang, axisA));
        if (length(side) < 0.1) side = vec3(cos(bladeA), 0.0, sin(bladeA));

        float width = baseW * mix(1.0, 0.22, pow(v, 0.85));
        p += side * w * width;

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vec3 N = safeNorm(mat3(modelMatrix) * cross(side, tang));
        vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
        vLit = 0.65 + 0.35 * abs(dot(N, Lkey));
        vInfo = vec4(v, w, seed, kind);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec4 vInfo;
      varying float vLit;

      void main() {
        float v = vInfo.x;
        float w = abs(vInfo.y);
        float seed = vInfo.z;
        float kind = vInfo.w;

        float profile = exp(-w * w * 2.2);
        // Nematocyst pearl banding along delicate filaments
        float beads = 0.72 + 0.38 * pow(max(0.5 + 0.5 * sin(v * 68.0 + seed * 5.0 - uTime * 2.2), 0.0), 3.0);
        float pulse = 0.80 + 0.32 * sin(uTime * 1.62 - v * 6.0 + seed);

        // Alternating gold, peach, and luminous rose-pink filaments
        float tone = fract(seed * 0.371);
        vec3 cGold = vec3(1.00, 0.89, 0.58);
        vec3 cPeach = vec3(1.00, 0.62, 0.42);
        vec3 cPink = vec3(1.00, 0.42, 0.58);

        vec3 col = tone < 0.36 ? mix(cGold, cPeach, v) : (tone < 0.70 ? mix(cPeach, cPink, v * 0.85) : mix(cPink, cGold, 1.0 - v * 0.65));
        if (kind > 0.5) col = mix(cGold, cPeach, v * 0.7);
        col *= beads * pulse * vLit;

        float fade = (1.0 - smoothstep(0.62, 1.0, v)) * smoothstep(0.0, 0.025, v);
        float alpha = profile * fade * (kind > 0.5 ? 0.58 : 0.76);
        gl_FragColor = vec4(clamp(col, 0.0, 1.3), alpha);
      }
    `,
  });
  const tentacles = new THREE.Mesh(makeTentaclesGeometry(), tentacleMat);
  tentacles.renderOrder = 2;
  group.add(tentacles);

  // 5) Shared bell tissue shader (BackSide inner subumbrella + FrontSide outer glass bell)
  function createBellMaterial(isOuter) {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: timeUniform },
      transparent: true,
      depthWrite: false,
      side: isOuter ? THREE.FrontSide : THREE.BackSide,
      blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        varying vec2 vBellUV;

        ${GLSL_NOISE}
        ${GLSL_BELL_FUNC}

        void main() {
          float theta = position.x;
          float u = position.y;
          float layerOffset = ${isOuter ? "0.0" : "-0.075"};

          vec3 p = bellPoint(theta, u, layerOffset);
          vec3 n = bellNormal(theta, u, layerOffset);

          vec4 wp = modelMatrix * vec4(p, 1.0);
          vLocalPos = p;
          vNormalW = safeNorm(mat3(modelMatrix) * n);
          vViewDir = safeNorm(cameraPosition - wp.xyz);
          vBellUV = vec2(theta / 6.2831853, u);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        varying vec2 vBellUV;

        ${GLSL_NOISE}

        void main() {
          vec3 N = safeNorm(vNormalW);
          vec3 V = safeNorm(vViewDir);
          if (!gl_FrontFacing) N = -N;

          float theta = vBellUV.x * 6.2831853;
          float u = vBellUV.y;
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fres = pow(max(1.0 - ndv, 0.0), ${isOuter ? "2.15" : "1.8"});
          float fresSharp = pow(max(1.0 - ndv, 0.0), 4.2);

          // Main.js cinematic light rig: warm key upper-right front, cyan rim rear-left
          vec3 Lkey = safeNorm(vec3(4.0, 7.0, 3.0));
          vec3 Lrim = safeNorm(vec3(-3.0, 1.0, -4.0));
          vec3 Hkey = safeNorm(Lkey + V);
          vec3 Hrim = safeNorm(Lrim + V);

          float diffKey = max(dot(N, Lkey), 0.0);
          float diffRim = max(dot(N, Lrim), 0.0);
          float specKey = pow(max(dot(N, Hkey), 0.0), 56.0);
          float specSoft = pow(max(dot(N, Hkey), 0.0), 14.0);
          float specRim = pow(max(dot(N, Hrim), 0.0), 28.0);

          // Organic translucent glass tissue noise + cellular venation
          vec2 domeP = vec2(cos(theta), sin(theta)) * (u * 3.8);
          float tissue = fbm(domeP * 2.2 + vec2(0.0, uTime * 0.04));
          float micro = vnoise(vec2(theta * 14.0, u * 36.0));

          // Several dozen (32) ultra-delicate luminous meridian ribs + fine branching vein filaments
          float rib32 = pow(max(0.5 + 0.5 * cos(theta * 32.0 + 0.06 * sin(u * 14.0 + theta * 2.0)), 0.0), 64.0);
          float rib16 = pow(max(0.5 + 0.5 * cos(theta * 16.0), 0.0), 96.0);
          float veinWiggle = sin(theta * 48.0 + fbm(vec2(theta * 6.0, u * 9.0)) * 5.2);
          float fineVein = pow(max(1.0 - abs(veinWiggle), 0.0), 22.0) * smoothstep(0.14, 0.45, u);

          // Pearlescent speckles scattered organically over dome crown & shoulders
          vec2 spGrid = vec2(theta * 18.0, u * 28.0);
          vec2 spId = floor(spGrid);
          vec2 spF = fract(spGrid) - 0.5;
          float spH = hash21(spId);
          float spDist = length(spF - (vec2(hash21(spId + 4.1), hash21(spId + 9.2)) - 0.5) * 0.45);
          float speckle = step(0.68, spH) * smoothstep(0.22, 0.03, spDist) * smoothstep(0.05, 0.25, u) * smoothstep(0.98, 0.72, u);

          // Vivid Ember Veil glass palette: vermilion, tangerine, deep crimson-rose, champagne-gold thin rim!
          vec3 cAmberCore = vec3(1.00, 0.72, 0.28);
          vec3 cTangerine = vec3(1.00, 0.32, 0.06);
          vec3 cVermilion = vec3(0.98, 0.14, 0.10);
          vec3 cRose = vec3(0.92, 0.12, 0.34);
          vec3 cDeepWine = vec3(0.46, 0.04, 0.16);
          vec3 cChampagne = vec3(1.00, 0.88, 0.56);
          vec3 cAquaRim = vec3(0.32, 0.86, 1.00);

          // Rich saturated translucent glass dome gradient (NO washed-out chalkiness!)
          float uWarm = smoothstep(0.0, 0.48, u);
          float uRose = smoothstep(0.36, 0.90, u);
          vec3 baseCol = mix(cAmberCore, cTangerine, uWarm);
          baseCol = mix(baseCol, cVermilion, smoothstep(0.20, 0.70, u) * 0.82);
          baseCol = mix(baseCol, cRose, uRose * 0.78 + 0.16 * tissue);
          baseCol = mix(baseCol, cDeepWine, (1.0 - smoothstep(0.0, 0.30, ndv)) * 0.22 * (1.0 - u));

          // Internal warm ember glow concentrated inside upper dome
          float undersideGlow = ${isOuter ? "0.24 + 0.76 * (1.0 - smoothstep(0.16, 0.88, u))" : "0.62 + 0.38 * (1.0 - u)"};
          vec3 innerHeat = mix(cTangerine, cAmberCore, 0.58) * undersideGlow * (0.45 + 0.55 * (1.0 - u));

          // Traveling bioluminescent pulse around the rim
          float rimPulse = 0.76 + 0.32 * sin(uTime * 1.62 - theta * 1.0);
          float thinRim = smoothstep(0.945, 0.996, u);

          vec3 col = baseCol * (0.68 + 0.44 * diffKey + 0.18 * tissue);
          col += innerHeat * ${isOuter ? "0.34" : "0.42"};

          // Hairline luminous champagne-tangerine meridian ribs + branching fine venation
          vec3 veinCol = mix(cTangerine, cChampagne, 0.58 + 0.42 * rib16);
          col += veinCol * (rib32 * 0.62 + rib16 * 0.46 + fineVein * 0.28) * (0.65 + 0.35 * rimPulse);

          // Delicate pearlescent speckles glimmering on dome
          col += mix(cChampagne, vec3(1.0, 0.72, 0.82), micro) * speckle * (0.65 + 0.25 * sin(uTime * 2.4 + spH * 20.0));

          // Razor-thin luminous champagne-gold rim & fiery translucent Fresnel glow
          col = mix(col, cChampagne, thinRim * (0.72 + 0.28 * rimPulse));
          col += mix(cVermilion, cTangerine, 0.48) * fres * ${isOuter ? "0.88" : "0.42"};
          col += cChampagne * fresSharp * ${isOuter ? "0.65" : "0.24"};

          // Subtle cool cyan back-rim accent strictly on rear grazing edge
          col += cAquaRim * fresSharp * diffRim * 0.24;
          col += cAquaRim * specRim * 0.14;

          // Crisp wet blown-glass specular crown highlight
          col += vec3(1.00, 0.93, 0.82) * specKey * ${isOuter ? "0.78" : "0.14"};
          col += vec3(1.00, 0.66, 0.42) * specSoft * 0.16;

          // Opacity: crystal-clear fiery center showing inner organs, richly saturated translucent rim!
          float alpha;
          if (${isOuter ? "true" : "false"}) {
            alpha = 0.24 + 0.52 * fres + 0.26 * fresSharp + 0.28 * thinRim + 0.18 * rib32 + 0.12 * rib16 + 0.08 * speckle;
            alpha += 0.08 * (1.0 - smoothstep(0.0, 0.35, u));
          } else {
            alpha = 0.11 + 0.20 * fres + 0.12 * (1.0 - u) + 0.12 * thinRim;
          }
          alpha = clamp(alpha, 0.0, 0.92);

          gl_FragColor = vec4(clamp(col, 0.0, 1.45), alpha);
        }
      `,
    });
  }

  const bellGeo = makeBellGrid(128, 64, 0.0);
  const innerBell = new THREE.Mesh(makeBellGrid(96, 48, 0.0), createBellMaterial(false));
  innerBell.renderOrder = 3;
  group.add(innerBell);

  const outerBell = new THREE.Mesh(bellGeo, createBellMaterial(true));
  outerBell.renderOrder = 4;
  group.add(outerBell);

  // 6) Additive luminous meridian veins + traveling rim bioluminescence shell
  const glowVeinsMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vBellUV;
      ${GLSL_NOISE}
      ${GLSL_BELL_FUNC}
      void main() {
        float theta = position.x;
        float u = position.y;
        vec3 p = bellPoint(theta, u, 0.008);
        vec3 n = bellNormal(theta, u, 0.008);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vNormalW = safeNorm(mat3(modelMatrix) * n);
        vViewDir = safeNorm(cameraPosition - wp.xyz);
        vBellUV = vec2(theta, u);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vBellUV;
      ${GLSL_NOISE}
      void main() {
        float theta = vBellUV.x;
        float u = vBellUV.y;
        vec3 N = safeNorm(vNormalW);
        vec3 V = safeNorm(vViewDir);
        float fres = pow(max(1.0 - abs(dot(N, V)), 0.0), 3.0);

        // Luminous wave circulating smoothly around the rim before dropping into ribbons
        float wave = pow(max(0.5 + 0.5 * sin(uTime * 1.62 - theta * 1.0 - u * 1.4), 0.0), 3.2);
        float pulse2 = 0.5 + 0.5 * sin(uTime * 1.62 * 2.0 - u * 5.2);

        float rib32 = pow(max(0.5 + 0.5 * cos(theta * 32.0), 0.0), 72.0) * smoothstep(0.08, 0.28, u);
        float rib16 = pow(max(0.5 + 0.5 * cos(theta * 16.0), 0.0), 96.0) * smoothstep(0.06, 0.22, u);
        float rimLine = smoothstep(0.958, 0.996, u) * (0.62 + 0.65 * wave);
        float apexHalo = pow(max(1.0 - u, 0.0), 4.5) * (0.20 + 0.16 * pulse2);

        vec3 col = mix(vec3(1.00, 0.34, 0.08), vec3(1.00, 0.86, 0.48), rimLine * 0.85 + rib16 * 0.55 + apexHalo * 0.45);
        float energy = (rib32 * 0.28 + rib16 * 0.30) * (0.45 + 0.55 * wave) + rimLine * 0.58 + fres * 0.10 * (0.6 + 0.4 * wave) + apexHalo * 0.24;
        energy = clamp(energy, 0.0, 0.82);
        gl_FragColor = vec4(col, energy);
      }
    `,
  });
  const glowVeins = new THREE.Mesh(makeBellGrid(96, 40, 0.0), glowVeinsMat);
  glowVeins.renderOrder = 5;
  group.add(glowVeins);

  // 7) Whisper-thin champagne-gold scalloped rim lace veil
  const laceMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vTheta;
      ${GLSL_NOISE}
      ${GLSL_BELL_FUNC}
      void main() {
        float theta = position.x;
        float h = position.y;
        vec3 rim = bellPoint(theta, 1.0, 0.004);
        float ruffle = sin(theta * 48.0 + uTime * 2.1) * 0.016 * h;
        vec3 rad = vec3(cos(theta), 0.0, sin(theta));
        vec3 p = rim + rad * (h * 0.045 + ruffle) + vec3(0.0, -h * 0.115, 0.0);
        vUv = vec2(theta, h);
        vTheta = theta;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vTheta;
      void main() {
        float h = vUv.y;
        float scallops = 0.5 + 0.5 * cos(vTheta * 32.0);
        float wave = 0.55 + 0.45 * sin(uTime * 1.62 - vTheta * 1.0);
        float line = smoothstep(0.0, 0.15, h) * pow(max(1.0 - h, 0.0), 1.65);
        float alpha = line * (0.20 + 0.34 * scallops) * wave;
        vec3 col = mix(vec3(1.00, 0.58, 0.32), vec3(1.00, 0.92, 0.68), 1.0 - h * 0.5);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const rimLace = new THREE.Mesh(makeRimLaceGeometry(), laceMat);
  rimLace.renderOrder = 5;
  group.add(rimLace);

  // 8) Pearlescent bioluminescent dome speckles & nematocyst pearls along tentacles
  const speckleMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aMeta; // (kind, size, seed, extra)
      varying vec3 vColor;
      varying float vAlpha;
      ${GLSL_NOISE}
      ${GLSL_BELL_FUNC}

      vec3 tentPosSimple(float theta, float v, float len, float seed) {
        vec3 root = bellPoint(theta, 0.97, -0.02);
        float phase = uTime * 1.62;
        float rootDelay = phase - v * 4.6 + seed * 0.35;
        float driftScale = pow(v, 1.28) * 0.62;
        float radOut = 0.08 * sin(phase - 0.6 - v * 2.5) * v;
        vec2 radialDir = vec2(cos(theta), sin(theta));
        vec2 tangentDir = vec2(-sin(theta), cos(theta));
        float curl = sin(rootDelay + sin(seed + v * 3.0)) * driftScale;
        float curl2 = cos(rootDelay * 0.85 + seed * 1.7 + v * 5.2) * driftScale * 0.65;
        float micro = sin(v * 20.0 - phase * 1.7 + seed * 3.1) * 0.032 * pow(v, 0.8);
        return vec3(
          root.x + radialDir.x * (radOut + curl * 0.42 + micro) + tangentDir.x * (curl2 * 0.55),
          root.y - v * len + 0.09 * sin(phase - v * 3.2 + seed * 0.4) * v,
          root.z + radialDir.y * (radOut + curl * 0.42 + micro) + tangentDir.y * (curl2 * 0.55)
        );
      }

      void main() {
        vec3 p;
        float twinkle;
        if (aMeta.x < 0.5) {
          p = bellPoint(position.x, position.y, 0.015);
          twinkle = 0.52 + 0.48 * sin(uTime * 2.2 + aMeta.z * 3.1 + position.y * 5.0);
          vColor = mix(vec3(1.00, 0.84, 0.64), vec3(1.00, 0.62, 0.72), aMeta.w);
          vAlpha = twinkle * (aMeta.w > 0.5 ? 0.68 : 0.48) * smoothstep(0.05, 0.25, position.y);
        } else {
          p = tentPosSimple(position.x, position.y, position.z, aMeta.z);
          twinkle = 0.45 + 0.55 * sin(uTime * 2.9 - position.y * 9.0 + aMeta.z);
          vColor = mix(vec3(1.00, 0.90, 0.58), vec3(1.00, 0.50, 0.64), aMeta.w);
          vAlpha = twinkle * 0.72 * (1.0 - smoothstep(0.65, 1.0, position.y));
        }

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(1.5, -mv.z);
        gl_PointSize = clamp(aMeta.y * (7.8 / dist), 1.5, 11.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r2 = dot(c, c);
        float halo = exp(-r2 * 16.0) * 0.45 + exp(-r2 * 64.0) * 0.85;
        float a = halo * vAlpha;
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });
  const speckles = new THREE.Points(makeSpecklePointsGeometry(), speckleMat);
  speckles.renderOrder = 5;
  group.add(speckles);

  return {
    group,
    update(t) {
      timeUniform.value = t;
    },
  };
}
