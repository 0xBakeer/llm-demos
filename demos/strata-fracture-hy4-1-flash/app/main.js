// STRATA FRACTURE — application orchestration, camera, interaction, and UI.
import {
  clamp, lerp, smoothstep, terrainHeight, riverCenter, riverHalfWidth, WATER_Y,
  quakeDisplacement, quakeSideWeight, mulberry32,
  m4identity, m4perspective, m4ortho, m4lookAt, m4mul, m4transform, m4segment, m4box, m4panel
} from './math.js';
import { Renderer, InstanceBatch, ParticleBatch } from './gl.js';
import { createStructure, buildTerrain, buildWater, PALETTE } from './structures.js';
import { KIND } from './physics.js';
import { Effects, Pendulum, Meteor } from './effects.js';

const canvas = document.getElementById('gl');
const overlay = document.getElementById('overlay');
const octx = overlay.getContext('2d');
const renderer = new Renderer(canvas);
const fx = new Effects();

const boxBatch = new InstanceBatch(renderer.gl, renderer.meshes.box, 4200);
const cylBatch = new InstanceBatch(renderer.gl, renderer.meshes.cyl, 2600);
const sphereBatch = new InstanceBatch(renderer.gl, renderer.meshes.sphere, 64);
const particleBatch = new ParticleBatch(renderer.gl, 4200);
const batches = { box: boxBatch, cyl: cylBatch, sphere: sphereBatch };

renderer.uploadTerrain(buildTerrain());
renderer.uploadWater(buildWater());

const camera = {
  yaw: 0.72, pitch: 0.28, dist: 128, target: [0, 26, 0],
  cyaw: 0.72, cpitch: 0.28, cdist: 128, ctarget: [0, 26, 0],
  view: new Float32Array(16), proj: new Float32Array(16),
  viewProj: new Float32Array(16), eye: [0, 0, 0],
  right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, -1],
  tanFov: Math.tan(48 * Math.PI / 360),
  update(dt, w, h) {
    const k = 1 - Math.exp(-dt * 8.0);
    this.cyaw = lerp(this.cyaw, this.yaw, k);
    this.cpitch = lerp(this.cpitch, this.pitch, k);
    this.cdist = lerp(this.cdist, this.dist, k);
    for (let i = 0; i < 3; i++) this.ctarget[i] = lerp(this.ctarget[i], this.target[i], k);
    const cp = Math.cos(this.cpitch), sp = Math.sin(this.cpitch);
    this.eye = [
      this.ctarget[0] + Math.sin(this.cyaw) * cp * this.cdist,
      this.ctarget[1] + sp * this.cdist,
      this.ctarget[2] + Math.cos(this.cyaw) * cp * this.cdist
    ];
    m4lookAt(this.view, this.eye[0], this.eye[1], this.eye[2],
      this.ctarget[0], this.ctarget[1], this.ctarget[2], 0, 1, 0);
    m4perspective(this.proj, 48 * Math.PI / 180, w / h, 0.6, 660);
    m4mul(this.viewProj, this.proj, this.view);
    let fx = this.ctarget[0] - this.eye[0], fy = this.ctarget[1] - this.eye[1], fz = this.ctarget[2] - this.eye[2];
    let fl = Math.hypot(fx, fy, fz) || 1;
    this.fwd = [fx / fl, fy / fl, fz / fl];
    const rx = -this.fwd[2], rz = this.fwd[0];
    const rl = Math.hypot(rx, rz) || 1;
    this.right = [rx / rl, 0, rz / rl];
    const R = this.right, F = this.fwd;
    this.up = [
      R[1] * F[2] - R[2] * F[1],
      R[2] * F[0] - R[0] * F[2],
      R[0] * F[1] - R[1] * F[0]
    ];
  }
};

const state = {
  structure: 'bridge',
  tool: 'orbit',
  quakeIntensity: 0.65,
  strengthScale: 1.0,
  quakeEvent: null,
  quake: { sep: 0, amp: 0, shakePhase: 0 },
  windActive: false,
  windAmp: 0,
  bullet: false,
  timeScale: 1,
  xrayOn: false,
  xray: 0,
  simTime: 0,
  realTime: 0,
  assembly: 1,
  pendulum: null,
  meteor: null,
  flash: 0,
  cutLine: null,
  pointer: null
};

let phys = createStructure('bridge');

