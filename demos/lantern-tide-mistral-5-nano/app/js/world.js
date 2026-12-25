// world.js — procedural canal at blue hour: sky, water, tiled roofs, stone arch,
// lit windows and the little skiff. All geometry is generated locally.
import { mulberry32, vadd, vsub, vscale, vcross, vnorm } from './util.js';

export const FOG = {
  color: [0.045, 0.07, 0.15],
  density: 0.0048,
  horizon: [0.055, 0.085, 0.18],
};

// ---------- mesh builder ----------
class MeshBuilder {
  constructor() {
    this.data = []; // interleaved: pos3 nrm3 col3 emi3 roof1
  }
  vert(p, n, c, e, roof) {
    this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], e[0], e[1], e[2], roof);
  }
  tri(a, b, c, n, col, emi = [0, 0, 0], roof = 0) {
    this.vert(a, n, col, emi, roof);
    this.vert(b, n, col, emi, roof);
    this.vert(c, n, col, emi, roof);
  }
  quad(a, b, c, d, n, col, emi = [0, 0, 0], roof = 0) {
    this.tri(a, b, c, n, col, emi, roof);
    this.tri(a, c, d, n, col, emi, roof);
  }
  box(cx, cy, cz, sx, sy, sz, col, emi = [0, 0, 0], roof = 0) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2;
    const y0 = cy - sy / 2, y1 = cy + sy / 2;
    const z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, emi, roof);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, emi, roof);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, emi, roof);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, emi, roof);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, emi, roof);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, emi, roof);
  }
  // gable roof, ridge running along z
  gable(cx, cy, cz, sx, sy, sz, col) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2;
    const z0 = cz - sz / 2, z1 = cz + sz / 2;
    const yE = cy, yR = cy + sy;
    const nl = vnorm([-sy, sx / 2, 0]);
    const nr = vnorm([sy, sx / 2, 0]);
    this.quad([x0, yE, z1], [cx, yR, z1], [cx, yR, z0], [x0, yE, z0], nl, col, [0, 0, 0], 1);
    this.quad([cx, yR, z1], [x1, yE, z1], [x1, yE, z0], [cx, yR, z0], nr, col, [0, 0, 0], 1);
    this.tri([x0, yE, z1], [x1, yE, z1], [cx, yR, z1], [0, 0, 1], col, [0, 0, 0], 1);
    this.tri([x1, yE, z0], [x0, yE, z0], [cx, yR, z0], [0, 0, -1], col, [0, 0, 0], 1);
  }
  // annulus sector extruded along z (stone arch ring)
  archRing(cx, cy, z0, z1, rIn, rOut, a0, a1, col) {
    const p = (r, a, z) => [cx + r * Math.cos(a), cy + r * Math.sin(a), z];
    const am = (a0 + a1) / 2;
    const nOut = [Math.cos(am), Math.sin(am), 0];
    const nIn = [-Math.cos(am), -Math.sin(am), 0];
    const i00 = p(rIn, a0, z0), i01 = p(rIn, a0, z1);
    const o00 = p(rOut, a0, z0), o01 = p(rOut, a0, z1);
    const i10 = p(rIn, a1, z0), i11 = p(rIn, a1, z1);
    const o10 = p(rOut, a1, z0), o11 = p(rOut, a1, z1);
    this.quad(i00, o00, o10, i10, [0, 0, -1], col); // front
    this.quad(i01, i11, o11, o01, [0, 0, 1], col); // back
    this.quad(o00, o01, o11, o10, nOut, col); // outer curve
    this.quad(i00, i10, i11, i01, nIn, col); // inner curve
    const t0 = [-Math.sin(a0), Math.cos(a0), 0];
    const t1 = [Math.sin(a1), -Math.cos(a1), 0];
    this.quad(i00, i01, o01, o00, t0, col); // cap at a0
    this.quad(i10, o10, o11, i11, t1, col); // cap at a1
  }
  // beam between two points (poles, rails)
  beam(a, b, t, col) {
    const dir = vnorm(vsub(b, a));
    const up = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const side = vnorm(vcross(dir, up));
    const up2 = vcross(side, dir);
    const h = t / 2;
    const corner = (p, s1, s2) => vadd(p, vadd(vscale(side, s1 * h), vscale(up2, s2 * h)));
    const a00 = corner(a, -1, -1), a01 = corner(a, -1, 1), a10 = corner(a, 1, -1), a11 = corner(a, 1, 1);
    const b00 = corner(b, -1, -1), b01 = corner(b, -1, 1), b10 = corner(b, 1, -1), b11 = corner(b, 1, 1);
    this.quad(a00, a10, b10, b00, vscale(up2, -1), col);
    this.quad(a01, b01, b11, a11, up2, col);
    this.quad(a00, b00, b01, a01, vscale(side, -1), col);
    this.quad(a10, a11, b11, b10, side, col);
    this.quad(a00, a01, a11, a10, vscale(dir, -1), col);
    this.quad(b00, b10, b11, b01, dir, col);
  }
  build() {
    return new Float32Array(this.data);
  }
  get vertexCount() {
    return this.data.length / 13;
  }
}

