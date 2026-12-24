// 3D relativistic N-body tidal-disruption sandbox and depth-matched WebGL2 overlay.

import { createProgram } from './gl.js';
import { LINE_VS, LINE_FS, POINT_VS, POINT_FS } from './shaders.js';

const GM = 0.5;
const RS = 1.0;
const SIM_BOOST = 8.0;
const MAX_PARTICLES = 5200;
const MAX_WAVES = 8;

const STAR_TYPES = {
  giant:   { radius: 0.72, mass: 1.55, color: [1.00, 0.44, 0.20], roche: 5.00, name: 'Red Giant' },
  blue:    { radius: 0.56, mass: 1.35, color: [0.52, 0.78, 1.00], roche: 4.40, name: 'Blue Supergiant' },
  neutron: { radius: 0.22, mass: 0.95, color: [0.82, 0.93, 1.00], roche: 3.45, name: 'Neutron Star' },
};

function rand(a, b) { return a + Math.random() * (b - a); }

export class Sandbox {
  constructor(gl) {
    this.gl = gl;
    this.time = 0;
    this.stars = [];
    this.particles = [];
    this.waves = [];
    this.flare = 0;
    this.jetSurge = 0;
    this.gridEnabled = false;
    this.pointData = new Float32Array((MAX_PARTICLES + 64) * 9);
    this.previewData = new Float32Array(220 * 12 * 7);
    this.previewCount = 0;
    this.previewStart = null;
    this._binaryPulse = 0;

    this._initGL();
    this._initGrid();
  }

  _initGL() {
    const gl = this.gl;
    this.pointProg = createProgram(gl, POINT_VS, POINT_FS, 'overlay-points');
    this.lineProg = createProgram(gl, LINE_VS, LINE_FS, 'overlay-lines');

    // Points VAO
    this.pointVAO = gl.createVertexArray();
    this.pointVBO = gl.createBuffer();
    gl.bindVertexArray(this.pointVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointVBO);
    gl.bufferData(gl.ARRAY_BUFFER, this.pointData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 36, 28);

    // Grid VAO
    this.gridVAO = gl.createVertexArray();
    this.gridVBO = gl.createBuffer();
    gl.bindVertexArray(this.gridVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridVBO);

    // Preview VAO
    this.previewVAO = gl.createVertexArray();
    this.previewVBO = gl.createBuffer();
    gl.bindVertexArray(this.previewVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.previewVBO);
    gl.bufferData(gl.ARRAY_BUFFER, this.previewData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);

    gl.bindVertexArray(null);
  }