function selectStructure(type) {
  state.structure = type;
  const m = createStructure(type);
  phys = m;
  state.assembly = 0;
  state.quake.sep = 0;
  state.quake.amp = 0;
  state.quakeEvent = null;
  state.pendulum = null;
  state.meteor = null;
  fx.parts.length = 0;
  fx.splashes.length = 0;
  camera.yaw = m.meta.camYaw;
  camera.pitch = m.meta.camPitch;
  camera.dist = m.meta.camDist;
  camera.target = [...m.meta.camTarget];
  document.querySelectorAll('#structures button').forEach(b => b.classList.toggle('active', b.dataset.structure === type));
  document.getElementById('btn-quake').classList.remove('active');
  document.getElementById('btn-wind').classList.remove('active');
  state.windActive = false;
}

// --- Geometry emission from live physics state ---
const TM = new Float32Array(16);
function applyAssembly(m, stagger = 0) {
  if (state.assembly >= 0.999) return m;
  const a = smoothstep(0, 1, state.assembly);
  const local = clamp((state.assembly - stagger * 0.28) / (1 - stagger * 0.28), 0, 1);
  const e = 1 - Math.pow(1 - local, 3);
  const s = 0.18 + 0.82 * e;
  for (let i = 0; i < 12; i++) m[i] *= s;
  m[13] -= (1 - e) * (14 + stagger * 12);
  return m;
}

function shaderKind(kind, emissive) {
  if (kind === KIND.CABLE || kind === KIND.TIEBACK) return 1;
  if (kind === KIND.GLASS) return 2;
  if (emissive > 0.35) return 3;
  if (kind === KIND.BRONZE) return 4;
  return 0;
}

function emitBeam(b, idx) {
  if (!b.render || b.broken) return;
  const a = phys.nodes[b.a], c = phys.nodes[b.b];
  const isCyl = b.shape === 'cyl';
  const rx = isCyl ? b.radius * 2 : b.rx;
  const rz = isCyl ? b.radius * 2 : b.rz;
  m4segment(TM, a.x, a.y, a.z, c.x, c.y, c.z, rx, rz);
  applyAssembly(TM, (idx % 37) / 37);
  const k = isCyl ? cylBatch : boxBatch;
  const col = b.color;
  k.add(TM, col[0], col[1], col[2], 1,
    b.stress, shaderKind(b.kind, b.emissive), b.emissive, (idx % 19) / 19);
}

