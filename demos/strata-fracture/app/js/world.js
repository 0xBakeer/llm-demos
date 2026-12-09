/* ============================================================
   world.js — procedural alpine canyon: terrain, river, seismic field
   ============================================================ */
import { clamp, lerp, smoothstep, fbm2, noise2, vnorm, vsub, vadd, vmul } from './core.js';

export const WATER_Y = 0;
export const DECK_Y = 35;
export const CUT_Y = 33;          // road-cut corridor level through the plateau
export const GRAVITY = -26;

/* canyon edge positions vary along z for a natural silhouette */
const edgeL = z => -44 + 3.0 * Math.sin(z * 0.045 + 1.3) + 1.6 * Math.sin(z * 0.11 + 0.5);
const edgeR = z => 44 + 3.0 * Math.sin(z * 0.05 + 4.0) + 1.6 * Math.sin(z * 0.09 + 2.0);

function terrace(t, steps) {
  const s = t * steps;
  const i = Math.floor(s);
  const f = s - i;
  const ff = f * f * (3 - 2 * f);
  return (i + ff * 0.82 + 0.09) / steps;
}

/* height of the sculpted limestone terrain at (x, z) */
export function heightAt(x, z) {
  const H = 44 + 5 * (fbm2(x * 0.008 + 7.3, z * 0.008 + 3.1, 3) - 0.5) * 2;
  const e = x < 0 ? edgeL(z) : edgeR(z);
  const din = x < 0 ? (x - e) : (e - x);   // >0 inside canyon, <0 on plateau

  let h;
  if (din >= 26) {                          // river bed
    h = -7 - 1.6 * smoothstep(30, 42, din) + 1.1 * (fbm2(x * 0.12, z * 0.12, 3) - 0.5) * 2;
  } else if (din >= 18) {                   // banks
    h = lerp(1, -7, smoothstep(18, 26, din)) + 0.7 * (fbm2(x * 0.15, z * 0.15, 2) - 0.5);
  } else if (din >= 10) {                   // lower bench
    h = lerp(9, 1, smoothstep(10, 18, din)) + 0.9 * (fbm2(x * 0.1, z * 0.1 + 9, 2) - 0.5);
  } else if (din >= 0) {                    // main terraced cliff
    const t = terrace(din / 10, 5);
    h = lerp(H, 9, t);
    // vertical erosion striations on the cliff face
    const g = (noise2(z * 0.55, din * 0.06) - 0.5) * 2.4 * (1 - Math.abs(t * 2 - 1) * 0.4);
    h += g;
  } else {                                  // plateau
    h = H + 2.6 * (noise2(x * 0.045, z * 0.045) - 0.5) * 2;
    h += 1.4 * (fbm2(x * 0.02 + 4, z * 0.02, 3) - 0.5) * 2;
  }

  /* road-cut corridor carved through the plateau for the bridge approach */
  const cutMask = smoothstep(24, 10, Math.abs(z));
  const cutFade = 1 - smoothstep(-2, 9, din);
  const cut = cutMask * cutFade;
  if (cut > 0.001) {
    const roadY = CUT_Y + 0.35 * (noise2(x * 0.2, z * 0.2) - 0.5);
    h = lerp(h, roadY, cut);
  }
  return h;
}

export function normalAt(x, z) {
  const e = 0.65;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  return vnorm([-hx, 2 * e, -hz]);
}

/* seismic ground displacement — mirrored exactly in the terrain GLSL */
export function groundOffset(x, z, t, amp) {
  if (amp <= 0.0001) return [0, 0, 0];
  const env = smoothstep(0, 0.35, t) * (1 - smoothstep(4.6, 6.6, t));
  const w = 7.0;
  const s = x < 0 ? -1 : 1;
  return [
    s * amp * 0.85 * env * Math.sin(w * t + z * 0.05),
    amp * 0.38 * env * Math.sin(w * 1.31 * t + x * 0.07 + 1.7),
    s * amp * 0.5 * env * Math.sin(w * 0.71 * t + x * 0.035 + 0.6),
  ];
}