  _initGrid() {
    const gl = this.gl;
    const verts = [];
    const extent = 18;
    const step = 1.5;
    const segs = 92;
    const nLines = Math.floor((extent * 2) / step) + 1;
    const halfW = 0.055;
    const offsets = [-halfW, 0, halfW];
    const edge = [0.0, 1.0, 0.0];

    const colorAt = (x, z, e) => {
      const r = Math.hypot(x, z);
      const near = Math.exp(-r * 0.085);
      const rr = 0.20 + 0.38 * near;
      const gg = 0.68 + 0.30 * near;
      const bb = 1.00;
      const innerFade = Math.max(0, Math.min(1, (r - 1.6) / 3.2));
      const alpha = (0.17 + 0.40 * near) * innerFade * (1.0 - Math.max(0, (r - 15.0) / 6.0)) * e;
      return [rr, gg, bb, Math.max(0, alpha)];
    };

    const pushVert = (x, z, e) => {
      verts.push(x, 0, z, ...colorAt(x, z, e));
    };

    for (let i = 0; i < nLines; i++) {
      const c = -extent + i * step;
      for (let axis = 0; axis < 2; axis++) {
        for (let s = 0; s < segs; s++) {
          const t0 = -extent + (2 * extent * s) / segs;
          const t1 = -extent + (2 * extent * (s + 1)) / segs;
          for (let k = 0; k < 2; k++) {
            const o0 = offsets[k], o1 = offsets[k + 1];
            const e0 = edge[k], e1 = edge[k + 1];
            // axis 0: line runs along z, perpendicular offset along x
            // axis 1: line runs along x, perpendicular offset along z
            const x00 = axis === 0 ? c + o0 : t0, z00 = axis === 0 ? t0 : c + o0;
            const x01 = axis === 0 ? c + o1 : t0, z01 = axis === 0 ? t0 : c + o1;
            const x10 = axis === 0 ? c + o0 : t1, z10 = axis === 0 ? t1 : c + o0;
            const x11 = axis === 0 ? c + o1 : t1, z11 = axis === 0 ? t1 : c + o1;
            pushVert(x00, z00, e0); pushVert(x01, z01, e1); pushVert(x10, z10, e0);
            pushVert(x01, z01, e1); pushVert(x11, z11, e1); pushVert(x10, z10, e0);
          }
        }
      }
    }
    this.gridVertexCount = verts.length / 7;
    gl.bindVertexArray(this.gridVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
  }

  // ------------------------------------------------------------------ spawning
  clear() {
    this.stars.length = 0;
    this.particles.length = 0;
    this.waves.length = 0;
    this.flare = 0;
    this.jetSurge = 0;
    this.previewCount = 0;
  }

  emitWave(amp = 1.0) {
    this.waves.push({ time: this.time, amp, speed: 0.45 });
    if (this.waves.length > MAX_WAVES) this.waves.shift();
  }

  orbitalBasis(pos) {
    const r = Math.hypot(pos[0], pos[1], pos[2]) || 1;
    const rx = pos[0] / r, ry = pos[1] / r, rz = pos[2] / r;
    // tangential direction matched to the accretion disk rotation (-phi)
    let tx = rz, ty = 0, tz = -rx;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    // radial component in the orbital plane
    const pl = Math.hypot(rx, rz) || 1;
    return { r, rad: [rx, ry, rz], tan: [tx, ty, tz], planeRad: [rx / pl, 0, rz / pl] };
  }

  circularSpeed(r) {
    return Math.sqrt(GM * (1 + 1.6 * RS / Math.max(r, 1.2)) / Math.max(r, 1.2));
  }

  // Construct an orbiting star at given radius, azimuth and inclination.
  spawnOrbiting(type, radius, azimuth, inclination = 0.0, vtFactor = 0.94, vrFactor = 0.0, pairId = 0) {
    const spec = STAR_TYPES[type] || STAR_TYPES.blue;
    const ca = Math.cos(azimuth), sa = Math.sin(azimuth);
    const ci = Math.cos(inclination), si = Math.sin(inclination);
    const pos = [radius * ca * ci, radius * si, radius * sa * ci];
    const { tan, planeRad } = this.orbitalBasis(pos);
    const vc = this.circularSpeed(radius);
    const vt = vc * vtFactor;
    const vr = vc * vrFactor;
    const vel = [
      tan[0] * vt + planeRad[0] * vr,
      tan[1] * vt + planeRad[1] * vr + si * 0.015,
      tan[2] * vt + planeRad[2] * vr,
    ];
    return this.launchStar(type, pos, vel, pairId);
  }

  launchStar(type, pos, vel, pairId = 0) {
    if (this.stars.length > 26) this.stars.shift();
    const spec = STAR_TYPES[type] || STAR_TYPES.blue;
    const star = {
      x: pos[0], y: pos[1], z: pos[2],
      vx: vel[0], vy: vel[1], vz: vel[2],
      mass: spec.mass, initialMass: spec.mass, baseRadius: spec.radius,
      radius: spec.radius, color: spec.color.slice(),
      roche: spec.roche, kind: type, pairId,
      tidal: 0, age: 0, pulse: 0,
    };
    this.stars.push(star);
    return star;
  }

  _spawnParticle(p) {
    if (this.particles.length >= MAX_PARTICLES) {
      // recycle the oldest rather than allocating
      this.particles.shift();
    }
    this.particles.push(p);
  }

  _shedTidalMass(s, dt, intensity) {
    const rate = (16.0 + 95.0 * intensity * intensity) * dt;
    const count = Math.min(28, Math.floor(rate) + (Math.random() < (rate % 1) ? 1 : 0));
    if (count <= 0) return;
    const r = Math.hypot(s.x, s.y, s.z) || 1;
    const rad = [s.x / r, s.y / r, s.z / r];
    const vRad = (s.vx * rad[0] + s.vy * rad[1] + s.vz * rad[2]);
    const stretch = s.radius * (1.0 + 2.4 * intensity);
    for (let i = 0; i < count; i++) {
      const sign = Math.random() < 0.62 ? -1 : 1; // inner leading tail dominates
      const off = sign * stretch * rand(0.25, 1.35);
      const px = s.x + rad[0] * off + rand(-0.09, 0.09) * s.radius;
      const py = s.y + rad[1] * off + rand(-0.09, 0.09) * s.radius;
      const pz = s.z + rad[2] * off + rand(-0.09, 0.09) * s.radius;
      const shear = -sign * (0.10 + 0.30 * intensity) * Math.abs(vRad);
      const vx = s.vx + rad[0] * shear + rand(-0.045, 0.045);
      const vy = s.vy + rad[1] * shear + rand(-0.035, 0.035);
      const vz = s.vz + rad[2] * shear + rand(-0.045, 0.045);
      const heat = 1.0 - 0.28 * Math.abs(off) / (stretch + 0.001);
      const bright = rand(0.55, 1.10) * (0.65 + 0.65 * intensity);
      const inner = sign < 0 ? 1.0 : 0.0;
      this._spawnParticle({
        x: px, y: py, z: pz, vx, vy, vz,
        cr: Math.min(1.5, s.color[0] * heat * bright + 0.30 + (1 - inner) * 0.22),
        cg: Math.min(1.5, s.color[1] * heat * bright + 0.10 + inner * 0.10),
        cb: Math.min(1.5, s.color[2] * heat * bright + 0.05 + inner * 0.28),
        size: rand(0.11, 0.28) * (0.8 + 0.5 * s.radius),
        alpha: rand(0.45, 0.85),
        life: rand(48, 105),
        age: 0,
      });
    }
    s.mass = Math.max(0.0, s.mass - count * (0.0010 + 0.0026 * intensity) * (1.0 / Math.max(0.4, s.radius)));
    s.radius = s.baseRadius * Math.pow(Math.max(s.mass / s.initialMass, 0.02), 0.34);
  }

  _burst(s) {
    const n = 90;
    const r = Math.hypot(s.x, s.y, s.z) || 1;
    const rad = [s.x / r, s.y / r, s.z / r];
    for (let i = 0; i < n; i++) {
      const theta = rand(0, Math.PI * 2);
      const phi = Math.acos(rand(-1, 1));
      const dx = Math.sin(phi) * Math.cos(theta);
      const dy = Math.cos(phi) * 0.45;
      const dz = Math.sin(phi) * Math.sin(theta);
      this._spawnParticle({
        x: s.x + dx * s.radius * 0.7,
        y: s.y + dy * s.radius * 0.7,
        z: s.z + dz * s.radius * 0.7,
        vx: s.vx * rand(0.5, 1.1) + dx * rand(0.05, 0.25) - rad[0] * rand(0.0, 0.2),
        vy: s.vy * rand(0.5, 1.1) + dy * rand(0.05, 0.18),
        vz: s.vz * rand(0.5, 1.1) + dz * rand(0.05, 0.25) - rad[2] * rand(0.0, 0.2),
        cr: Math.min(1.7, s.color[0] * 1.3 + 0.3),
        cg: Math.min(1.7, s.color[1] * 1.3 + 0.18),
        cb: Math.min(1.7, s.color[2] * 1.3 + 0.15),
        size: rand(0.09, 0.28),
        alpha: rand(0.7, 1.0),
        life: rand(28, 64),
        age: 0,
      });
    }
    this.flare = Math.min(2.6, this.flare + 1.15);
    this.jetSurge = Math.min(3.0, this.jetSurge + 1.45);
    this.emitWave(1.25);
  }

  // ------------------------------------------------------------------ physics
  update(dtReal, speedScale, dilation, presetActive) {
    const dt = Math.min(dtReal, 0.05) * speedScale * (dilation ? 0.2 : 1.0) * SIM_BOOST;
    this.time += dt;
    this.flare *= Math.exp(-dt * 0.09);
    this.jetSurge *= Math.exp(-dt * 0.06);
    if (this.flare < 0.001) this.flare = 0;
    if (this.jetSurge < 0.001) this.jetSurge = 0;

    // prune expired waves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      if (this.time - this.waves[i].time > 60.0) this.waves.splice(i, 1);
    }

    // ---- stars
    const dead = [];
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      s.age += dt;
      const r2 = s.x * s.x + s.y * s.y + s.z * s.z;
      const r = Math.sqrt(r2) || 0.001;
      const invR = 1 / r;
      const gr = GM * invR * invR * invR * (1.0 + 1.65 * RS * invR);
      let ax = -gr * s.x, ay = -gr * s.y, az = -gr * s.z;

      // Mutual binary attraction
      if (s.pairId > 0) {
        for (let j = 0; j < this.stars.length; j++) {
          if (j === i) continue;
          const o = this.stars[j];
          if (o.pairId !== s.pairId) continue;
          const dx = o.x - s.x, dy = o.y - s.y, dz = o.z - s.z;
          const d2 = dx * dx + dy * dy + dz * dz + 0.45;
          const d = Math.sqrt(d2);
          const f = 0.22 / (d2 * d);
          ax += dx * f; ay += dy * f; az += dz * f;
        }
      }

      s.vx += ax * dt; s.vy += ay * dt; s.vz += az * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;

      const nr = Math.hypot(s.x, s.y, s.z);
      const roche = s.roche;
      const tidal = Math.max(0, Math.min(1, (roche * 1.28 - nr) / (roche * 1.28 - 1.5)));
      s.tidal = tidal;
      if (tidal > 0.02) this._shedTidalMass(s, dt, tidal);

      if (nr < 1.22 || s.mass < 0.055 * s.initialMass || s.age > 700) {
        dead.push(i);
      }
    }
    for (let i = dead.length - 1; i >= 0; i--) {
      const s = this.stars[dead[i]];
      this._burst(s);
      this.stars.splice(dead[i], 1);
    }