function buildArch(mb, z) {
  const R = 18, springY = 8, thick = 2.2, depth = 5;
  const stone = [0.11, 0.115, 0.14];
  mb.box(22, springY / 2, z, 8, springY, depth, stone);
  mb.box(-22, springY / 2, z, 8, springY, depth, stone);
  const segs = 20;
  for (let i = 0; i < segs; i++) {
    const a0 = (Math.PI * i) / segs, a1 = (Math.PI * (i + 1)) / segs;
    mb.archRing(0, springY, z - depth / 2, z + depth / 2, R, R + thick, a0, a1, stone);
  }
  const deckY = springY + R + thick + 0.6;
  mb.box(0, deckY, z, 2 * (R + thick) + 8, 1.2, depth + 1, stone);
  mb.box(0, deckY + 1.1, z - depth / 2 - 0.2, 2 * (R + thick) + 8, 1.0, 0.4, stone);
  mb.box(0, deckY + 1.1, z + depth / 2 + 0.2, 2 * (R + thick) + 8, 1.0, 0.4, stone);
  // a few lit windows on the bridge
  for (const wx of [-10, 0, 10]) {
    mb.quad(
      [wx - 0.3, deckY - 0.1, z + depth / 2 + 0.51], [wx + 0.3, deckY - 0.1, z + depth / 2 + 0.51],
      [wx + 0.3, deckY + 0.5, z + depth / 2 + 0.51], [wx - 0.3, deckY + 0.5, z + depth / 2 + 0.51],
      [0, 0, 1], [0.01, 0.01, 0.015], [0.45, 0.27, 0.11],
    );
  }
}

function buildSkiff(mb, pos) {
  const [x, , z] = pos;
  const hull = [0.05, 0.055, 0.07];
  const dark = [0.04, 0.045, 0.06];
  mb.box(x, 0.30, z, 3.4, 0.6, 1.2, hull);
  mb.box(x + 1.9, 0.42, z, 1.2, 0.5, 0.7, hull);
  const px = x - 0.4;
  mb.box(px, 1.15, z, 0.42, 1.1, 0.3, dark); // body
  mb.box(px, 1.80, z, 0.26, 0.3, 0.26, dark); // head
  mb.beam([px, 1.45, z], [px + 1.7, 0.02, z + 0.25], 0.05, [0.03, 0.03, 0.04]); // pole
  mb.box(x + 2.3, 0.72, z, 0.12, 0.16, 0.12, [0.06, 0.05, 0.03], [0.5, 0.3, 0.12]); // tiny lamp
}