function emitStructure() {
  boxBatch.begin(); cylBatch.begin(); sphereBatch.begin();
  for (let i = 0; i < phys.beams.length; i++) emitBeam(phys.beams[i], i);

  const meta = phys.meta;

  // Bridge asphalt deck, lane markings, guardrails and articulated vehicles
  if (meta.type === 'bridge') {
    const st = meta.stations;
    for (let j = 0; j < st.length - 1; j++) {
      const A = st[j], B = st[j + 1];
      const a = phys.nodes[A.mid], b = phys.nodes[B.mid];
      const broken = phys.deckSupport && !phys.deckSupport[j];
      if (broken) continue;
      const al = phys.nodes[A.tl], ar = phys.nodes[A.tr], bl = phys.nodes[B.tl], br = phys.nodes[B.tr];
      const w = (Math.hypot(ar.x - al.x, ar.y - al.y, ar.z - al.z) +
                 Math.hypot(br.x - bl.x, br.y - bl.y, br.z - bl.z)) * 0.5;
      m4segment(TM, a.x, a.y + 0.16, a.z, b.x, b.y + 0.16, b.z, w + 0.7, 0.34);
      applyAssembly(TM, (j % 20) / 20);
      boxBatch.add(TM, PALETTE.asphalt[0], PALETTE.asphalt[1], PALETTE.asphalt[2], 1,
        Math.max(phys.beams.find(bb => bb.a === a && bb.b === b)?.stress || 0, 0), 0, 0, j / 24);
      // center dashed line
      if (j % 2 === 0) {
        m4segment(TM, a.x, a.y + 0.36, a.z, b.x, b.y + 0.36, b.z, 0.16, 0.04);
        boxBatch.add(TM, 0.90, 0.78, 0.48, 1, 0, 3, 0.42, 0);
      }
      // parapets
      for (const [k1, k2] of [['tl','tl'], ['tr','tr']]) {
        const p = phys.nodes[A[k1]], q = phys.nodes[B[k2]];
        m4segment(TM, p.x, p.y + 0.72, p.z, q.x, q.y + 0.72, q.z, 0.16, 0.16);
        boxBatch.add(TM, 0.72, 0.68, 0.62, 1, 0, 0, 0, j / 12);
      }
    }
    for (const d of meta.decorative) {
      m4box(TM, d.x, d.y - (1 - smoothstep(0, 1, state.assembly)) * 6, d.z, d.sx, d.sy, d.sz);
      boxBatch.add(TM, d.color[0], d.color[1], d.color[2], 1, 0, 0, 0, 0.2);
    }
    for (const v of phys.vehicles) {
      if (!v.active) continue;
      const falling = v.state !== 'drive';
      const yaw = falling ? v.ry : v.yaw;
      const pitch = falling ? v.rx : v.pitch;
      const roll = falling ? v.rz : 0;
      const c = v.color;
      m4box(TM, v.x, v.y, v.z, 1.9, 0.66, 0.98, yaw, pitch, roll);
      boxBatch.add(TM, c[0], c[1], c[2], 1, 0, 0, 0, v.s * 0.1);
      m4box(TM, v.x, v.y + 0.52, v.z, 1.05, 0.52, 0.86, yaw, pitch, roll);
      boxBatch.add(TM, c[0] * 0.5, c[1] * 0.62, c[2] * 0.72, 1, 0, 2, 0.05, 0);
      // headlights & taillights
      const hx = Math.cos(yaw) * 0.96, hz = -Math.sin(yaw) * 0.96;
      m4box(TM, v.x + hx, v.y + 0.02, v.z + hz, 0.12, 0.18, 0.72, yaw, pitch, roll);
      boxBatch.add(TM, 1.0, 0.92, 0.68, 1, 0, 3, 0.85, 0);
      m4box(TM, v.x - hx, v.y + 0.02, v.z - hz, 0.12, 0.18, 0.72, yaw, pitch, roll);
      boxBatch.add(TM, 1.0, 0.18, 0.10, 1, 0, 3, 0.75, 0);
    }
  }

  // Aqueduct solid masonry pier shafts and flowing water trough
  if (meta.type === 'aqueduct') {
    for (const pier of meta.piers) {
      for (let k = 0; k < pier.vertBeams.length; k++) {
        const b = phys.beams[pier.vertBeams[k]];
        if (!b || b.broken) continue;
        const A = pier.cols[k], B = pier.cols[k + 1];
        const t = k / Math.max(1, pier.vertBeams.length - 1);
        const w = lerp(2.45, 1.85, t);
        const d = lerp(4.85, 4.15, t);
        m4box(TM, pier.x, (A.y + B.y) * 0.5, 0, w, (B.y - A.y) + 0.12, d);
        applyAssembly(TM, (pier.x + 44) / 88 * 0.35);
        const shade = 0.92 + 0.1 * Math.sin(k * 2.3 + pier.x);
        boxBatch.add(TM, PALETTE.travertine[0] * shade, PALETTE.travertine[1] * shade,
          PALETTE.travertine[2] * shade, 1, b.stress * 0.5, 0, 0, k * 0.13);
      }
    }
    const tn = meta.troughNodes;
    for (let p = 0; p < tn.length - 1; p++) {
      const A = tn[p], B = tn[p + 1];
      let intact = false, stress = 0;
      for (const b of phys.beams) {
        if (b.tag === 'trough' && !b.broken &&
            ((b.a === A.c && b.b === B.c) || (b.a === B.c && b.b === A.c))) { intact = true; stress = b.stress; break; }
      }
      if (!intact) continue;
      const a = phys.nodes[A.c], b = phys.nodes[B.c];
      m4segment(TM, a.x, a.y + 0.42, a.z, b.x, b.y + 0.42, b.z, 4.05, 0.16);
      boxBatch.add(TM, 0.22, 0.68, 0.80, 1, Math.max(0, stress * 0.25), 5, 0.32, p / 8);
    }
  }

  // Cantilever tower terraced slabs, glass curtain walls, illuminated interiors
  if (meta.type === 'tower') {
    const { grid, F, ZS } = meta;
    for (let f = 0; f <= F; f++) {
      const r = grid[f];
      const front = [phys.nodes[r[0][0]], phys.nodes[r[0][1]], phys.nodes[r[0][2]]];
      const rear = [phys.nodes[r[2][0]], phys.nodes[r[2][1]], phys.nodes[r[2][2]]];
      const fx0 = (front[0].x + front[2].x) * 0.5, fy0 = front[1].y, fz0 = 0;
      const rx0 = (rear[0].x + rear[2].x) * 0.5, ry0 = rear[1].y;
      // Concrete-and-steel cantilevered floor terrace
      m4segment(TM, fx0 - 1.4, fy0 - 0.3, fz0, rx0 + 1.2, ry0 - 0.3, fz0, 12.6, 0.75);
      applyAssembly(TM, f / F * 0.6);
      boxBatch.add(TM, 0.56, 0.55, 0.52, 1, 0, 0, 0, f / F);
      // Warm illuminated interior strip and glowing facade window band
      if (f < F && f % 2 === 0) {
        m4segment(TM, fx0 + 1.2, fy0 + 1.8, fz0, rx0 - 2.0, ry0 + 1.8, fz0, 8.6, 0.22);
        boxBatch.add(TM, 1.0, 0.72, 0.40, 1, 0, 3, 1.05, f / F);
      }
      if (f < F && f % 2 === 1) {
        m4box(TM, fx0 - 0.22, fy0 + 2.7, 0, 0.24, 0.62, 9.6);
        boxBatch.add(TM, 1.0, 0.74, 0.40, 1, 0, 3, 1.25, f / F);
      }
      // Glass curtain wall panels on front & sides
      if (f < F) {
        const up = grid[f + 1];
        for (let zi = 0; zi < 2; zi++) {
          const a = phys.nodes[r[0][zi]], b = phys.nodes[r[0][zi + 1]];
          const c = phys.nodes[up[0][zi]];
          m4panel(TM, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, 0.18);
          const litWin = (f + zi) % 3 === 0;
          boxBatch.add(TM, litWin ? 0.86 : PALETTE.glass[0], litWin ? 0.60 : PALETTE.glass[1],
            litWin ? 0.34 : PALETTE.glass[2], 1, 0, 2, litWin ? 0.90 : 0.12, (f * 3 + zi) / 19);
        }
        for (const side of [0, 2]) {
          const a = phys.nodes[r[0][side]], b = phys.nodes[r[2][side]];
          const c = phys.nodes[up[0][side]];
          m4panel(TM, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, 0.16);
          boxBatch.add(TM, PALETTE.glass[0] * 0.85, PALETTE.glass[1] * 0.9, PALETTE.glass[2], 1,
            0, 2, (f + side) % 4 === 0 ? 0.45 : 0.06, (f * 5 + side) / 23);
        }
      }
    }
  }

  // Whipping snapped cables
  for (const w of phys.whips) {
    for (let i = 0; i < w.pts.length - 1; i++) {
      const a = w.pts[i], b = w.pts[i + 1];
      m4segment(TM, a.x, a.y, a.z, b.x, b.y, b.z, w.radius * 2, w.radius * 2);
      cylBatch.add(TM, w.color[0], w.color[1], w.color[2], 1, 0.85, 1, 0.22, i / 4);
    }
  }

  // Tumbling debris fragments
  for (const f of phys.fragments) {
    const sz = f.size;
    m4box(TM, f.x, f.y, f.z, sz * 1.6, sz * 0.42, sz * 0.9, f.ry, f.rx, f.rz);
    const s = f.kind === KIND.STONE ? 0.55 : 0.35;
    boxBatch.add(TM, f.color[0], f.color[1], f.color[2], 1, s, shaderKind(f.kind, 0), 0, f.rx);
  }

  // Wrecking pendulum
  if (state.pendulum && state.pendulum.active) {
    const p = state.pendulum;
    const [px, py, pz] = p.pivot;
    // Gantry crane mast & boom
    m4box(TM, px - 8, py + 10, pz, 1.4, 24, 1.4);
    boxBatch.add(TM, 0.32, 0.34, 0.36, 1, 0, 0, 0, 0);
    m4box(TM, px - 2, py + 21, pz, 18, 1.3, 1.3);
    boxBatch.add(TM, 0.34, 0.36, 0.38, 1, 0, 0, 0, 0);
    m4box(TM, px, py + 3, pz, 2.4, 2.0, 2.4);
    boxBatch.add(TM, 0.50, 0.42, 0.28, 1, 0, 4, 0, 0);
    m4segment(TM, px, py, pz, p.x, p.y, p.z, 0.42, 0.42);
    cylBatch.add(TM, 0.30, 0.30, 0.32, 1, 0, 1, 0, 0);
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      m4box(TM, lerp(px, p.x, t), lerp(py, p.y, t), pz, 0.55, 1.0, 0.55, 0, 0, i * 0.5);
      boxBatch.add(TM, 0.52, 0.48, 0.42, 1, 0, 4, 0, 0);
    }
    m4identity(TM);
    TM[0] = TM[5] = TM[10] = p.r * 2;
    TM[12] = p.x; TM[13] = p.y; TM[14] = p.z; TM[15] = 1;
    sphereBatch.add(TM, PALETTE.bronze[0], PALETTE.bronze[1], PALETTE.bronze[2], 1, 0, 4, 0.06, 0);
  }

  // Blazing meteoroid
  if (state.meteor && state.meteor.active) {
    const m = state.meteor;
    m4identity(TM);
    TM[0] = TM[5] = TM[10] = m.r * 2;
    TM[12] = m.x; TM[13] = m.y; TM[14] = m.z; TM[15] = 1;
    sphereBatch.add(TM, 2.0, 0.92, 0.34, 1, 1.0, 3, 1.6, 0);
  }

  boxBatch.upload(); cylBatch.upload(); sphereBatch.upload();
  fx.emitTo(particleBatch);
  particleBatch.upload();
}