    // Binary inspiral ripples
    if (presetActive === 'binary') {
      this._binaryPulse += dt;
      if (this._binaryPulse > 10.0 && this.stars.length >= 2) {
        this._binaryPulse = 0;
        this.emitWave(0.70);
      }
    } else this._binaryPulse = 0;

    // ---- tidal debris particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      const r2 = p.x * p.x + p.y * p.y + p.z * p.z;
      const r = Math.sqrt(r2) || 0.001;
      if (r < 1.04 || p.age > p.life || r > 42) {
        this.particles.splice(i, 1);
        continue;
      }
      const invR = 1 / r;
      const gr = GM * invR * invR * invR * (1.0 + 1.45 * RS * invR);
      let ax = -gr * p.x, ay = -gr * p.y, az = -gr * p.z;

      // Viscous circularization into the accretion plane
      const rc = Math.hypot(p.x, p.z) || 0.001;
      if (rc > 2.4 && rc < 14.0) {
        const damp = Math.exp(-dt * (1.1 + 1.5 / Math.max(0.25, Math.abs(p.y))));
        const vc = this.circularSpeed(rc);
        const tx = p.z / rc, tz = -p.x / rc;
        p.vx += (tx * vc - p.vx) * (1 - damp) * 0.35;
        p.vz += (tz * vc - p.vz) * (1 - damp) * 0.35;
        ay -= p.y * 0.55;
        ay -= p.vy * 0.35 * dt;
        // slow inward drift once settled
        ax -= (p.x / rc) * dt * 0.055;
        az -= (p.z / rc) * dt * 0.055;
      }