export function buildWorld(seed = 777) {
  const rand = mulberry32(seed);
  const mb = new MeshBuilder();
  const wallCol = [0.06, 0.065, 0.085];
  const roofCol = [0.06, 0.065, 0.08];
  const farCol = [0.03, 0.035, 0.05];

  for (const side of [-1, 1]) {
    // near row along the canal
    let z = -30;
    while (z > -250) {
      const w = 10 + rand() * 8;
      const d = 8 + rand() * 6;
      const h = 6 + rand() * 7;
      const x = side * (36 + rand() * 8);
      const cz = z - w / 2;
      mb.box(x, h / 2, cz, d, h, w, wallCol);
      mb.gable(x, h, cz, d + 0.8, 2.2 + rand() * 1.6, w + 0.8, roofCol);
      // windows on the facade facing the canal
      const faceX = x - side * (d / 2 + 0.03);
      const nx = -side;
      const floors = Math.max(1, Math.floor(h / 3));
      const cols = Math.max(1, Math.floor(w / 3));
      for (let fl = 0; fl < floors; fl++) {
        for (let c = 0; c < cols; c++) {
          if (rand() > 0.22) continue;
          const wy = 1.6 + fl * 3;
          const wz = cz - w / 2 + (w * (c + 0.5)) / cols;
          const lit = rand() < 0.5;
          const k = 0.2 + rand() * 0.3;
          const emi = lit ? [0.9 * k, 0.55 * k, 0.22 * k] : [0.008, 0.01, 0.015];
          const hw = 0.3, hh = 0.5;
          mb.quad(
            [faceX, wy - hh, wz - hw], [faceX, wy - hh, wz + hw],
            [faceX, wy + hh, wz + hw], [faceX, wy + hh, wz - hw],
            [nx, 0, 0], [0.01, 0.01, 0.015], emi,
          );
        }
      }
      z -= w + 2 + rand() * 4;
    }
    // second, taller row further out for layered depth
    let z2 = -36;
    while (z2 > -260) {
      const w = 14 + rand() * 10;
      const d = 10 + rand() * 8;
      const h = 9 + rand() * 9;
      const x = side * (56 + rand() * 14);
      const cz = z2 - w / 2;
      mb.box(x, h / 2, cz, d, h, w, farCol);
      mb.gable(x, h, cz, d + 1, 3 + rand() * 2, w + 1, farCol);
      z2 -= w + 4 + rand() * 6;
    }
  }
  // far skyline closing the vista
  for (let i = 0; i < 10; i++) {
    const x = -120 + rand() * 240;
    const z = -262 - rand() * 40;
    const w = 15 + rand() * 18;
    const h = 10 + rand() * 16;
    mb.box(x, h / 2, z, w, h, w * 0.8, farCol);
  }
  buildArch(mb, -65);
  buildSkiff(mb, [-8, 0, 4]);
  return { data: mb.build(), vertexCount: mb.vertexCount };
}

// ---------- shaders ----------
export const SKY_VS = `#version 300 es
out vec2 vNdc;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vNdc = p;
  gl_Position = vec4(p, 0.999, 1.0);
}
`;

export const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform float uTime;
uniform float uAspect;
uniform vec3 uHorizon;
out vec4 outColor;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  float h = vNdc.y;
  vec3 top = vec3(0.008, 0.018, 0.055);
  vec3 col = mix(uHorizon, top, smoothstep(-0.02, 0.65, h));
  col += vec3(0.07, 0.04, 0.025) * exp(-abs(h + 0.03) * 16.0) * 0.6;
  vec2 sp = vec2(vNdc.x * uAspect, vNdc.y) * 90.0;
  vec2 id = floor(sp);
  vec2 f = fract(sp) - 0.5;
  float rnd = hash(id);
  float star = step(0.982, rnd) * smoothstep(0.10, 0.0, length(f));
  star *= 0.55 + 0.45 * sin(uTime * 1.7 + rnd * 40.0);
  col += vec3(0.65, 0.75, 1.0) * star * smoothstep(0.15, 0.6, h) * 0.9;
  outColor = vec4(col, 1.0);
}
`;

export const WATER_VS = `#version 300 es
layout(location=0) in vec2 aXZ;
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vec3 p = vec3(aXZ.x, 0.0, aXZ.y);
  vWorld = p;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