// --- Camera / picking helpers ---
function project(x, y, z) {
  const p = m4transform(camera.viewProj, x, y, z);
  if (p[3] <= 0.05) return null;
  return [(p[0] * 0.5 + 0.5) * window.innerWidth, (0.5 - p[1] * 0.5) * window.innerHeight, p[3]];
}

function rayFromScreen(sx, sy) {
  const hw = window.innerWidth, hh = window.innerHeight;
  const nx = (sx / hw) * 2 - 1, ny = 1 - (sy / hh) * 2;
  const aspect = hw / hh, tf = camera.tanFov;
  let dx = camera.fwd[0] + nx * aspect * tf * camera.right[0] + ny * tf * camera.up[0];
  let dy = camera.fwd[1] + nx * aspect * tf * camera.right[1] + ny * tf * camera.up[1];
  let dz = camera.fwd[2] + nx * aspect * tf * camera.right[2] + ny * tf * camera.up[2];
  const l = Math.hypot(dx, dy, dz) || 1;
  return { ox: camera.eye[0], oy: camera.eye[1], oz: camera.eye[2], dx: dx / l, dy: dy / l, dz: dz / l };
}

function distToSegment2D(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const l2 = vx * vx + vy * vy;
  const t = l2 > 1e-6 ? clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1) : 0;
  const cx = ax + vx * t, cy = ay + vy * t;
  return { d: Math.hypot(px - cx, py - cy), t };
}

