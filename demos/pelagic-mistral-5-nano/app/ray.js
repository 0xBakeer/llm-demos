import * as THREE from './three.js';

// Glasswing manta ray — fully procedural, no external assets.
// Y up, swims toward +Z. makeRay() -> { group, update(t) }, t = absolute seconds.
// Colors below are explicit sRGB hex; three converts them to the linear working
// space, and the shaders re-encode on output via <colorspace_fragment>.

const NOISE_GLSL = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 hash22(vec2 p) {
  float n = hash21(p);
  return vec2(n, hash21(p + 7.7));
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

const RAY_VERT = `
uniform float uTime;
uniform float uOmega;

attribute float aSpan;
attribute float aPart;
attribute float aT;

varying vec3 vViewPos;
varying vec3 vNormalView;
varying vec3 vObjN;
varying vec3 vRest;
varying float vSpan;
varying float vPart;
varying float vT;

vec3 offsetAt(vec3 p, float span, float part, float t) {
  float w = uTime * uOmega;
  vec3 off = vec3(0.0);
  float lag = span * 2.4;
  float flap = sin(w - lag);
  off.y += 0.85 * pow(span, 1.6) * flap;
  off.y += 0.22 * pow(span, 3.0) * sin(w - lag + 1.3);
  off.y += 0.08 * span * span;
  float roll = 0.25 * span * sin(w - lag + 0.6);
  off.y += -roll * (p.z + 0.15);
  off.x += -sign(p.x) * 0.10 * span * span * flap;
  off.y += 0.06 * sin(0.5 * w) * (1.0 - 0.5 * span);
  off.y += 0.035 * p.z * sin(0.5 * w + 0.4);
  if (part > 0.5 && part < 1.5) {
    off.x += 0.45 * pow(t, 1.6) * sin(0.8 * w - t * 3.5);
    off.y += 0.22 * pow(t, 1.6) * sin(0.8 * w - t * 3.5 + 1.0);
  } else if (part > 1.5 && part < 2.5) {
    off.x += sign(p.x) * 0.06 * t * sin(0.9 * w + t * 2.0);
    off.y += 0.05 * t * sin(0.9 * w + t * 2.0 + 0.8);
  }
  return off;
}

void main() {
  vRest = position;
  vSpan = aSpan;
  vPart = aPart;
  vT = aT;
  vObjN = normal;

  vec3 p = position;
  vec3 P0 = p + offsetAt(p, aSpan, aPart, aT);

  vec3 helper = abs(normal.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 t1 = normalize(cross(helper, normal));
  vec3 t2 = normalize(cross(normal, t1));
  float eps = 0.035;
  vec3 q1 = p + t1 * eps;
  vec3 q2 = p + t2 * eps;
  vec3 P1 = q1 + offsetAt(q1, aSpan, aPart, aT);
  vec3 P2 = q2 + offsetAt(q2, aSpan, aPart, aT);
  vec3 n = normalize(cross(P1 - P0, P2 - P0));
  if (dot(n, normal) < 0.0) n = -n;

  vec4 mv = modelViewMatrix * vec4(P0, 1.0);
  vViewPos = mv.xyz;
  vNormalView = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}
`;

const RAY_FRAG = `
uniform float uTime;
uniform vec3 uLapis;
uniform vec3 uTurq;
uniform vec3 uLagoon;
uniform vec3 uMint;
uniform vec3 uGold;
uniform vec3 uPearl;

varying vec3 vViewPos;
varying vec3 vNormalView;
varying vec3 vObjN;
varying vec3 vRest;
varying float vSpan;
varying float vPart;
varying float vT;

${NOISE_GLSL}

void main() {
  vec3 N = normalize(vNormalView);
  vec3 V = normalize(-vViewPos);
  vec3 L1 = normalize(vec3(-0.35, 0.65, 0.55));
  vec3 L2 = normalize(vec3(0.55, -0.35, 0.35));
  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);
  vec3 H1 = normalize(L1 + V);
  float spec = pow(max(dot(N, H1), 0.0), 48.0);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

  vec3 col;

  if (vPart > 2.5) {
    col = vec3(0.006, 0.010, 0.022);
    col += uGold * pow(fres, 1.3) * 0.9;
    col += vec3(1.0) * pow(max(dot(N, H1), 0.0), 90.0) * 1.4;
  } else {
    vec3 p = vRest;
    float phi = atan(p.x, p.z);
    float span = vSpan;

    float n1 = fbm(p.xz * 1.6 + vec2(0.0, uTime * 0.02));
    float n2 = fbm(p.xz * 3.3 - vec2(uTime * 0.015, 0.0));
    vec3 dorsal = mix(uLapis, uLagoon, smoothstep(0.25, 0.75, n1));
    dorsal = mix(dorsal, uTurq, smoothstep(0.55, 0.9, n2) * 0.6);
    dorsal = mix(dorsal, uLapis * 0.55, smoothstep(0.5, 1.0, span) * 0.5);
    float bands = 0.5 + 0.5 * sin(span * 22.0 + n1 * 5.0);
    dorsal *= 0.92 + 0.08 * bands;

    float veinPhase = phi * 13.0 + fbm(p.xz * 2.0) * 3.0;
    float vein = smoothstep(0.93, 1.0, sin(veinPhase)) * smoothstep(0.12, 0.35, span) * (1.0 - smoothstep(0.85, 1.0, span));
    dorsal = mix(dorsal, uGold, vein * 0.45);

    float speck = step(0.985, hash21(floor(p.xz * 90.0)));
    dorsal = mix(dorsal, uLapis * 0.35, speck * 0.5);
    float dust = step(0.992, hash21(floor(p.xz * 70.0) + 13.0));
    dorsal = mix(dorsal, uGold, dust * 0.7);

    if (vPart > 0.5 && vPart < 2.5) {
      dorsal = mix(dorsal, mix(uLapis, uTurq, 0.45), 0.45);
    }

    vec3 ventral = uPearl;
    float pearlN = fbm(p.xz * 4.0);
    ventral = mix(ventral, mix(uPearl, uMint, 0.35), pearlN * 0.5);
    ventral += uMint * fres * 0.30;

    float gills = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float gx = 0.17 + fi * 0.085;
      float gz = 0.58 - fi * 0.055;
      float dd = length(vec2((abs(p.x) - gx) * 1.2, (p.z - gz) * 0.45));
      gills = max(gills, 1.0 - smoothstep(0.0, 0.035, dd));
    }
    float mouth = (1.0 - smoothstep(0.0, 0.030, abs(p.z - (1.06 - 0.9 * p.x * p.x)))) * (1.0 - smoothstep(0.30, 0.40, abs(p.x)));
    ventral = mix(ventral, vec3(0.015, 0.03, 0.05), gills * 0.75);
    ventral = mix(ventral, vec3(0.015, 0.025, 0.045), mouth * 0.85);

    float vent = 1.0 - smoothstep(-0.35, 0.25, normalize(vObjN).y);
    vec3 albedo = mix(dorsal, ventral, vent);

    vec2 sp = p.xz * 7.0;
    vec2 cell = floor(sp);
    vec2 rnd = hash22(cell);
    vec2 cpos = cell + 0.15 + 0.7 * rnd;
    float d = length(sp - cpos);
    float exists = step(0.45, hash21(cell + 3.1));
    float tw = 0.55 + 0.45 * sin(uTime * 2.0 + 6.2831 * rnd.x);
    float star = (1.0 - smoothstep(0.0, 0.07, d)) * exists * tw;
    float glow = (1.0 - smoothstep(0.0, 0.25, d)) * 0.22 * exists * tw;
    float starMask = smoothstep(0.15, 0.4, span) * (0.35 + 0.65 * vein);
    vec3 emissive = uMint * (star * 1.6 + glow) * starMask;

    float flowPhase = span * 16.0 - uTime * 1.1 + fbm(p.xz * 2.5 + uTime * 0.05) * 5.0;
    float flowLine = smoothstep(0.90, 1.0, sin(flowPhase)) * smoothstep(0.15, 0.4, span);
    emissive += uMint * flowLine * 0.7;

    if (vPart > 0.5 && vPart < 1.5) {
      float tl = smoothstep(0.90, 1.0, sin(vT * 26.0 - uTime * 2.0));
      emissive += uMint * tl * 0.6 * vT;
      emissive += uGold * smoothstep(0.85, 1.0, vT) * 0.5;
    }
    if (vPart > 1.5 && vPart < 2.5) {
      emissive += uGold * smoothstep(0.75, 1.0, vT) * 0.45;
      emissive += uMint * smoothstep(0.90, 1.0, sin(vT * 18.0 - uTime * 1.5)) * 0.4;
    }

    col = albedo * (0.32 + 0.68 * diff1);
    col += albedo * vec3(0.25, 0.45, 0.75) * diff2 * 0.45;
    col += vec3(0.85, 0.95, 1.0) * spec * 0.30;
    col += mix(uTurq, uMint, 0.5) * fres * 1.15;
    col += uGold * pow(fres, 2.0) * 0.12;
    col += emissive * (1.0 - vent * 0.7);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const BG_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BG_FRAG = `
uniform float uTime;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uGlow;
varying vec3 vDir;

${NOISE_GLSL}

void main() {
  vec3 dir = normalize(vDir);
  vec3 col = mix(uBottom, uTop, smoothstep(-0.7, 0.9, dir.y));
  float glow = pow(max(dot(dir, normalize(vec3(0.0, -0.12, -1.0))), 0.0), 6.0);
  col += uGlow * glow * 0.6;
  float n = fbm(dir.xz * 3.0 + dir.y * 2.0 + uTime * 0.01);
  col *= 0.90 + 0.20 * n;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const POINT_VERT = `
uniform float uTime;
attribute float aSeed;
attribute float aSize;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.25 + aSeed * 6.2831) * 0.35;
  p.y += sin(uTime * 0.18 + aSeed * 12.0) * 0.25 + sin(uTime * 0.07 + aSeed * 3.0) * 0.2;
  p.z += cos(uTime * 0.22 + aSeed * 9.0) * 0.35;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * (900.0 / max(0.001, -mv.z));
  vAlpha = 0.25 + 0.35 * (0.5 + 0.5 * sin(uTime * 0.8 + aSeed * 20.0));
}
`;

const POINT_FRAG = `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = (1.0 - smoothstep(0.05, 0.5, d)) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function makeRay() {
  const group = new THREE.Group();
  group.name = 'glasswing-manta';

  const TWO_PI = Math.PI * 2;

  // Planform outline, right half, nose (z=1.35) -> tail base (z=-1.75).
  // Polar (phi, R) knots keep the outline star-shaped for the radial grid.
  const outline = [
    [0.00, 1.35], [0.35, 1.28], [0.90, 1.05], [1.70, 0.70],
    [2.60, 0.25], [3.40, -0.35], [3.90, -0.90], [3.55, -1.25],
    [2.60, -1.45], [1.50, -1.60], [0.60, -1.70], [0.00, -1.75],
  ];
  const phiKnots = [];
  const rKnots = [];
  for (const [x, z] of outline) {
    phiKnots.push(Math.atan2(x, z));
    rKnots.push(Math.hypot(x, z));
  }

  function catmull(xs, ys, x) {
    const n = xs.length;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
    const y0 = ys[i];
    const y1 = ys[i + 1];
    const ym = ys[Math.max(0, i - 1)];
    const yp = ys[Math.min(n - 1, i + 2)];
    const m0 = 0.5 * (y1 - ym);
    const m1 = 0.5 * (yp - y0);
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1;
  }

  function radiusAt(phi) {
    let a = phi % TWO_PI;
    if (a < 0) a += TWO_PI;
    if (a > Math.PI) a = TWO_PI - a;
    return catmull(phiKnots, rKnots, a);
  }

  function spanAt(x) {
    let s = Math.min(1, Math.abs(x) / 3.9);
    s = Math.max(0, (s - 0.12) / 0.88);
    return s * s * (3 - 2 * s);
  }

  function thickness(x, z, r) {
    const edge = 0.018 + 0.05 * (1 - r);
    const bump = 0.34 * Math.exp(-((x / 1.2) ** 2 + ((z - 0.25) / 1.05) ** 2)) * (1 - r * r);
    return edge + bump;
  }

  // ---------- geometry accumulation (single merged buffer) ----------
  const positions = [];
  const spans = [];
  const parts = [];
  const ts = [];
  const indices = [];

  function addVertex(x, y, z, span, part, t) {
    positions.push(x, y, z);
    spans.push(span);
    parts.push(part);
    ts.push(t);
    return positions.length / 3 - 1;
  }

  // Body + wings: polar grid, top and bottom shells + thin rim.
  const NPHI = 180;
  const NR = 40;
  const topIdx = [];
  const botIdx = [];
  const cTop = addVertex(0, thickness(0, 0, 0), 0, 0, 0, 0);
  const cBot = addVertex(0, -thickness(0, 0, 0), 0, 0, 0, 0);
  for (let j = 1; j <= NR; j++) {
    const r = j / NR;
    const rowT = [];
    const rowB = [];
    for (let i = 0; i < NPHI; i++) {
      const phi = (i / NPHI) * TWO_PI;
      const R = radiusAt(phi);
      const x = r * R * Math.sin(phi);
      const z = r * R * Math.cos(phi);
      const h = thickness(x, z, r);
      const span = spanAt(x);
      rowT.push(addVertex(x, h, z, span, 0, 0));
      rowB.push(addVertex(x, -h, z, span, 0, 0));
    }
    topIdx.push(rowT);
    botIdx.push(rowB);
  }
  for (let i = 0; i < NPHI; i++) {
    const i2 = (i + 1) % NPHI;
    indices.push(cTop, topIdx[0][i], topIdx[0][i2]);
    indices.push(cBot, botIdx[0][i2], botIdx[0][i]);
  }
  for (let j = 0; j < NR - 1; j++) {
    for (let i = 0; i < NPHI; i++) {
      const i2 = (i + 1) % NPHI;
      const a = topIdx[j][i], b = topIdx[j][i2], c = topIdx[j + 1][i2], d = topIdx[j + 1][i];
      indices.push(a, d, c, a, c, b);
      const aB = botIdx[j][i], bB = botIdx[j][i2], cB = botIdx[j + 1][i2], dB = botIdx[j + 1][i];
      indices.push(aB, cB, dB, aB, bB, cB);
    }
  }
  const lastT = topIdx[NR - 1];
  const lastB = botIdx[NR - 1];
  for (let i = 0; i < NPHI; i++) {
    const i2 = (i + 1) % NPHI;
    indices.push(lastT[i], lastB[i], lastB[i2]);
    indices.push(lastT[i], lastB[i2], lastT[i2]);
  }

  // Tapered tube builder (tail, cephalic fins). mirror negates x and flips winding.
  function addTube(curve, segs, radial, radiusFn, part, flattenY, mirror) {
    const up = new THREE.Vector3(0, 1, 0);
    const pts = [];
    const tans = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      pts.push(curve.getPoint(t));
      tans.push(curve.getTangent(t).normalize());
    }
    const sx = mirror ? -1 : 1;
    const ringIdx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const T = tans[i];
      const side = new THREE.Vector3().crossVectors(T, up);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
      side.normalize();
      const up2 = new THREE.Vector3().crossVectors(side, T).normalize();
      const rad = radiusFn(t);
      const row = [];
      for (let k = 0; k < radial; k++) {
        const th = (k / radial) * TWO_PI;
        const p = pts[i].clone()
          .addScaledVector(side, rad * Math.cos(th))
          .addScaledVector(up2, rad * Math.sin(th) * flattenY);
        row.push(addVertex(p.x * sx, p.y, p.z, spanAt(p.x * sx), part, t));
      }
      ringIdx.push(row);
    }
    for (let i = 0; i < segs; i++) {
      for (let k = 0; k < radial; k++) {
        const k2 = (k + 1) % radial;
        const a = ringIdx[i][k], b = ringIdx[i][k2], c = ringIdx[i + 1][k2], d = ringIdx[i + 1][k];
        if (!mirror) indices.push(a, c, b, a, d, c);
        else indices.push(a, b, c, a, c, d);
      }
    }
  }

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.00, -1.50),
    new THREE.Vector3(0.04, 0.05, -2.30),
    new THREE.Vector3(0.16, 0.09, -3.10),
    new THREE.Vector3(0.30, 0.05, -3.85),
    new THREE.Vector3(0.24, -0.03, -4.45),
    new THREE.Vector3(0.04, -0.07, -4.85),
    new THREE.Vector3(-0.16, -0.05, -5.00),
  ]);
  addTube(tailCurve, 72, 10, (t) => 0.075 * Math.pow(1 - t, 0.85) + 0.004, 1, 1.0, false);

  const cephCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.28, -0.03, 1.10),
    new THREE.Vector3(0.40, -0.04, 1.42),
    new THREE.Vector3(0.50, -0.02, 1.68),
    new THREE.Vector3(0.48, 0.05, 1.86),
    new THREE.Vector3(0.36, 0.11, 1.95),
  ]);
  const cephRadius = (t) => 0.07 * Math.pow(1 - t, 0.7) + 0.012;
  addTube(cephCurve, 28, 8, cephRadius, 2, 0.65, false);
  addTube(cephCurve, 28, 8, cephRadius, 2, 0.65, true);

  // Eyes: small UV spheres, shaded as glossy dark orbs with a gold rim.
  function addSphere(cx, cy, cz, radius, part) {
    const segs = 18;
    const rings = 12;
    const top = addVertex(cx, cy + radius, cz, spanAt(cx), part, 0);
    const grid = [];
    for (let j = 1; j < rings; j++) {
      const theta = (j / rings) * Math.PI;
      const row = [];
      for (let k = 0; k < segs; k++) {
        const psi = (k / segs) * TWO_PI;
        const x = cx + radius * Math.sin(theta) * Math.cos(psi);
        const y = cy + radius * Math.cos(theta);
        const z = cz + radius * Math.sin(theta) * Math.sin(psi);
        row.push(addVertex(x, y, z, spanAt(x), part, 0));
      }
      grid.push(row);
    }
    const bot = addVertex(cx, cy - radius, cz, spanAt(cx), part, 0);
    for (let k = 0; k < segs; k++) {
      const k2 = (k + 1) % segs;
      indices.push(top, grid[0][k2], grid[0][k]);
    }
    for (let j = 0; j < grid.length - 1; j++) {
      for (let k = 0; k < segs; k++) {
        const k2 = (k + 1) % segs;
        const a = grid[j][k], b = grid[j][k2], c = grid[j + 1][k], d = grid[j + 1][k2];
        indices.push(a, b, c, b, d, c);
      }
    }
    const last = grid[grid.length - 1];
    for (let k = 0; k < segs; k++) {
      const k2 = (k + 1) % segs;
      indices.push(bot, last[k], last[k2]);
    }
  }
  addSphere(0.46, 0.06, 1.02, 0.055, 3);
  addSphere(-0.46, 0.06, 1.02, 0.055, 3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aSpan', new THREE.Float32BufferAttribute(spans, 1));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(parts, 1));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(ts, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOmega: { value: 2.0 },
      uLapis: { value: new THREE.Color(0x1d3f8f) },
      uTurq: { value: new THREE.Color(0x18b7ae) },
      uLagoon: { value: new THREE.Color(0x2f7fd6) },
      uMint: { value: new THREE.Color(0xb9ffe9) },
      uGold: { value: new THREE.Color(0xf2c14e) },
      uPearl: { value: new THREE.Color(0xeef7f2) },
    },
    vertexShader: RAY_VERT,
    fragmentShader: RAY_FRAG,
  });
  const rayMesh = new THREE.Mesh(geo, rayMat);
  rayMesh.frustumCulled = false;
  group.add(rayMesh);

  // Dark blue background dome (rendered first, writes no depth).
  const bgMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTop: { value: new THREE.Color(0x0a2740) },
      uBottom: { value: new THREE.Color(0x01060f) },
      uGlow: { value: new THREE.Color(0x0e3a5c) },
    },
    vertexShader: BG_VERT,
    fragmentShader: BG_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const bgMesh = new THREE.Mesh(new THREE.SphereGeometry(45, 48, 32), bgMat);
  bgMesh.renderOrder = -10;
  bgMesh.frustumCulled = false;
  group.add(bgMesh);

  // Drifting marine snow, one batched Points draw call.
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const pPos = [];
  const pSeed = [];
  const pSize = [];
  for (let i = 0; i < 240; i++) {
    pPos.push((rand() - 0.5) * 14, (rand() - 0.5) * 6.4, -7 + rand() * 11);
    pSeed.push(rand());
    pSize.push(0.02 + rand() * 0.05);
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
  moteGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(pSeed, 1));
  moteGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(pSize, 1));
  const moteMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xa8e6ff) },
    },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  group.add(motes);

  function update(t) {
    rayMat.uniforms.uTime.value = t;
    bgMat.uniforms.uTime.value = t;
    moteMat.uniforms.uTime.value = t;
  }

  return { group, update };
}