      p.vx += ax * dt; p.vy += ay * dt; p.vz += az * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
  }

  // ------------------------------------------------------------------ presets
  preset(name) {
    this.clear();
    if (name === 'tde') {
      // Grazing blue-white supergiant: periapsis inside the Roche limit.
      const s = this.spawnOrbiting('blue', 9.2, 0.52, 0.065, 0.72, -0.14);
      s.color = [0.64, 0.84, 1.0];
      this.jetSurge = 0.28;
    } else if (name === 'binary') {
      // Contrasting gold + blue-white pair spiraling inward together.
      const a = this.spawnOrbiting('giant', 12.4, 0.30, 0.10, 0.76, -0.12, 7);
      const b = this.spawnOrbiting('blue', 13.3, 0.42, -0.13, 0.74, -0.14, 7);
      a.color = [1.0, 0.74, 0.32];
      a.roche = 4.6;
      b.color = [0.56, 0.82, 1.0];
      this.emitWave(0.55);
    } else if (name === 'storm') {
      for (let i = 0; i < 18; i++) {
        const type = i % 3 === 0 ? 'giant' : (i % 3 === 1 ? 'blue' : 'neutron');
        const r = rand(8.5, 18.0);
        const az = rand(0, Math.PI * 2);
        const inc = rand(-0.42, 0.42);
        const s = this.spawnOrbiting(type, r, az, inc, rand(0.42, 0.78), rand(-0.35, 0.05));
        s.roche *= rand(0.9, 1.2);
      }
      this.flare = 1.35;
      this.jetSurge = 1.65;
      this.emitWave(0.85);
    } else {
      // Quiescent Gargantua: one small distant star beginning its calm approach.
      this.spawnOrbiting('neutron', 16.5, 2.05, 0.14, 0.97, -0.02);
    }
  }

  intro() {
    this.clear();
    const s = this.spawnOrbiting('blue', 13.5, 0.18, 0.085, 0.92, -0.06);
    s.radius = 0.42;
    s.baseRadius = 0.42;
    s.initialMass = 0.9;
    s.mass = 0.9;
    s.roche = 4.2;
    s.color = [0.68, 0.86, 1.0];
  }

  // ------------------------------------------------------------------ trajectory preview
  updatePreview(start, vel) {
    const gl = this.gl;
    const path = [[start[0], start[1], start[2]]];
    let x = start[0], y = start[1], z = start[2];
    let vx = vel[0], vy = vel[1], vz = vel[2];
    for (let i = 0; i < 140; i++) {
      const r2 = x * x + y * y + z * z;
      const r = Math.sqrt(r2) || 0.001;
      if (r < 1.08 || r > 38) break;
      const dt = Math.max(0.14, Math.min(0.85, 0.10 + 0.055 * r));
      const gr = GM / (r2 * r) * (1.0 + 1.65 * RS / r);
      vx -= gr * x * dt; vy -= gr * y * dt; vz -= gr * z * dt;
      x += vx * dt; y += vy * dt; z += vz * dt;
      path.push([x, y, z]);
    }
    this.previewStart = start.slice();
    const pts = [];
    const halfW = 0.20;
    const offsets = [-halfW, 0, halfW];
    const edge = [0.0, 1.0, 0.0];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      let px = -tz, py = 0, pz = tx;
      const pl = Math.hypot(px, pz) || 1;
      px /= pl; pz /= pl;
      const t = i / Math.max(1, path.length - 1);
      const fade = Math.pow(1 - t, 0.65);
      const cr = 1.65 - 0.85 * t;
      const cg = 1.35 + 0.25 * t;
      const cb = 0.75 + 1.25 * t;
      const ca = 2.4 * fade;
      for (let k = 0; k < 2; k++) {
        const o0 = offsets[k], o1 = offsets[k + 1];
        const e0 = edge[k], e1 = edge[k + 1];
        const v = (p, o, e) => {
          pts.push(p[0] + px * o, p[1] + 0.18 + py * o, p[2] + pz * o, cr, cg, cb, ca * e);
        };
        v(a, o0, e0); v(a, o1, e1); v(b, o0, e0);
        v(a, o1, e1); v(b, o1, e1); v(b, o0, e0);
      }
    }
    this.previewCount = pts.length / 7;
    if (pts.length > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.previewVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(pts));
    }
  }

  clearPreview() { this.previewCount = 0; this.previewStart = null; }

  // ------------------------------------------------------------------ render
  render(camera) {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    if (this.gridEnabled) {
      const p = this.lineProg;
      gl.useProgram(p);
      gl.uniformMatrix4fv(p.uniforms('uViewProj'), false, camera.viewProj);
      gl.uniform1f(p.uniforms('uTime'), this.time);
      gl.uniform1i(p.uniforms('uGridMode'), 1);
      const waveData = new Float32Array(MAX_WAVES * 4);
      for (let i = 0; i < this.waves.length; i++) {
        waveData[i * 4 + 0] = Math.max(0, this.time - this.waves[i].time);
        waveData[i * 4 + 1] = this.waves[i].amp;
        waveData[i * 4 + 2] = this.waves[i].speed;
      }
      gl.uniform4fv(p.uniforms('uWaves[0]'), waveData);
      gl.bindVertexArray(this.gridVAO);
      gl.drawArrays(gl.TRIANGLES, 0, this.gridVertexCount);
    }

    if (this.previewCount > 1) {
      const p = this.lineProg;
      gl.useProgram(p);
      gl.uniformMatrix4fv(p.uniforms('uViewProj'), false, camera.viewProj);
      gl.uniform1i(p.uniforms('uGridMode'), 0);
      gl.bindVertexArray(this.previewVAO);
      gl.drawArrays(gl.TRIANGLES, 0, this.previewCount);
    }

    // Pack stars + particles into one point buffer
    const d = this.pointData;
    let n = 0;
    const eye = camera.eye;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (n >= MAX_PARTICLES + 20) break;
      const massFrac = Math.max(0.06, s.mass / s.initialMass);
      const r = Math.hypot(s.x, s.y, s.z) || 1;
      const dx = eye[0] - s.x, dy = eye[1] - s.y, dz = eye[2] - s.z;
      const dl = Math.hypot(dx, dy, dz) || 1;
      // relativistic Doppler tint from orbital velocity toward observer
      const beta = Math.min(0.72, Math.hypot(s.vx, s.vy, s.vz));
      const gamma = 1 / Math.sqrt(Math.max(0.1, 1 - beta * beta));
      const along = (s.vx * dx + s.vy * dy + s.vz * dz) / dl;
      const dopp = Math.max(0.35, Math.min(2.4, 1 / (gamma * Math.max(0.2, 1 - along))));
      const beam = Math.pow(dopp, 1.3);
      const cool = Math.max(-0.7, Math.min(0.7, dopp - 1));
      const o = n * 9;
      d[o] = s.x; d[o + 1] = s.y; d[o + 2] = s.z;
      d[o + 3] = Math.min(2.0, s.color[0] * beam * (1 - 0.25 * cool));
      d[o + 4] = Math.min(2.0, s.color[1] * beam);
      d[o + 5] = Math.min(2.0, s.color[2] * beam * (1 + 0.35 * cool));
      d[o + 6] = (2.4 + 1.2 * s.tidal) * Math.pow(massFrac, 0.35);
      d[o + 7] = s.radius * (2.6 + 1.8 * s.tidal) * Math.pow(massFrac, 0.25);
      d[o + 8] = 1.0;
      n++;
    }
    if (this.previewStart && n < MAX_PARTICLES + 20) {
      const o = n * 9;
      d[o] = this.previewStart[0]; d[o + 1] = this.previewStart[1]; d[o + 2] = this.previewStart[2];
      d[o + 3] = 0.68; d[o + 4] = 0.88; d[o + 5] = 1.35;
      d[o + 6] = 2.6; d[o + 7] = 0.85; d[o + 8] = 1.0;
      n++;
    }
    for (let i = 0; i < this.particles.length && n < MAX_PARTICLES + 20; i++) {
      const p = this.particles[i];
      const fade = Math.min(1, p.age * 0.45) * Math.min(1, (p.life - p.age) * 0.09);
      const o = n * 9;
      d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z;
      d[o + 3] = p.cr; d[o + 4] = p.cg; d[o + 5] = p.cb;
      d[o + 6] = p.alpha * fade * 0.85;
      d[o + 7] = p.size;
      d[o + 8] = 0.0;
      n++;
    }

    if (n > 0) {
      const p = this.pointProg;
      gl.useProgram(p);
      gl.uniformMatrix4fv(p.uniforms('uViewProj'), false, camera.viewProj);
      gl.uniform1f(p.uniforms('uViewportH'), camera.height);
      gl.uniform1f(p.uniforms('uTanHalfFov'), camera.tanHalfFov);
      gl.bindVertexArray(this.pointVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * 9));
      gl.drawArrays(gl.POINTS, 0, n);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
  }
}