function segmentSegmentDist(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = distToSegment2D(ax, ay, cx, cy, dx, dy);
  const d2 = distToSegment2D(bx, by, cx, cy, dx, dy);
  const d3 = distToSegment2D(cx, cy, ax, ay, bx, by);
  const d4 = distToSegment2D(dx, dy, ax, ay, bx, by);
  return Math.min(d1.d, d2.d, d3.d, d4.d);
}

function pickStructurePoint(sx, sy) {
  // First look for nearest structural beam in screen space
  let best = null, bestScore = 1e9;
  for (const b of phys.beams) {
    if (b.broken) continue;
    const a = phys.nodes[b.a], c = phys.nodes[b.b];
    const pa = project(a.x, a.y, a.z), pc = project(c.x, c.y, c.z);
    if (!pa || !pc) continue;
    const r = distToSegment2D(sx, sy, pa[0], pa[1], pc[0], pc[1]);
    if (r.d < 28 && r.d + pa[2] * 0.012 < bestScore) {
      bestScore = r.d + pa[2] * 0.012;
      best = [lerp(a.x, c.x, r.t), lerp(a.y, c.y, r.t), lerp(a.z, c.z, r.t)];
    }
  }
  if (best) return best;
  // Fallback: ray march against canyon terrain / river
  const ray = rayFromScreen(sx, sy);
  let t = 0, prev = ray.oy - terrainHeight(ray.ox, ray.oz);
  for (let i = 0; i < 180; i++) {
    t += 2.4;
    const x = ray.ox + ray.dx * t, y = ray.oy + ray.dy * t, z = ray.oz + ray.dz * t;
    const v = y - terrainHeight(x, z);
    if (v <= 0 && prev > 0) {
      let lo = t - 2.4, hi = t;
      for (let k = 0; k < 7; k++) {
        const mid = (lo + hi) * 0.5;
        const my = ray.oy + ray.dy * mid;
        if (my - terrainHeight(ray.ox + ray.dx * mid, ray.oz + ray.dz * mid) > 0) lo = mid; else hi = mid;
      }
      return [ray.ox + ray.dx * hi, ray.oy + ray.dy * hi, ray.oz + ray.dz * hi];
    }
    prev = v;
    if (t > 400) break;
  }
  return [ray.ox + ray.dx * 120, Math.max(WATER_Y, ray.oy + ray.dy * 120), ray.oz + ray.dz * 120];
}