/* ---------- terrain mesh ---------- */
export function buildTerrainMesh() {
  const N = 168, EXT = 172;
  const nx = N + 1, nz = N + 1;
  const pos = new Float32Array(nx * nz * 3);
  const nrm = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const idx = new Uint32Array(N * N * 6);

  const cream = [0.80, 0.72, 0.58], tan = [0.66, 0.56, 0.44],
        gray = [0.52, 0.50, 0.47], ochre = [0.72, 0.55, 0.34],
        wet = [0.30, 0.33, 0.33], deep = [0.16, 0.22, 0.24];

  let p = 0;
  for (let j = 0; j < nz; j++) {
    const z = -EXT + (2 * EXT * j) / N;
    for (let i = 0; i < nx; i++) {
      const x = -EXT + (2 * EXT * i) / N;
      const y = heightAt(x, z);
      const n = normalAt(x, z);
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
      nrm[p] = n[0]; nrm[p + 1] = n[1]; nrm[p + 2] = n[2];

      /* stratified limestone banding */
      const band = 0.5 + 0.5 * Math.sin(y * 0.62 + fbm2(x * 0.03, z * 0.03, 3) * 4.2);
      const slope = 1 - n[1];
      let r = lerp(cream[0], tan[0], band), g = lerp(cream[1], tan[1], band), b = lerp(cream[2], tan[2], band);
      const oc = smoothstep(0.55, 0.85, fbm2(x * 0.05 + 11, z * 0.05, 3));
      r = lerp(r, ochre[0], oc * 0.55); g = lerp(g, ochre[1], oc * 0.55); b = lerp(b, ochre[2], oc * 0.55);
      const dk = clamp(slope * 1.15, 0, 0.75);
      r = lerp(r, gray[0], dk); g = lerp(g, gray[1], dk); b = lerp(b, gray[2], dk);
      if (y < 1.2) {
        const w = smoothstep(1.2, -3.5, y);
        r = lerp(r, wet[0], w); g = lerp(g, wet[1], w); b = lerp(b, wet[2], w);
        if (y < -2) {
          const d = smoothstep(-2, -6.5, y);
          r = lerp(r, deep[0], d); g = lerp(g, deep[1], d); b = lerp(b, deep[2], d);
        }
      }
      /* sun-bleached plateau tops */
      if (n[1] > 0.86 && y > 30) {
        const s = (n[1] - 0.86) * 3.2;
        r = lerp(r, 0.84, s * 0.4); g = lerp(g, 0.76, s * 0.4); b = lerp(b, 0.62, s * 0.4);
      }
      col[p] = r; col[p + 1] = g; col[p + 2] = b;
      p += 3;
    }
  }
  let k = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b;
    idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  return { pos, nrm, col, idx, count: idx.length };
}

/* ---------- river mesh (flat grid, waves in shader) ---------- */
export function buildWaterMesh() {
  const NX = 22, NZ = 120, X = 22, Z = 176;
  const pos = new Float32Array((NX + 1) * (NZ + 1) * 2);
  let p = 0;
  for (let j = 0; j <= NZ; j++) {
    const z = -Z + (2 * Z * j) / NZ;
    for (let i = 0; i <= NX; i++) {
      const x = -X + (2 * X * i) / NX;
      pos[p++] = x; pos[p++] = z;
    }
  }
  const idx = new Uint32Array(NX * NZ * 6);
  let k = 0;
  const nx = NX + 1;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b;
    idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  return { pos, idx, count: idx.length };
}

/* ---------- lighting / atmosphere constants ---------- */
export const SUN_DIR = vnorm([-0.62, 0.42, -0.48]);   // toward the sun (golden hour, low WSW)
export const LIGHT_COL = [1.25, 1.02, 0.78];
export const SKY_COL = [0.38, 0.47, 0.62];
export const GND_COL = [0.30, 0.24, 0.19];
export const FOG_COL = [0.78, 0.72, 0.66];
export const HAZE = [0.85, 0.74, 0.62];