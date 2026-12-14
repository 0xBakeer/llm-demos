import * as THREE from "./three.js";

/*
 * Glasswing Manta — a fictional celestial manta ray.
 * Local space: +Y up, +Z forward (nose), dorsal side +Y.
 * Built with batched procedural geometry and custom sRGB-authored shaders.
 */

const TAU = Math.PI * 2;
const HALF_SPAN = 3.9;

/* Convert an authored sRGB hex color into a linear-space GLSL vec3 literal. */
function glslColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const lin = srgb.map((v) =>
    v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4),
  );
  return `vec3(${lin[0].toFixed(6)}, ${lin[1].toFixed(6)}, ${lin[2].toFixed(6)})`;
}

/* Explicit sRGB palette. */
const C = {
  ABYSS: glslColor("#030818"),
  INK: glslColor("#01030b"),
  SAPPHIRE: glslColor("#0a2172"),
  LAPIS: glslColor("#1a4bc2"),
  VIOLET: glslColor("#4936c9"),
  LAGOON: glslColor("#0a8fb6"),
  TURQ: glslColor("#16d6c4"),
  MINT: glslColor("#b9ffe7"),
  ICE: glslColor("#eeffff"),
  GOLD: glslColor("#ffc966"),
  GOLD_DEEP: glslColor("#e09a36"),
  PEARL: glslColor("#f5fcff"),
  PEARL_BLUE: glslColor("#c4e4ff"),
  LILAC: glslColor("#d9d4ff"),
  AQUA: glslColor("#9deef2"),
  ROSE: glslColor("#ffd2e2"),
  SLIT: glslColor("#081433"),
  BG_VOID: glslColor("#01050f"),
  BG_DEEP: glslColor("#020b20"),
  BG_MID: glslColor("#071c44"),
  BG_GLOW: glslColor("#0c3768"),
  BG_RAY: glslColor("#154f86"),
  BG_TEAL: glslColor("#0b5f78"),
};

/* ------------------------------------------------------------------------- */
/* Silhouette functions                                                      */
/* ------------------------------------------------------------------------- */

function zLead(s) {
  return 1.35 - 1.67 * Math.pow(s, 1.62); // nose z = 1.35, wing tip z = -0.32
}

function zTrail(s) {
  return (
    -1.0 + 0.68 * Math.pow(s, 1.48) - 0.07 * Math.sin(Math.PI * s) * (1.0 - s)
  );
}

function bodyProfile(v) {
  return Math.pow(Math.max(0.0, Math.sin(Math.PI * Math.pow(v, 0.9))), 0.55);
}

function wingProfile(v) {
  return Math.pow(Math.max(0.0, Math.sin(Math.PI * v)), 0.7);
}

/* ------------------------------------------------------------------------- */
/* Geometry builders                                                         */
/* ------------------------------------------------------------------------- */