function laserCut(x0, y0, x1, y1) {
  const env = makeEnv();
  let cuts = 0;
  const isClick = Math.hypot(x1 - x0, y1 - y0) < 6;
  for (let i = 0; i < phys.beams.length; i++) {
    const b = phys.beams[i];
    if (b.broken || !b.render) continue;
    const a = phys.nodes[b.a], c = phys.nodes[b.b];
    const pa = project(a.x, a.y, a.z), pc = project(c.x, c.y, c.z);
    if (!pa || !pc) continue;
    let hit = false;
    if (isClick) {
      hit = distToSegment2D(x1, y1, pa[0], pa[1], pc[0], pc[1]).d < 14;
    } else {
      hit = segmentSegmentDist(x0, y0, x1, y1, pa[0], pa[1], pc[0], pc[1]) < 11;
    }
    if (hit) {
      phys.breakBeam(i, env, 1.5);
      fx.spark(lerp(a.x, c.x, 0.5), lerp(a.y, c.y, 0.5), lerp(a.z, c.z, 0.5), 9, [1.0, 0.32, 0.16], 11);
      cuts++;
    }
  }
  return cuts;
}

// --- Overlay graphics (plasma line, reticle, impact bloom) ---
function drawOverlay() {
  const dpr = window.devicePixelRatio || 1;
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  const cut = state.cutLine;
  if (cut) {
    octx.save();
    octx.globalCompositeOperation = 'lighter';
    octx.lineCap = 'round';
    const grad = octx.createLinearGradient(cut.x0, cut.y0, cut.x1, cut.y1);
    grad.addColorStop(0, 'rgba(255,60,40,0.35)');
    grad.addColorStop(0.5, 'rgba(255,90,50,0.95)');
    grad.addColorStop(1, 'rgba(255,60,40,0.35)');
    octx.strokeStyle = grad;
    octx.shadowColor = '#ff3b22';
    octx.shadowBlur = 26;
    octx.lineWidth = 8;
    octx.beginPath(); octx.moveTo(cut.x0, cut.y0); octx.lineTo(cut.x1, cut.y1); octx.stroke();
    octx.shadowBlur = 6;
    octx.strokeStyle = 'rgba(255,238,205,0.96)';
    octx.lineWidth = 2;
    octx.beginPath(); octx.moveTo(cut.x0, cut.y0); octx.lineTo(cut.x1, cut.y1); octx.stroke();
    for (const [cx, cy] of [[cut.x0, cut.y0], [cut.x1, cut.y1]]) {
      octx.beginPath(); octx.arc(cx, cy, 5, 0, 6.283);
      octx.fillStyle = '#ffe8c0'; octx.fill();
    }
    octx.restore();
  }
  if (state.tool !== 'orbit' && state.pointer) {
    const { x, y } = state.pointer;
    octx.save();
    octx.strokeStyle = state.tool === 'laser' ? 'rgba(255,96,66,0.82)' : 'rgba(247,192,124,0.72)';
    octx.lineWidth = 1.1;
    octx.beginPath(); octx.arc(x, y, 13, 0, 6.283); octx.stroke();
    octx.beginPath();
    octx.moveTo(x - 20, y); octx.lineTo(x - 8, y);
    octx.moveTo(x + 8, y); octx.lineTo(x + 20, y);
    octx.moveTo(x, y - 20); octx.lineTo(x, y - 8);
    octx.moveTo(x, y + 8); octx.lineTo(x, y + 20);
    octx.stroke();
    octx.restore();
  }
  if (state.flash > 0) {
    octx.save();
    octx.globalCompositeOperation = 'lighter';
    octx.fillStyle = `rgba(255, 194, 120, ${state.flash * 0.34})`;
    octx.fillRect(0, 0, window.innerWidth, window.innerHeight);
    octx.restore();
  }
}

// --- Input ---
let drag = null;
canvas.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  const x = e.clientX, y = e.clientY;
  state.pointer = { x, y };
  if (e.button === 2 || state.tool === 'orbit' || e.altKey) {
    drag = { mode: 'orbit', x, y, id: e.pointerId };
  } else if (state.tool === 'laser') {
    state.cutLine = { x0: x, y0: y, x1: x, y1: y };
    drag = { mode: 'laser', x, y, id: e.pointerId };
    laserCut(x, y, x, y);
  } else if (state.tool === 'pendulum') {
    const p = pickStructurePoint(x, y);
    state.pendulum = new Pendulum(p);
    fx.dust(p[0], p[1], p[2], 0.8, [0.85, 0.72, 0.56], 6);
  } else if (state.tool === 'meteor') {
    const p = pickStructurePoint(x, y);
    state.meteor = new Meteor(p);
  }
});