export const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uHorizon;
uniform vec3 uGlowPos[12];
uniform vec3 uGlowCol[12];
out vec4 outColor;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec2 waveGrad(vec2 p, vec2 dir, float freq, float amp, float speed, float t) {
  float ph = dot(p, dir) * freq + t * speed;
  return dir * (amp * freq * cos(ph));
}
void main() {
  vec3 P = vWorld;
  float t = uTime;
  vec2 g = vec2(0.0);
  g += waveGrad(P.xz, normalize(vec2(0.8, 0.6)), 0.55, 0.08, 1.3, t);
  g += waveGrad(P.xz, normalize(vec2(-0.5, 0.9)), 0.9, 0.05, 1.7, t);
  g += waveGrad(P.xz, normalize(vec2(0.2, -0.98)), 1.7, 0.03, 2.3, t);
  g += waveGrad(P.xz, normalize(vec2(-0.9, -0.4)), 3.1, 0.016, 3.1, t);
  g += waveGrad(P.xz, normalize(vec2(0.6, -0.8)), 5.3, 0.008, 4.2, t);
  // break the regularity with slow noise
  float nm = vnoise(P.xz * 0.12 + vec2(t * 0.05, -t * 0.04));
  g *= 0.7 + 0.6 * nm;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(uCamPos - P);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  vec3 deep = vec3(0.016, 0.035, 0.08);
  vec3 col = mix(deep, uHorizon * 0.9, clamp(fres * 0.9 + 0.06, 0.0, 1.0));
  float spec = pow(max(dot(reflect(-V, n), normalize(vec3(0.2, 0.6, -0.4))), 0.0), 60.0);
  col += vec3(0.3, 0.4, 0.6) * spec * 0.08;
  // broken ribbons of amber reflected from the whale
  vec3 refl = vec3(0.0);
  vec2 C = uCamPos.xz;
  for (int i = 0; i < 12; i++) {
    vec3 G = uGlowPos[i];
    vec2 d = G.xz - C;
    float len = length(d);
    vec2 dir = d / max(len, 0.001);
    vec2 rel = P.xz - C;
    float along = dot(rel, dir);
    float perp = abs(rel.x * dir.y - rel.y * dir.x);
    // organic wobble so the ribbon snakes with the waves
    float wob = (vnoise(vec2(along * 0.25 - t * 0.25, float(i) * 3.7)) - 0.5) * 1.4;
    perp = abs(perp - wob);
    float width = 0.35 + max(along, 0.0) * 0.04;
    float streak = exp(-perp * perp / (width * width));
    float halo = exp(-perp * perp / (width * width * 9.0));
    float fade = smoothstep(-3.0, 8.0, along) * exp(-max(along - len, 0.0) * 0.08);
    float ribbon = vnoise(vec2(along * 0.35 - t * 0.4, perp * 0.9 + float(i) * 7.3)) * 0.6
                 + vnoise(vec2(along * 0.9 - t * 0.7, perp * 1.7 + float(i) * 3.1)) * 0.4;
    ribbon = smoothstep(0.3, 0.7, ribbon);
    refl += uGlowCol[i] * fade * (0.5 + 0.5 * n.y) * (streak * (0.25 + 0.75 * ribbon) + halo * 0.12);
  }
  col += refl * 1.0;
  float fd = length(uCamPos - P);
  float f = 1.0 - exp(-fd * uFogDensity);
  col = mix(col, uFogColor, f);
  outColor = vec4(col, 1.0);
}
`;

export const SOLID_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aCol;
layout(location=3) in vec3 aEmi;
layout(location=4) in float aRoof;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNrm;
out vec3 vCol;
out vec3 vEmi;
out float vRoof;
void main() {
  vWorld = aPos;
  vNrm = aNrm;
  vCol = aCol;
  vEmi = aEmi;
  vRoof = aRoof;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const SOLID_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNrm;
in vec3 vCol;
in vec3 vEmi;
in float vRoof;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNrm);
  float sky = 0.5 + 0.5 * n.y;
  float side = 0.5 + 0.5 * dot(n, normalize(vec3(0.25, 0.35, 1.0)));
  vec3 col = vCol * (0.30 + 0.55 * sky + 0.30 * side);
  if (vRoof > 0.5) col *= 0.82 + 0.18 * sin((vWorld.z * 2.6 + vWorld.y * 1.8) * 3.14159);
  col += vEmi;
  float d = length(uCamPos - vWorld);
  float f = 1.0 - exp(-d * uFogDensity);
  col = mix(col, uFogColor, f);
  outColor = vec4(col, 1.0);
}
`;

// ---------- tonemap post pass ----------
export const TONE_VS = `#version 300 es
out vec2 vNdc;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vNdc = p;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

export const TONE_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform sampler2D uScene;
uniform vec2 uRes;
uniform float uExposure;
out vec4 outColor;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 c = texture(uScene, uv).rgb;
  c = vec3(1.0) - exp(-c * uExposure);
  vec2 q = uv - 0.5;
  float vig = smoothstep(0.95, 0.25, length(q) * 1.35);
  c *= mix(0.80, 1.0, vig);
  c += (hash12(uv * uRes) - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}
`;