function buildSurfaceGeometry(side) {
  const NU = 168;
  const NV = 104;
  const rows = NV + 1;
  const count = (NU + 1) * rows;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const indices = [];

  let k = 0;
  for (let i = 0; i <= NU; i++) {
    const un = i / NU;
    const x = (un * 2 - 1) * HALF_SPAN;
    const s = Math.abs(x) / HALF_SPAN;
    const zl = zLead(s);
    const zt = zTrail(s);
    const chord = zl - zt;
    const bodyAmp = 0.52 * Math.exp(-Math.pow(s / 0.23, 2.2));
    const wingAmp = 0.085 * Math.pow(1 - s, 0.55);
    const spanLift = 0.16 * Math.pow(s, 1.8) * Math.min(1, chord / 0.85);

    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      const z = zt + chord * v;
      const body = bodyAmp * bodyProfile(v);
      const wing = wingAmp * wingProfile(v);
      const lift = spanLift * Math.sin(Math.PI * v);
      const y =
        side > 0 ? lift + body + wing : lift - (0.82 * body + 0.45 * wing);

      positions[k * 3] = x;
      positions[k * 3 + 1] = y;
      positions[k * 3 + 2] = z;
      uvs[k * 2] = un;
      uvs[k * 2 + 1] = v;
      k++;
    }
  }

  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * rows + j;
      const b = (i + 1) * rows + j;
      const c = i * rows + j + 1;
      const d = (i + 1) * rows + j + 1;
      if (side > 0) {
        indices.push(a, c, b, c, d, b);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function catmullRom(points, t) {
  const n = points.length - 1;
  const f = Math.min(Math.max(t, 0), 1) * n;
  const seg = Math.min(Math.floor(f), n - 1);
  const u = f - seg;
  const p0 = points[Math.max(seg - 1, 0)];
  const p1 = points[seg];
  const p2 = points[seg + 1];
  const p3 = points[Math.min(seg + 2, n)];
  const u2 = u * u;
  const u3 = u2 * u;
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    out[k] =
      0.5 *
      (2 * p1[k] +
        (-p0[k] + p2[k]) * u +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
  }
  return out;
}

/* Curled cephalic fins, both sides batched in one geometry. */
const FIN_PATH = [
  [0.3, 0.04, 0.84],
  [0.42, 0.015, 0.97],
  [0.51, -0.045, 1.1],
  [0.52, -0.13, 1.21],
  [0.46, -0.225, 1.275],
  [0.36, -0.285, 1.285],
  [0.255, -0.3, 1.235],
  [0.22, -0.275, 1.175],
];

function buildCephalicFinGeometry() {
  const L = 46;
  const R = 14;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (const side of [1, -1]) {
    const base = positions.length / 3;

    for (let i = 0; i <= L; i++) {
      const s = i / L;
      const c = catmullRom(FIN_PATH, s);
      const a = catmullRom(FIN_PATH, Math.max(0, s - 0.004));
      const b = catmullRom(FIN_PATH, Math.min(1, s + 0.004));
      c[0] *= side;
      a[0] *= side;
      b[0] *= side;

      let tx = b[0] - a[0];
      let ty = b[1] - a[1];
      let tz = b[2] - a[2];
      let tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;

      // N = up x T
      let nx = tz,
        ny = 0,
        nz = -tx;
      let nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      // B = T x N
      let bx = ty * nz - tz * ny;
      let by = tz * nx - tx * nz;
      let bz = tx * ny - ty * nx;
      let bl = Math.hypot(bx, by, bz) || 1;
      bx /= bl;
      by /= bl;
      bz /= bl;

      const taper = 1.0 - 0.94 * Math.pow(s, 14.0);
      const rx = (0.095 * Math.pow(1 - s, 0.62) + 0.024) * taper;
      const ry = (0.062 * Math.pow(1 - s, 0.62) + 0.017) * taper;

      for (let j = 0; j <= R; j++) {
        const ang = (j / R) * TAU;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        positions.push(
          c[0] + nx * ca * rx + bx * sa * ry,
          c[1] + ny * ca * rx + by * sa * ry,
          c[2] + nz * ca * rx + bz * sa * ry,
        );
        uvs.push(s, j / R);
      }
    }

    for (let i = 0; i < L; i++) {
      for (let j = 0; j < R; j++) {
        const a = base + i * (R + 1) + j;
        const b = base + (i + 1) * (R + 1) + j;
        const c = base + i * (R + 1) + j + 1;
        const d = base + (i + 1) * (R + 1) + j + 1;
        indices.push(a, c, b, c, d, b);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function tailCenter(s) {
  return [
    0.16 * Math.sin(Math.PI * 1.7 * s) * s + 0.06 * Math.sin(Math.PI * 0.9 * s),
    0.14 * Math.pow(s, 2.4) - 0.045 * Math.sin(Math.PI * s),
    -0.94 - 4.06 * s,
  ];
}

/* Long tapered whip tail reaching z = -5. */
function buildTailGeometry() {
  const L = 108;
  const R = 12;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= L; i++) {
    const s = i / L;
    const c = tailCenter(s);
    const a = tailCenter(Math.max(0, s - 0.003));
    const b = tailCenter(Math.min(1, s + 0.003));

    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    let tz = b[2] - a[2];
    let tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;

    let nx = tz,
      ny = 0,
      nz = -tx;
    let nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    let bx = ty * nz - tz * ny;
    let by = tz * nx - tx * nz;
    let bz = tx * ny - ty * nx;
    let bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;

    const r = 0.108 * Math.pow(1 - s, 1.22) + 0.003;
    const rx = r * 0.82;
    const ry = r * 1.08;

    for (let j = 0; j <= R; j++) {
      const ang = (j / R) * TAU;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      positions.push(
        c[0] + nx * ca * rx + bx * sa * ry,
        c[1] + ny * ca * rx + by * sa * ry,
        c[2] + nz * ca * rx + bz * sa * ry,
      );
      uvs.push(s, j / R);
    }
  }

  for (let i = 0; i < L; i++) {
    for (let j = 0; j < R; j++) {
      const a = i * (R + 1) + j;
      const b = (i + 1) * (R + 1) + j;
      const c = i * (R + 1) + j + 1;
      const d = (i + 1) * (R + 1) + j + 1;
      indices.push(a, c, b, c, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* Paired eyes batched in one geometry. */
function buildEyesGeometry() {
  const base = new THREE.SphereGeometry(1, 28, 20);
  const bp = base.attributes.position;
  const bi = base.index;
  const n = bp.count;
  const eyes = [
    { side: 1, c: [0.715, 0.095, 1.085] },
    { side: -1, c: [-0.715, 0.095, 1.085] },
  ];
  const radius = 0.077;

  const positions = new Float32Array(n * eyes.length * 3);
  const normals = new Float32Array(n * eyes.length * 3);
  const eyeCoords = new Float32Array(n * eyes.length * 3);
  const indices = [];

  eyes.forEach((eye, e) => {
    const off = e * n;
    for (let i = 0; i < n; i++) {
      const ux = bp.getX(i);
      const uy = bp.getY(i);
      const uz = bp.getZ(i);
      const p = (off + i) * 3;
      positions[p] = eye.c[0] + ux * radius;
      positions[p + 1] = eye.c[1] + uy * radius;
      positions[p + 2] = eye.c[2] + uz * radius;
      normals[p] = ux;
      normals[p + 1] = uy;
      normals[p + 2] = uz;
      eyeCoords[p] = ux * eye.side;
      eyeCoords[p + 1] = uy;
      eyeCoords[p + 2] = uz;
    }
    for (let i = 0; i < bi.count; i++) {
      indices.push(bi.getX(i) + off);
    }
  });

  base.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("aEye", new THREE.BufferAttribute(eyeCoords, 3));
  geo.setIndex(indices);
  return geo;
}

function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Suspended bioluminescent motes drifting around the ray. */
function buildMotesGeometry() {
  const count = 270;
  const rnd = mulberry32(0x51a7be);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    let x, y, z;
    if (i < 185) {
      x = (rnd() * 2 - 1) * 4.6;
      y = (rnd() * 2 - 1) * 2.1 + 0.35;
      z = (rnd() * 2 - 1) * 3.6 - 1.25;
    } else {
      const a = rnd() * TAU;
      const r = 4.2 + rnd() * 2.6;
      x = Math.cos(a) * r;
      y = 0.45 + Math.sin(a) * 2.0 * (0.55 + rnd() * 0.45);
      z = -2.8 + rnd() * 4.6;
    }
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    seeds[i * 4] = rnd();
    seeds[i * 4 + 1] = rnd();
    seeds[i * 4 + 2] = rnd();
    seeds[i * 4 + 3] = rnd();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  return geo;
}

/* ------------------------------------------------------------------------- */
/* Shared GLSL chunks                                                        */
/* ------------------------------------------------------------------------- */

const GLSL_HASH = `
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

const GLSL_VORONOI = `
vec4 voronoiGlass(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float f1 = 8.0;
  float f2 = 8.0;
  vec2 bestCell = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        bestCell = n + g;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return vec4(sqrt(f1), sqrt(f2), hash21(bestCell), hash21(bestCell + 13.7));
}
`;

/* ------------------------------------------------------------------------- */
/* Surface vertex shader (dorsal + ventral)                                  */
/* ------------------------------------------------------------------------- */

const SURFACE_VERTEX = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;
varying float vFlap;

const float PI = 3.14159265359;
const float HALF_SPAN = 3.9;

float flapHeight(float s, float v, float t) {
  float wingMask = smoothstep(0.12, 0.72, s);
  float amp = wingMask * (0.50 + 0.80 * s);
  float phase = t * 1.04 - s * 1.62 + (0.52 - v) * 0.42 + 2.45;
  float dy = 0.0;
  dy += amp * 0.95 * sin(phase);
  dy += smoothstep(0.56, 1.0, s) * 0.27 * sin(phase - 0.9 + v * 0.55);
  dy += wingMask * s * (v - 0.52) * 0.14 * sin(phase + 0.75);
  dy += (1.0 - wingMask) * 0.055 * sin(t * 0.58 + 0.6 - s * 1.4);
  dy += 0.030 * sin(t * 0.43);
  dy += wingMask * 0.050 * sin(v * PI) * sin(phase - 0.4);
  return dy;
}

float wingSweep(float s, float t) {
  float phase = t * 1.04 - s * 1.62 + 2.45;
  return smoothstep(0.12, 0.72, s) * s * s * 0.075 * sin(phase + 0.95);
}

void main() {
  vUv = uv;
  vec3 p = position;
  float nlen = length(normal);
  vec3 n = nlen > 0.000001 ? normal / nlen : vec3(0.0, 1.0, 0.0);

  float su = uv.x * 2.0 - 1.0;
  float s = abs(su);
  float v = uv.y;
  float t = uTime;

  float dy = flapHeight(s, v, t);
  p.y += dy;
  p.z += wingSweep(s, t);

  float lo = max(s - 0.008, 0.0);
  float hi = min(s + 0.008, 1.0);
  float dyds = (flapHeight(hi, v, t) - flapHeight(lo, v, t)) / max(hi - lo, 0.0001);
  float fx = sign(su) * dyds / HALF_SPAN;
  n.x -= fx * n.y;
  n = normalize(n);

  vLocalPos = p;
  vFlap = dy;

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/* ------------------------------------------------------------------------- */
/* Dorsal skin fragment shader                                               */
/* ------------------------------------------------------------------------- */

const DORSAL_FRAGMENT = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;
varying float vFlap;

const float PI = 3.14159265359;
const vec3 C_ABYSS = ${C.ABYSS};
const vec3 C_SAPPHIRE = ${C.SAPPHIRE};
const vec3 C_LAPIS = ${C.LAPIS};
const vec3 C_VIOLET = ${C.VIOLET};
const vec3 C_LAGOON = ${C.LAGOON};
const vec3 C_TURQ = ${C.TURQ};
const vec3 C_MINT = ${C.MINT};
const vec3 C_ICE = ${C.ICE};
const vec3 C_GOLD = ${C.GOLD};

${GLSL_HASH}
${GLSL_VORONOI}

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

float starNode(vec2 p, vec2 c, float sz, float tw) {
  vec2 d = p - c;
  float r2 = dot(d, d);
  float s2 = sz * sz;
  float core = exp(-r2 / s2);
  float halo = exp(-r2 / (s2 * 22.0)) * 0.32;
  float spike = (
    exp(-abs(d.x) / (sz * 0.45)) * exp(-abs(d.y) / (sz * 3.4)) +
    exp(-abs(d.y) / (sz * 0.45)) * exp(-abs(d.x) / (sz * 3.4))
  ) * 0.55;
  return (core + halo + spike) * tw;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float t = uTime;

  float su = vUv.x * 2.0 - 1.0;
  float s = abs(su);
  float v = vUv.y;
  vec2 q = vec2(s * 2.15, v);

  float bodyR = exp(-pow(s / 0.205, 2.0));
  float wingBlend = smoothstep(0.065, 0.34, s);
  float towardTip = smoothstep(0.25, 1.0, s);

  /* ---- Glasswing pane mosaic across the wings ---- */
  vec2 cq = vec2(
    s * 7.2 + 0.16 * sin(v * 9.0 + 0.5),
    v * 5.5 + s * 0.72 + 0.22 * sin(s * 10.0 - 0.6)
  );
  vec4 vor = voronoiGlass(cq);
  float panA = vor.z;
  float panB = vor.w;
  float edgeD = vor.y - vor.x;
  float edgeAA = fwidth(edgeD);
  float vein = 1.0 - smoothstep(0.010, 0.052 + edgeAA * 1.6, edgeD);

  vec3 paneCol = mix(C_SAPPHIRE, C_LAPIS, smoothstep(0.05, 0.85, panA));
  paneCol = mix(paneCol, C_LAGOON, smoothstep(0.35, 0.95, panB) * 0.72);
  paneCol = mix(paneCol, C_TURQ, smoothstep(0.68, 0.98, panA) * smoothstep(0.05, 0.70, v) * 0.62);
  paneCol = mix(paneCol, C_VIOLET, smoothstep(0.78, 1.0, panB) * smoothstep(0.35, 0.95, s) * 0.42);
  paneCol *= 0.72 + 0.50 * smoothstep(0.0, 0.85, v) + 0.18 * (1.0 - towardTip);
  paneCol *= 1.0 - 0.42 * vein;
  float litCell = smoothstep(0.86, 0.99, hash21(floor(cq) + 11.7));
  paneCol += mix(C_TURQ, C_MINT, 0.3) * litCell * 0.10;

  /* ---- Slow aurora bands glowing under the skin ---- */
  float warp1 = sin(s * 8.5 + v * 5.5 + 1.1 * sin(v * 11.0 + 0.4) + 0.3 * sin(t * 0.25 + s * 3.0));
  float bandCoord = (v * 1.25 - s * 0.52) * 15.0 + warp1 * 2.1;
  float bands = 0.5 + 0.5 * sin(bandCoord);
  float bandGlow = pow(smoothstep(0.55, 0.98, bands), 2.0);
  vec3 wingCol = mix(paneCol, mix(C_LAGOON, C_TURQ, smoothstep(0.2, 0.9, v)), bandGlow * 0.30);
  wingCol = mix(wingCol, C_ABYSS, smoothstep(0.90, 1.0, s) * 0.20);

  /* ---- Mantle / body blues ---- */
  vec3 bodyCol = mix(C_ABYSS, C_SAPPHIRE, smoothstep(0.0, 0.45, v));
  bodyCol = mix(bodyCol, C_LAPIS, smoothstep(0.22, 0.90, v) * (0.55 + 0.35 * sin(v * 9.0 + s * 4.0)));
  float mantleFlow = 0.5 + 0.5 * sin(v * 27.0 + 3.2 * sin(s * 18.0 + v * 4.5) - t * 0.75 + 0.6 * sin(v * 41.0 + s * 9.0));
  bodyCol = mix(bodyCol, C_TURQ, pow(mantleFlow, 5.0) * 0.40);
  bodyCol = mix(bodyCol, C_LAGOON, smoothstep(0.35, 0.85, v) * (0.20 + 0.20 * sin(v * 15.0 - s * 20.0)));
  float shoulder = smoothstep(0.10, 0.25, s) * (1.0 - smoothstep(0.28, 0.42, s));
  float shGold = pow(0.5 + 0.5 * sin(v * 34.0 + s * 42.0 - t * 0.5), 12.0) * shoulder;
  bodyCol = mix(bodyCol, C_GOLD, shGold * 0.35);

  vec3 albedo = mix(bodyCol, wingCol, wingBlend);

  /* ---- Gilded cellular veins between glass panes ---- */
  float veinMix = 0.5 + 0.5 * sin((cq.x + cq.y) * 2.2 + panA * 7.0 + 0.4 * sin(t * 0.5 + panB * 4.0));
  vec3 veinCol = mix(C_MINT, C_GOLD, smoothstep(0.25, 0.80, veinMix));
  float veinMask = vein * wingBlend;
  albedo = mix(albedo, veinCol, veinMask * 0.72);
  vec3 emis = veinCol * veinMask * (0.16 + 0.12 * veinMix);

  /* ---- Golden leading-edge trim ---- */
  float trimV = 0.925 + 0.022 * sin(s * 24.0 + 0.7) + 0.010 * sin(s * 63.0 - t * 0.4);
  float trim = exp(-pow((v - trimV) / 0.010, 2.0));
  float trimMask = trim * smoothstep(0.04, 0.28, s);
  float trimShimmer = 0.62 + 0.38 * sin(s * 26.0 - t * 2.0);
  albedo = mix(albedo, C_GOLD, trimMask * 0.85);
  emis += C_GOLD * trimMask * (0.18 + 0.42 * trimShimmer);

  float edgeGold = (1.0 - smoothstep(0.004, 0.035, 1.0 - v)) * smoothstep(0.02, 0.12, s);
  albedo = mix(albedo, C_GOLD, edgeGold * 0.55);
  emis += C_GOLD * edgeGold * 0.22;

  /* ---- Dotted golden filigree rays ---- */
  float fil = pow(0.5 + 0.5 * sin(s * 30.0 + 1.5 * sin(v * 7.0 + s * 2.2) + 0.5 * sin(t * 0.35 + s * 5.0)), 20.0);
  float filDots = smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(v * 86.0 + s * 23.0 + 0.5));
  float filMask = fil * filDots * smoothstep(0.22, 0.50, s) * (1.0 - smoothstep(0.86, 1.0, s)) * smoothstep(0.18, 0.38, v) * (1.0 - smoothstep(0.72, 0.85, v));
  albedo = mix(albedo, C_GOLD, filMask * 0.55);
  emis += C_GOLD * filMask * 0.32;

  /* ---- Luminous flowing lateral line ---- */
  float latV = 0.56 + 0.14 * sin(s * 4.7 - 0.55) - 0.09 * s + 0.04 * sin(s * 11.0 + 1.3);
  float lat = v - latV;
  float latCore = exp(-pow(lat / 0.013, 2.0));
  float latGlow = exp(-pow(lat / 0.050, 2.0));
  float latPulse = 0.55 + 0.45 * sin(s * 30.0 - t * 2.8 + 1.0);
  float latEnv = smoothstep(0.05, 0.18, s);
  albedo = mix(albedo, C_MINT, latCore * latEnv * 0.22);
  emis += mix(C_TURQ, C_ICE, 0.45) * latCore * latEnv * (0.60 + 0.80 * latPulse);
  emis += C_TURQ * latGlow * latEnv * 0.20;

  /* ---- Animated bioluminescent currents ---- */
  float flowCoord = q.x * 11.0 + v * 17.0 - t * 1.55 + 2.1 * sin(q.x * 5.0 + v * 4.0 - t * 0.35);
  float flowA = pow(0.5 + 0.5 * sin(flowCoord), 16.0);
  float flowB = pow(0.5 + 0.5 * sin(flowCoord * 0.62 + 1.7 + 1.3 * sin(s * 9.0 - v * 5.0 + 0.4 * t)), 24.0);
  float flowEnv = smoothstep(0.06, 0.35, s) * (1.0 - bodyR * 0.78);
  emis += C_MINT * flowA * flowEnv * 1.15;
  emis += C_TURQ * flowB * flowEnv * 1.05;
  albedo += C_TURQ * flowA * 0.05;

  /* ---- Spine of light along the dorsal ridge ---- */
  float ridge = exp(-pow(s / 0.032, 2.0));
  float ridgePulse = 0.55 + 0.45 * sin(v * 14.0 - t * 1.3 + 0.8 * sin(v * 24.0 + 0.5));
  float ridgeMix = smoothstep(-0.2, 0.7, sin(v * 15.0 + 0.9 * sin(v * 21.0) + 0.4));
  vec3 ridgeCol = mix(C_MINT, C_GOLD, ridgeMix);
  albedo = mix(albedo, C_LAPIS, ridge * 0.25);
  emis += ridgeCol * ridge * (0.28 + 0.55 * ridgePulse) * (0.55 + 0.45 * smoothstep(0.0, 0.15, v));

  /* ---- Gilded eye sockets ---- */
  float er = length(q - vec2(0.3942, 0.930));
  float socket = 1.0 - smoothstep(0.034, 0.072, er);
  float socketRim = exp(-pow((er - 0.083) / 0.015, 2.0));
  float eyeMask = 1.0 - smoothstep(0.040, 0.086, er);
  albedo = mix(albedo, C_ABYSS, socket * 0.88);
  albedo = mix(albedo, C_GOLD, socketRim * 0.65);
  emis = emis * (1.0 - eyeMask * 0.92) + C_GOLD * socketRim * 0.22 + C_TURQ * socketRim * 0.10;

  /* ---- Ice-mint constellations on each wing ---- */
  float dl = 1e3;
  dl = min(dl, segDist(q, vec2(0.74, 0.60), vec2(1.02, 0.74)));
  dl = min(dl, segDist(q, vec2(1.02, 0.74), vec2(1.38, 0.67)));
  dl = min(dl, segDist(q, vec2(1.38, 0.67), vec2(1.76, 0.53)));
  dl = min(dl, segDist(q, vec2(1.76, 0.53), vec2(1.52, 0.40)));
  dl = min(dl, segDist(q, vec2(1.52, 0.40), vec2(1.16, 0.34)));
  dl = min(dl, segDist(q, vec2(1.16, 0.34), vec2(0.86, 0.43)));
  dl = min(dl, segDist(q, vec2(0.86, 0.43), vec2(0.74, 0.60)));
  dl = min(dl, segDist(q, vec2(1.02, 0.74), vec2(1.22, 0.53)));
  dl = min(dl, segDist(q, vec2(1.22, 0.53), vec2(1.52, 0.40)));
  dl = min(dl, segDist(q, vec2(1.22, 0.53), vec2(1.16, 0.34)));
  dl = min(dl, segDist(q, vec2(1.22, 0.53), vec2(0.86, 0.43)));
  dl = min(dl, segDist(q, vec2(0.10, 0.86), vec2(0.00, 0.72)));
  dl = min(dl, segDist(q, vec2(0.00, 0.72), vec2(0.12, 0.59)));
  dl = min(dl, segDist(q, vec2(0.12, 0.59), vec2(0.00, 0.45)));
  dl = min(dl, segDist(q, vec2(0.00, 0.45), vec2(0.10, 0.28)));
  dl = min(dl, segDist(q, vec2(0.00, 0.45), vec2(0.16, 0.38)));
  dl = min(dl, segDist(q, vec2(0.86, 0.43), vec2(0.66, 0.30)));
  dl = min(dl, segDist(q, vec2(0.66, 0.30), vec2(0.82, 0.20)));

  float lineW = 0.0022 + fwidth(dl) * 1.15;
  float lineCore = 1.0 - smoothstep(0.0, lineW, dl);
  float lineHalo = exp(-dl * dl / 0.00065) * 0.40 + exp(-dl * 13.0) * 0.10;
  float lineTw = 0.68 + 0.32 * sin(q.x * 17.0 + v * 11.0 - t * 1.8);
  emis += mix(C_TURQ, C_ICE, 0.72) * (lineCore * 1.55 * lineTw + lineHalo * lineTw * 0.85);

  float sm = 0.0;
  float sg = 0.0;
  sm += starNode(q, vec2(0.74, 0.60), 0.011, 0.70 + 0.30 * sin(t * 1.3 + 0.3));
  sm += starNode(q, vec2(1.02, 0.74), 0.016, 0.65 + 0.35 * sin(t * 1.1 + 1.9));
  sm += starNode(q, vec2(1.38, 0.67), 0.012, 0.70 + 0.30 * sin(t * 1.5 + 4.2));
  sg += starNode(q, vec2(1.76, 0.53), 0.018, 0.68 + 0.32 * sin(t * 1.2 + 2.4));
  sm += starNode(q, vec2(1.52, 0.40), 0.012, 0.70 + 0.30 * sin(t * 1.6 + 5.1));
  sg += starNode(q, vec2(1.16, 0.34), 0.014, 0.65 + 0.35 * sin(t * 1.0 + 3.3));
  sm += starNode(q, vec2(0.86, 0.43), 0.010, 0.70 + 0.30 * sin(t * 1.7 + 0.9));
  sm += starNode(q, vec2(1.22, 0.53), 0.013, 0.65 + 0.35 * sin(t * 1.4 + 2.8));
  sm += starNode(q, vec2(0.10, 0.86), 0.011, 0.70 + 0.30 * sin(t * 1.2 + 1.1));
  sg += starNode(q, vec2(0.00, 0.72), 0.013, 0.70 + 0.30 * sin(t * 1.5 + 2.2));
  sm += starNode(q, vec2(0.12, 0.59), 0.010, 0.70 + 0.30 * sin(t * 1.3 + 3.7));
  sg += starNode(q, vec2(0.00, 0.45), 0.014, 0.70 + 0.30 * sin(t * 1.1 + 4.8));
  sm += starNode(q, vec2(0.10, 0.28), 0.010, 0.70 + 0.30 * sin(t * 1.6 + 5.5));
  sm += starNode(q, vec2(0.16, 0.38), 0.008, 0.70 + 0.30 * sin(t * 1.8 + 0.4));
  sm += starNode(q, vec2(0.66, 0.30), 0.009, 0.70 + 0.30 * sin(t * 1.4 + 1.7));
  sm += starNode(q, vec2(0.82, 0.20), 0.008, 0.70 + 0.30 * sin(t * 1.2 + 2.9));
  emis *= 1.0 - eyeMask * 0.92;
  emis += (C_ICE * 0.60 + C_MINT * 0.65) * sm * 1.15 + (C_ICE * 0.50 + C_GOLD * 0.78) * sg * 1.25;

  /* ---- Tiny twinkling stardust markings ---- */
  vec2 sgrd = q * vec2(8.0, 7.2);
  vec2 sCell = floor(sgrd);
  vec2 sF = fract(sgrd);
  vec2 sRnd = hash22(sCell + 17.3);
  vec2 sPos = 0.20 + 0.60 * sRnd;
  float sd = length(sF - sPos);
  float sA = hash21(sCell + 3.7);
  float sB = hash21(sCell + 9.1);
  float sPresent = step(0.48, sA);
  float sRad = mix(0.045, 0.105, sB) * (0.60 + 0.60 * step(0.86, sB));
  float sCore = 1.0 - smoothstep(sRad * 0.30, sRad, sd);
  float sHalo = exp(-sd * sd / (sRad * sRad * 2.4)) * 0.35;
  float sTw = 0.42 + 0.58 * pow(0.5 + 0.5 * sin(t * (0.8 + 1.7 * sB) + sA * 37.0), 2.0);
  float stardust = (sCore + sHalo) * sPresent * sTw;
  vec3 starTint = mix(C_MINT, C_ICE, smoothstep(0.2, 0.8, sB));
  starTint = mix(starTint, C_GOLD, step(0.84, sB) * 0.85);
  emis *= 1.0 - eyeMask * 0.92;
  emis += starTint * stardust * 1.10;

  /* ---- Pearlescent / wet-skin lighting with Fresnel rim ---- */
  vec3 L1 = normalize(vec3(0.32, 0.86, 0.42));
  vec3 L2 = normalize(vec3(-0.65, 0.25, -0.55));
  vec3 L3 = normalize(vec3(-0.15, -0.45, 0.88));
  float wrap = clamp((dot(N, L1) + 0.30) / 1.30, 0.0, 1.0);
  float diff = 0.30 + 0.78 * wrap;
  float fill = max(dot(N, L2), 0.0) * 0.22 + max(dot(N, L3), 0.0) * 0.18;
  vec3 lit = albedo * (diff + fill);

  float ca = 0.5 + 0.5 * sin(s * 36.0 + v * 18.0 + 1.5 * sin(v * 23.0 - t * 0.6) + t * 0.35) * sin(v * 41.0 - s * 14.0 + t * 0.27);
  ca = pow(clamp(ca, 0.0, 1.0), 4.0);
  lit += albedo * C_TURQ * ca * 0.16 * (0.3 + 0.7 * wrap);

  vec3 H = normalize(L1 + V);
  float ndh = max(dot(N, H), 0.0);
  float spec = pow(ndh, 110.0) * 0.90 + pow(ndh, 22.0) * 0.15;
  vec3 specCol = mix(C_ICE, C_TURQ, 0.35) * spec;

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 3.0);
  float backRim = pow(1.0 - ndv, 1.6) * smoothstep(-0.35, 0.65, dot(N, normalize(vec3(-0.35, 0.45, -0.82))));
  vec3 rimCol = mix(C_TURQ, C_MINT, 0.55);
  float flapPulse = 0.92 + 0.10 * clamp(vFlap, -1.2, 1.2);

  vec3 color = lit * (1.0 - 0.12 * fres) + emis * flapPulse + specCol + rimCol * (fres * 0.95 + backRim * 0.55);
  color += C_LAGOON * smoothstep(0.82, 1.0, s) * (1.0 - smoothstep(0.0, 0.25, v)) * 0.10;

  gl_FragColor = vec4(color/(1.0+color*0.52), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------------- */
/* Pearly ventral fragment shader                                            */
/* ------------------------------------------------------------------------- */

const VENTRAL_FRAGMENT = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;
varying float vFlap;

const float PI = 3.14159265359;
const vec3 C_PEARL = ${C.PEARL};
const vec3 C_PEARL_BLUE = ${C.PEARL_BLUE};
const vec3 C_LILAC = ${C.LILAC};
const vec3 C_AQUA = ${C.AQUA};
const vec3 C_ROSE = ${C.ROSE};
const vec3 C_SLIT = ${C.SLIT};
const vec3 C_GOLD = ${C.GOLD};
const vec3 C_LAGOON = ${C.LAGOON};
const vec3 C_TURQ = ${C.TURQ};
const vec3 C_MINT = ${C.MINT};

${GLSL_HASH}

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float t = uTime;

  float su = vUv.x * 2.0 - 1.0;
  float s = abs(su);
  float v = vUv.y;
  float ndv = clamp(dot(N, V), 0.0, 1.0);

  /* Pearl base with opalescent sheen */
  float ang = 0.5 + 0.5 * sin(s * 8.0 + v * 6.0 + 1.2 * sin(v * 9.0 + 0.4) + 0.3 * sin(t * 0.2 + s * 2.0));
  vec3 albedo = mix(C_PEARL, C_PEARL_BLUE, 0.22 + 0.30 * ang);
  vec3 sheenCol = mix(C_AQUA, C_LILAC, smoothstep(0.25, 0.80, 0.5 + 0.5 * sin(N.x * 2.6 + N.z * 2.0 + 0.4)));
  albedo = mix(albedo, sheenCol, 0.14 + 0.14 * ang);
  float pearlRipple = 0.5 + 0.5 * sin(s * 22.0 + 2.6 * sin(v * 10.0 + s * 4.0) + t * 0.25);
  albedo *= 0.93 + 0.07 * pearlRipple;

  float mid = exp(-pow(s / 0.045, 2.0));
  albedo = mix(albedo, C_ROSE, mid * 0.16 * smoothstep(0.2, 0.8, v));
  albedo = mix(albedo, C_PEARL_BLUE, smoothstep(0.55, 1.0, s) * 0.22);

  /* Five pairs of curved gill slits */
  float gillCore = 0.0;
  float gillRim = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float si = 0.072 + 0.038 * fi;
    float vc = 0.665 + 0.038 * fi;
    float along = (v - vc) / 0.078;
    float curve = 0.008 * along + 0.004 * along * along;
    float dx = s - si - curve;
    float len = 1.0 - smoothstep(0.72, 1.0, abs(along));
    float d = dx / 0.0068;
    float core = exp(-d * d * 2.2) * len;
    float rim = exp(-pow((abs(dx) - 0.0125) / 0.0075, 2.0)) * len;
    gillCore = max(gillCore, core);
    gillRim = max(gillRim, rim);
  }
  albedo = mix(albedo, C_ROSE, gillRim * 0.55);
  albedo = mix(albedo, C_SLIT, clamp(gillCore, 0.0, 1.0) * 0.95);

  /* Soft gold trim near the leading margin */
  float trim = exp(-pow((v - (0.935 + 0.018 * sin(s * 20.0))) / 0.011, 2.0)) * smoothstep(0.06, 0.30, s);
  albedo = mix(albedo, C_GOLD, trim * 0.55);
  albedo = mix(albedo, C_LAGOON, trim * 0.18);

  /* Sparse luminous pores on the white underside */
  vec2 q = vec2(s * 2.15, v);
  vec2 vg = q * vec2(7.2, 6.4);
  vec2 vcell = floor(vg);
  vec2 vf = fract(vg);
  vec2 vr = hash22(vcell + 2.7);
  float vd = length(vf - (0.3 + 0.4 * vr));
  float vrnd = hash21(vcell + 6.4);
  float vStar = (1.0 - smoothstep(0.035, 0.11, vd)) * step(0.80, vrnd) * smoothstep(0.22, 0.55, s);
  float vTw = 0.45 + 0.55 * (0.5 + 0.5 * sin(t * (0.8 + vr.x * 1.4) + vrnd * 25.0));
  vec3 vEmis = mix(C_TURQ, C_GOLD, step(0.92, vrnd)) * vStar * vTw * 0.45;

  /* Underwater bounce light from below/front plus soft top fill */
  vec3 Lb = normalize(vec3(0.18, -0.62, 0.76));
  vec3 Lt = normalize(vec3(0.25, 0.75, 0.55));
  float wrapB = clamp((dot(N, Lb) + 0.45) / 1.45, 0.0, 1.0);
  float wrapT = clamp((dot(N, Lt) + 0.35) / 1.35, 0.0, 1.0);
  float diff = 0.36 + 0.58 * wrapB + 0.20 * wrapT;
  vec3 col = albedo * diff;
  col *= 1.0 - clamp(gillCore, 0.0, 1.0) * 0.18;

  vec3 H = normalize(Lb + V);
  col += vec3(0.78, 0.95, 1.0) * pow(max(dot(N, H), 0.0), 70.0) * 0.45;

  float fres = pow(1.0 - ndv, 2.8);
  vec3 irid = mix(C_AQUA, C_LILAC, smoothstep(0.15, 0.90, 0.5 + 0.5 * sin(s * 9.0 + v * 12.0 + ndv * 4.0 + 0.4 * t)));
  col += irid * fres * 0.50;
  col += C_MINT * pow(1.0 - ndv, 5.0) * 0.35;
  col += C_GOLD * trim * (0.10 + 0.10 * sin(s * 22.0 - t * 1.4));
  col += C_TURQ * gillRim * 0.14;
  col += vEmis;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------------- */
/* Cephalic fin shaders                                                      */
/* ------------------------------------------------------------------------- */

const FIN_VERTEX = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

void main() {
  vUv = uv;
  vec3 p = position;
  vec3 n = normalize(normal);
  float fs = uv.x;
  float t = uTime;
  float bend = fs * fs;

  p.y += 0.030 * sin(t * 1.15 + fs * 3.4 + 0.4) * bend;
  p.z += 0.030 * sin(t * 0.95 + 1.0 + fs * 2.8) * bend;
  p.x += sign(p.x) * 0.020 * sin(t * 0.85 + fs * 2.2) * bend;
  p.y += 0.030 * sin(t * 0.43) + 0.055 * sin(t * 0.58 + 0.6 - 0.12);

  vLocalPos = p;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FIN_FRAGMENT = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

const float PI = 3.14159265359;
const vec3 C_ABYSS = ${C.ABYSS};
const vec3 C_SAPPHIRE = ${C.SAPPHIRE};
const vec3 C_LAPIS = ${C.LAPIS};
const vec3 C_LAGOON = ${C.LAGOON};
const vec3 C_TURQ = ${C.TURQ};
const vec3 C_GOLD = ${C.GOLD};
const vec3 C_MINT = ${C.MINT};
const vec3 C_ICE = ${C.ICE};

${GLSL_HASH}

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float t = uTime;
  float fs = vUv.x;
  float th = vUv.y * 6.2831853;

  vec3 albedo = mix(C_ABYSS, C_SAPPHIRE, smoothstep(0.0, 0.35, fs));
  float lake = 0.5 + 0.5 * sin(fs * 15.0 + 1.3 * sin(fs * 26.0 + th) + 0.4);
  albedo = mix(albedo, mix(C_LAPIS, C_LAGOON, smoothstep(0.15, 0.45, fs)), 0.35 + 0.45 * lake);

  float zebra = pow(0.5 + 0.5 * sin(fs * 36.0 - th * 2.0 + 1.2 * sin(fs * 14.0)), 6.0);
  albedo = mix(albedo, C_TURQ, zebra * 0.38);

  float g1 = pow(0.5 + 0.5 * sin(fs * 34.0 - th * 2.0 + 1.3 * sin(fs * 11.0 + 0.4)), 26.0);
  float g2 = pow(0.5 + 0.5 * sin(fs * 64.0 + th * 3.0 - t * 0.9), 22.0);
  float gEnv = smoothstep(0.02, 0.16, fs) * (0.35 + 0.65 * fs);
  albedo = mix(albedo, C_GOLD, g1 * gEnv * 0.75);

  vec3 emis = C_GOLD * g1 * gEnv * 0.55 + C_MINT * g2 * gEnv * 0.35;

  float ridge = pow(0.5 + 0.5 * cos(th - 1.5708 + 0.6 * sin(fs * 8.0 - t * 1.2)), 7.0);
  emis += mix(C_TURQ, C_MINT, smoothstep(0.3, 1.0, fs)) * ridge * (0.35 + 0.65 * fs) * 0.65;

  vec2 fg = vec2(fs * 11.0, vUv.y * 9.0);
  vec2 fc = floor(fg);
  vec2 ff = fract(fg);
  vec2 fr = hash22(fc + 5.1);
  float fd = length(ff - (0.25 + 0.5 * fr));
  float fRnd = hash21(fc + 8.2);
  float fStar = (1.0 - smoothstep(0.05, 0.17, fd)) * step(0.62, fRnd);
  float fTw = 0.5 + 0.5 * sin(t * (1.0 + 2.0 * fr.x) + fRnd * 30.0);
  emis += C_ICE * fStar * fTw * 1.3;

  vec3 L = normalize(vec3(0.32, 0.86, 0.42));
  float wrap = clamp((dot(N, L) + 0.3) / 1.3, 0.0, 1.0);
  vec3 col = albedo * (0.32 + 0.85 * wrap) + emis;

  vec3 H = normalize(L + V);
  col += vec3(0.75, 0.96, 1.0) * pow(max(dot(N, H), 0.0), 80.0) * 0.7;

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.8);
  col += mix(C_TURQ, C_MINT, 0.55) * fres * 1.15;
  col += C_TURQ * ndv * ndv * 0.05;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------------- */
/* Tail shaders                                                              */
/* ------------------------------------------------------------------------- */

const TAIL_VERTEX = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

void main() {
  vUv = uv;
  vec3 p = position;
  vec3 n = normalize(normal);
  float ts = uv.x;
  float t = uTime;
  float env = smoothstep(0.0, 0.22, ts);

  float w1 = sin(t * 0.95 - ts * 4.4 + 0.35);
  float w2 = sin(t * 1.55 - ts * 7.0 + 1.2);
  p.x += (0.08 + 0.62 * ts * ts) * env * w1 + 0.10 * ts * ts * ts * w2;
  p.y += (0.04 + 0.27 * ts * ts) * env * sin(t * 0.78 - ts * 3.3 + 1.4);
  p.y += 0.085 * ts * ts * ts * sin(ts * 9.0 - t * 0.65 + 0.8);
  p.y += 0.030 * sin(t * 0.43) + 0.055 * sin(t * 0.58 + 0.6);

  vLocalPos = p;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const TAIL_FRAGMENT = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

const vec3 C_ABYSS = ${C.ABYSS};
const vec3 C_SAPPHIRE = ${C.SAPPHIRE};
const vec3 C_LAPIS = ${C.LAPIS};
const vec3 C_TURQ = ${C.TURQ};
const vec3 C_GOLD = ${C.GOLD};
const vec3 C_MINT = ${C.MINT};
const vec3 C_ICE = ${C.ICE};

${GLSL_HASH}

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float t = uTime;
  float ts = vUv.x;
  float th = vUv.y * 6.2831853;

  vec3 albedo = mix(C_ABYSS, C_SAPPHIRE, smoothstep(0.0, 0.55, 0.5 + 0.5 * sin(th * 2.0 + ts * 13.0)));
  albedo = mix(albedo, C_LAPIS, 0.30 + 0.28 * (0.5 + 0.5 * sin(th + ts * 21.0)));

  float topRidge = pow(0.5 + 0.5 * cos(th - 1.5708 + 0.5 * sin(ts * 8.0 - t * 1.1)), 6.0);
  albedo = mix(albedo, C_TURQ, topRidge * 0.42 * smoothstep(0.0, 0.2, ts));

  float bandCoord = ts * 60.0 - th - t * 1.15 + 0.8 * sin(ts * 13.0 + th * 2.0);
  float band1 = pow(0.5 + 0.5 * sin(bandCoord), 22.0);
  float band2 = pow(0.5 + 0.5 * sin(bandCoord * 0.5 + 1.4), 42.0);
  float bEnv = smoothstep(0.03, 0.14, ts) * (0.35 + 0.65 * (1.0 - ts));
  albedo = mix(albedo, C_GOLD, band1 * bEnv * 0.75);

  vec3 emis = C_GOLD * band1 * bEnv * 0.65 + C_MINT * band2 * bEnv * 0.55;

  float pulse = 0.5 + 0.5 * sin(ts * 44.0 - t * 2.1 + 0.4 * sin(th * 2.0));
  emis += mix(C_TURQ, C_MINT, 0.65) * topRidge * smoothstep(0.02, 0.18, ts) * (0.35 + 0.55 * pulse) * 0.95;

  vec2 cid = vec2(floor(ts * 86.0), floor(vUv.y * 9.0));
  vec2 cf = fract(vec2(ts * 86.0, vUv.y * 9.0));
  vec2 cr = hash22(cid + 3.3);
  float cd = length(cf - (0.25 + 0.5 * cr));
  float cRnd = hash21(cid + 7.9);
  float dotMask = (1.0 - smoothstep(0.07, 0.20, cd)) * step(0.55, cRnd);
  float dotTw = 0.45 + 0.55 * (0.5 + 0.5 * sin(t * (1.2 + 1.8 * cr.x) + cRnd * 31.0));
  emis += mix(C_MINT, C_ICE, 0.4) * dotMask * dotTw * 1.2 * smoothstep(0.02, 0.10, ts);

  float tipGlow = smoothstep(0.86, 1.0, ts);
  albedo = mix(albedo, C_MINT, tipGlow * 0.35);
  emis += mix(C_TURQ, C_MINT, 0.7) * tipGlow * (0.8 + 0.2 * sin(t * 2.3)) * 0.85;

  vec3 L = normalize(vec3(0.32, 0.86, 0.42));
  float wrap = clamp((dot(N, L) + 0.3) / 1.3, 0.0, 1.0);
  vec3 col = albedo * (0.34 + 0.82 * wrap) + emis;

  vec3 H = normalize(L + V);
  col += vec3(0.78, 0.96, 1.0) * pow(max(dot(N, H), 0.0), 90.0) * 0.65;

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.8);
  col += mix(C_TURQ, C_MINT, 0.6) * fres * 1.10;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------------- */
/* Eye shaders                                                               */
/* ------------------------------------------------------------------------- */

const EYE_VERTEX = `
uniform float uTime;
attribute vec3 aEye;
varying vec3 vEye;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vec3 p = position;
  float t = uTime;
  p.y += 0.030 * sin(t * 0.43) + 0.055 * sin(t * 0.58 + 0.6 - 0.256);

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normalize(normal));
  vEye = aEye;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EYE_FRAGMENT = `
uniform float uTime;
varying vec3 vEye;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

const vec3 C_ABYSS = ${C.ABYSS};
const vec3 C_SAPPHIRE = ${C.SAPPHIRE};
const vec3 C_LAPIS = ${C.LAPIS};
const vec3 C_TURQ = ${C.TURQ};
const vec3 C_GOLD = ${C.GOLD};
const vec3 C_MINT = ${C.MINT};

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float t = uTime;

  vec3 en = normalize(vEye);
  vec3 gaze = normalize(vec3(0.52, 0.10, 0.85));
  float facing = clamp(dot(en, gaze), -1.0, 1.0);
  float ang = acos(facing);

  float pupil = 1.0 - smoothstep(0.22, 0.36, ang);
  float iris = smoothstep(0.20, 0.34, ang) * (1.0 - smoothstep(0.72, 0.94, ang));

  float fiber = 0.5 + 0.5 * sin(atan(en.y, en.x) * 22.0 + ang * 26.0 + t * 0.7 + 1.5 * sin(ang * 9.0));
  vec3 irisCol = mix(C_GOLD, C_TURQ, 0.45 + 0.35 * sin(ang * 14.0 + 0.5));
  irisCol = mix(irisCol, C_LAPIS, smoothstep(0.50, 0.82, ang) * 0.55);
  irisCol *= 0.55 + 0.60 * fiber;

  vec3 col = mix(C_ABYSS, C_SAPPHIRE, 0.35 * (0.5 + 0.5 * sin(ang * 8.0)));
  col = mix(col, irisCol, iris);
  col = mix(col, vec3(0.002, 0.004, 0.012), pupil * 0.97);

  float ring = exp(-pow((ang - 0.80) / 0.07, 2.0));
  col += C_GOLD * ring * 0.55;

  vec3 L = normalize(vec3(0.32, 0.86, 0.42));
  col *= 0.55 + 0.45 * max(dot(N, L), 0.0);

  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  col += vec3(0.82, 0.97, 1.0) * (pow(ndh, 170.0) * 2.0 + pow(ndh, 28.0) * 0.20);

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  col += C_MINT * pow(1.0 - ndv, 3.0) * 0.65;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------------- */
/* Drifting bioluminescent motes                                             */
/* ------------------------------------------------------------------------- */

const MOTES_VERTEX = `
uniform float uTime;
attribute vec4 aSeed;
varying vec3 vColor;
varying float vTwinkle;

const vec3 C_MINT = ${C.MINT};
const vec3 C_TURQ = ${C.TURQ};
const vec3 C_GOLD = ${C.GOLD};
const vec3 C_ICE = ${C.ICE};

void main() {
  vec3 p = position;
  float t = uTime;

  p.x += 0.30 * sin(t * 0.24 + aSeed.x * 6.283 + p.z * 0.45);
  p.y += 0.24 * sin(t * 0.31 + aSeed.y * 6.283 + p.x * 0.50);
  p.z += 0.22 * cos(t * 0.21 + aSeed.x * 5.0 + p.y * 0.70);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float sz = 0.65 + aSeed.z * 2.2;
  gl_PointSize = sz * (54.0 / max(-mv.z, 1.0));

  float tw = 0.5 + 0.5 * sin(t * (0.8 + aSeed.y * 1.6) + aSeed.x * 24.0);
  vTwinkle = 0.35 + 0.65 * pow(tw, 1.6);

  vec3 col = mix(C_TURQ, C_MINT, smoothstep(0.15, 0.85, aSeed.w));
  col = mix(col, C_GOLD, smoothstep(0.86, 1.0, aSeed.w) * 0.90);
  col = mix(col, C_ICE, 0.25 * (1.0 - smoothstep(0.0, 0.25, aSeed.w)));
  vColor = col;
}
`;

const MOTES_FRAGMENT = `
uniform float uTime;
varying vec3 vColor;
varying float vTwinkle;

void main() {
  vec2 pc = gl_PointCoord - 0.5;
  float d = length(pc) * 2.0;
  float core = exp(-d * d * 6.5);
  float halo = exp(-d * d * 2.0) * 0.42;
  float fade = 1.0 - smoothstep(0.65, 1.0, d);
  float alpha = (core + halo) * vTwinkle * fade;
  if (alpha < 0.004) discard;

  vec3 col = vColor * (0.85 + 1.15 * core) * (0.7 + 0.5 * vTwinkle);
  gl_FragColor = vec4(col, alpha * 0.36);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------------- */

export function makeRay() {
  const group = new THREE.Group();
  group.name = "GlasswingManta";

  const timeUniform = { value: 0 };

  /* Dorsal and ventral skin surfaces */
  const dorsalMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: SURFACE_VERTEX,
    fragmentShader: DORSAL_FRAGMENT,
    side: THREE.DoubleSide,
  });
  const ventralMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: SURFACE_VERTEX,
    fragmentShader: VENTRAL_FRAGMENT,
    side: THREE.DoubleSide,
  });

  const dorsal = new THREE.Mesh(buildSurfaceGeometry(1), dorsalMaterial);
  dorsal.name = "GlasswingDorsal";
  dorsal.frustumCulled = false;
  group.add(dorsal);

  const ventral = new THREE.Mesh(buildSurfaceGeometry(-1), ventralMaterial);
  ventral.name = "GlasswingVentral";
  ventral.frustumCulled = false;
  group.add(ventral);

  /* Cephalic fins */
  const finMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: FIN_VERTEX,
    fragmentShader: FIN_FRAGMENT,
    side: THREE.DoubleSide,
  });
  const fins = new THREE.Mesh(buildCephalicFinGeometry(), finMaterial);
  fins.name = "GlasswingCephalicFins";
  fins.frustumCulled = false;
  group.add(fins);

  /* Tail */
  const tailMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: TAIL_VERTEX,
    fragmentShader: TAIL_FRAGMENT,
    side: THREE.DoubleSide,
  });
  const tail = new THREE.Mesh(buildTailGeometry(), tailMaterial);
  tail.name = "GlasswingTail";
  tail.frustumCulled = false;
  group.add(tail);

  /* Eyes */
  const eyeMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: EYE_VERTEX,
    fragmentShader: EYE_FRAGMENT,
    side: THREE.DoubleSide,
  });
  const eyes = new THREE.Mesh(buildEyesGeometry(), eyeMaterial);
  eyes.name = "GlasswingEyes";
  eyes.frustumCulled = false;
  group.add(eyes);

  /* Suspended motes */
  const motesMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform },
    vertexShader: MOTES_VERTEX,
    fragmentShader: MOTES_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(buildMotesGeometry(), motesMaterial);
  motes.name = "GlasswingMotes";
  motes.frustumCulled = false;
  motes.renderOrder = 10;
  group.add(motes);

  function update(t) {
    timeUniform.value = Number.isFinite(t) ? t : 0;
  }

  return { group, update };
}