canvas.addEventListener('pointermove', e => {
  const x = e.clientX, y = e.clientY;
  state.pointer = { x, y };
  if (!drag) return;
  if (drag.mode === 'orbit') {
    camera.yaw -= (x - drag.x) * 0.0055;
    camera.pitch = clamp(camera.pitch + (y - drag.y) * 0.0045, 0.04, 1.32);
    drag.x = x; drag.y = y;
  } else if (drag.mode === 'laser') {
    state.cutLine.x1 = x; state.cutLine.y1 = y;
    laserCut(state.cutLine.x0, state.cutLine.y0, x, y);
    state.cutLine.x0 = x; state.cutLine.y0 = y;
  }
});

function endDrag(e) {
  if (drag && drag.mode === 'laser') state.cutLine = null;
  drag = null;
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  camera.dist = clamp(camera.dist * Math.exp(e.deltaY * 0.0011), 38, 260);
}, { passive: false });

// --- UI ---
const HINTS = {
  orbit: 'Drag to orbit · Scroll to zoom',
  laser: 'Click or drag a plasma cut across any member',
  pendulum: 'Click to drop the demolition sphere',
  meteor: 'Click to call down a hypersonic impactor'
};
function setTool(t) {
  state.tool = t;
  document.querySelectorAll('#tools button').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
  document.getElementById('hint').textContent = HINTS[t];
}
document.querySelectorAll('#structures button').forEach(b => b.addEventListener('click', () => selectStructure(b.dataset.structure)));
document.querySelectorAll('#tools button').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

const btnQuake = document.getElementById('btn-quake');
btnQuake.addEventListener('click', () => {
  state.quakeEvent = { t: 0, duration: 13 };
  btnQuake.classList.add('active');
});
const btnWind = document.getElementById('btn-wind');
btnWind.addEventListener('click', () => {
  state.windActive = !state.windActive;
  btnWind.classList.toggle('active', state.windActive);
});
const btnBullet = document.getElementById('btn-bullet');
btnBullet.addEventListener('click', () => {
  state.bullet = !state.bullet;
  btnBullet.classList.toggle('active', state.bullet);
});
document.getElementById('btn-rebuild').addEventListener('click', () => selectStructure(state.structure));
const btnXray = document.getElementById('btn-xray');
btnXray.addEventListener('click', () => {
  state.xrayOn = !state.xrayOn;
  btnXray.classList.toggle('active', state.xrayOn);
});
document.getElementById('btn-hide').addEventListener('click', () => document.getElementById('chrome').classList.add('hidden'));
document.getElementById('btn-show').addEventListener('click', () => document.getElementById('chrome').classList.remove('hidden'));
document.getElementById('btn-collapse').addEventListener('click', () => document.getElementById('dock').classList.toggle('collapsed'));

const sliderQuake = document.getElementById('slider-quake');
sliderQuake.addEventListener('input', () => {
  state.quakeIntensity = parseFloat(sliderQuake.value);
  document.getElementById('val-quake').textContent = state.quakeIntensity.toFixed(2);
});
const sliderStrength = document.getElementById('slider-strength');
sliderStrength.addEventListener('input', () => {
  state.strengthScale = parseFloat(sliderStrength.value);
  document.getElementById('val-strength').textContent = state.strengthScale.toFixed(2);
});

// --- Resize ---
let dpr = Math.min(window.devicePixelRatio || 1, 2);
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(window.innerWidth * dpr));
  const h = Math.max(1, Math.round(window.innerHeight * dpr));
  canvas.width = w; canvas.height = h;
  overlay.width = Math.round(window.innerWidth * dpr);
  overlay.height = Math.round(window.innerHeight * dpr);
  renderer.resize(w, h);
}
window.addEventListener('resize', resize);
resize();

// --- Simulation environment & main loop ---
const SUN = (() => {
  const x = -0.58, y = 0.68, z = 0.45;
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
})();
const lightView = new Float32Array(16);
const lightProj = new Float32Array(16);
const lightVP = new Float32Array(16);

function makeEnv() {
  return {
    time: state.simTime,
    quake: state.quake,
    wind: 0.055 + state.windAmp * 1.15,
    strengthScale: state.strengthScale
  };
}

function updateQuake(dt) {
  const q = state.quakeEvent;
  if (q) {
    q.t += dt;
    const p = q.t / q.duration;
    const envelope = p < 0.06 ? p / 0.06 : Math.pow(1 - (p - 0.06) / 0.94, 1.6);
    state.quake.amp = state.quakeIntensity * 1.5 * Math.max(0, envelope);
    state.quake.sep = state.quakeIntensity * 2.2 * smoothstep(0, 3.2, q.t);
    state.quake.shakePhase = q.t;
    if (Math.random() < 0.16 * state.quakeIntensity) {
      const z = (Math.random() - 0.5) * 150;
      const x = riverCenter(z) + (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 14);
      fx.dust(x, terrainHeight(x, z), z, 0.9, [0.80, 0.69, 0.55], 2);
    }
    if (q.t >= q.duration) {
      state.quakeEvent = null;
      state.quake.amp = 0;
      btnQuake.classList.remove('active');
    }
  } else {
    state.quake.amp = lerp(state.quake.amp, 0, 1 - Math.exp(-dt * 4));
  }
}

let last = performance.now();
function frame(now) {
  const realDt = clamp((now - last) / 1000, 0.001, 0.05);
  last = now;
  state.realTime += realDt;
  const ts = lerp(state.timeScale, state.bullet ? 0.18 : 1.0, 1 - Math.exp(-realDt * 5.5));
  state.timeScale = ts;
  const dt = realDt * ts;
  state.simTime += dt;
  state.xray = lerp(state.xray, state.xrayOn ? 1 : 0, 1 - Math.exp(-realDt * 5));
  state.windAmp = lerp(state.windAmp, state.windActive ? 1 : 0, 1 - Math.exp(-realDt * 1.8));
  state.flash = Math.max(0, state.flash - realDt * 2.1);

  if (state.assembly < 1) {
    state.assembly = clamp(state.assembly + realDt / 1.7, 0, 1);
    if (state.assembly > 0.55) phys.step(dt * 0.4, makeEnv());
  } else {
    updateQuake(dt);
    const env = makeEnv();
    phys.step(dt, env);
    if (state.pendulum && state.pendulum.active) state.pendulum.update(dt, phys, fx);
    if (state.meteor && state.meteor.active) {
      const hit = state.meteor.update(dt, phys, fx, env);
      if (hit && hit.impact) state.flash = 0.85;
    }
    fx.update(dt, phys);
  }

  camera.update(realDt, renderer.width, renderer.height);
  if (phys.meta.deckSpine) {
    for (let j = 0; j < phys.meta.deckSpine.length; j++) {
      phys.deckSupport[j] = !phys.beams[phys.meta.deckSpine[j]].broken;
    }
  }
  emitStructure();
  drawOverlay();

  // Directional shadow camera
  const cx = state.structure === 'tower' ? 28 : 0;
  const cy = state.structure === 'tower' ? 38 : 20;
  m4lookAt(lightView, cx + SUN[0] * 180, cy + SUN[1] * 180, SUN[2] * 180, cx, cy, 0, 0, 1, 0);
  m4ortho(lightProj, -118, 118, -118, 118, 10, 380);
  m4mul(lightVP, lightProj, lightView);

  renderer.render({
    view: camera.view,
    proj: camera.proj,
    viewProj: camera.viewProj,
    lightVP,
    eye: camera.eye,
    camRight: camera.right,
    camUp: camera.up,
    camFwd: camera.fwd,
    tanFov: camera.tanFov,
    sunDir: SUN,
    time: state.simTime,
    quake: state.quake,
    xray: state.xray,
    exposure: 1.06,
    splashes: fx.splashes,
    batches,
    particles: particleBatch
  });
  requestAnimationFrame(frame);
}

// Expose read-only internals for automated verification (never displayed)
window.__STRATA = {
  get structure() { return state.structure; },
  get beams() { return phys.beams.length; },
  get nodes() { return phys.nodes.length; },
  get broken() { return phys.breakCount; },
  get stressRange() {
    let mn = 9, mx = -9;
    for (const b of phys.beams) if (!b.broken) { mn = Math.min(mn, b.stress); mx = Math.max(mx, b.stress); }
    return [mn, mx];
  },
  select: selectStructure,
  setCam: (yaw, pitch, dist, target) => { camera.yaw = camera.cyaw = yaw; camera.pitch = camera.cpitch = pitch; camera.dist = camera.cdist = dist; camera.target = target; camera.ctarget = [...target]; },
  setTool,
  project,
  triggerQuake: () => btnQuake.click(),
  triggerWind: () => btnWind.click(),
  triggerXray: () => btnXray.click(),
  triggerBullet: () => btnBullet.click(),
  rebuild: () => document.getElementById('btn-rebuild').click(),
  cutCenter: () => laserCut(window.innerWidth * 0.35, window.innerHeight * 0.5, window.innerWidth * 0.65, window.innerHeight * 0.5)
};

requestAnimationFrame(frame);
