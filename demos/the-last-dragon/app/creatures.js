import { THREE, U, COMMON_GLSL, attachU, clamp, lerp, smoothstep, TAU, rng, sat } from './core.js';
import { Dragon } from './dragon.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _v = V(), _v2 = V(), _x = V(), _y = V(), _z = V();
const UP = V(0, 1, 0);

/* ================================================================== */
/*  Companion dragons in loose formation                               */
/* ================================================================== */
export class Companions {
  constructor(scene) {
    this.scene = scene;
    const defs = [
      { palette: 'jade', scale: 0.52, seed: 21, base: [-46, 7, 12], ph: 0.7, name: 'jade' },
      { palette: 'copper', scale: 0.46, seed: 22, base: [50, -7, 34], ph: 2.4, name: 'copper' },
      { palette: 'silver', scale: 0.42, seed: 23, base: [-28, 21, 58], ph: 4.1, name: 'silver' },
      { palette: 'obsidian', scale: 0.48, seed: 24, base: [66, 13, 32], ph: 5.6, name: 'obsidian' },
    ];
    this.list = [];
    for (const d of defs) {
      const dragon = new Dragon({ lod: 1, palette: d.palette, scale: d.scale, seed: d.seed, name: d.name });
      scene.add(dragon.root);
      this.list.push({
        dragon, base: V(...d.base), ph: d.ph, pos: V(), vel: V(0, 0, -36), quat: new THREE.Quaternion(), prevPos: V(), yawVel: 0, init: false, scale: d.scale,
      });
    }
  }
  update(dt, t, heroPos, heroQuat, heroVel, cameraPos, camFwd) {
    for (const c of this.list) {
      const ph = c.ph;
      // independent weaving target in the hero's local frame
      const lx = c.base.x + Math.sin(t * 0.33 + ph) * 9.0 + Math.sin(t * 0.71 + ph * 2.0) * 3.0;
      const ly = c.base.y + Math.sin(t * 0.47 + ph * 1.3) * 4.0 + Math.sin(t * 1.1 + ph) * 1.3;
      const lz = c.base.z + Math.cos(t * 0.27 + ph) * 11.0 + Math.sin(t * 0.55 + ph * 1.7) * 4.0;
      const target = _v.set(lx, ly, lz).applyQuaternion(heroQuat).add(heroPos);
      // yield to the camera: never photobomb or block the centre of the frame
      if (cameraPos && camFwd) {
        const rx = target.x - cameraPos.x, ry = target.y - cameraPos.y, rz = target.z - cameraPos.z;
        const cd = Math.hypot(rx, ry, rz);
        if (cd < 62) {
          const k = (62 - cd) / Math.max(cd, 1e-3) * 1.3;
          target.x += rx * k; target.y += ry * k + (62 - cd) * 0.25; target.z += rz * k;
        }
        const along = rx * camFwd.x + ry * camFwd.y + rz * camFwd.z;
        if (along > 5 && along < 175) {
          const lx = rx - camFwd.x * along, ly = ry - camFwd.y * along, lz = rz - camFwd.z * along;
          const lat = Math.hypot(lx, ly, lz);
          const minLat = 22 + along * 0.2;
          if (lat < minLat) {
            let ux, uy, uz;
            if (lat > 0.5) { ux = lx / lat; uy = ly / lat; uz = lz / lat; }
            else { ux = camFwd.z; uz = -camFwd.x; uy = 0.3; const l2 = Math.hypot(ux, uy, uz) || 1; ux /= l2; uy /= l2; uz /= l2; }
            const push = (minLat - lat) * 1.3;
            target.x += ux * push; target.y += uy * push * 0.7 + push * 0.1; target.z += uz * push;
          }
        }
      }
      if (!c.init) { c.pos.copy(target); c.prevPos.copy(target); c.vel.copy(heroVel); c.init = true; }
      // spring-damper follow with independent drive
      const desiredV = _v2.copy(heroVel).addScaledVector(_v.copy(target).sub(c.pos), 1.05);
      c.vel.lerp(desiredV, 1 - Math.exp(-1.8 * dt));
      c.pos.addScaledVector(c.vel, dt);
      // flap gait: cycles of flapping and gliding, urgency when behind
      const lag = c.pos.distanceTo(target);
      const glide = Math.sin(t * 0.21 + ph * 3.1) + Math.sin(t * 0.52 + ph) * 0.4;
      const flapping = (glide > -0.15 || lag > 28) ? 1 : 0.18;
      const speed = c.vel.length();
      // orientation from velocity
      const fwd = _v.copy(c.vel).normalize();
      _z.copy(fwd).negate();
      _x.crossVectors(UP, _z); if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0); _x.normalize();
      _y.crossVectors(_z, _x).normalize();
      _m.makeBasis(_x, _y, _z);
      _q.setFromRotationMatrix(_m);
      // banking from lateral acceleration
      const acc = _v2.copy(c.vel).sub(heroVel);
      let bank = clamp(_x.dot(acc) * 0.09 + Math.sin(t * 0.6 + ph) * 0.18, -0.65, 0.65);
      c.quat.slerp(_q, 1 - Math.exp(-2.6 * dt));
      c.yawVel = lerp(c.yawVel, bank, 1 - Math.exp(-2.0 * dt));
      const dive = clamp((heroVel.y - c.vel.y) * 0.015 + Math.max(0, -fwd.y) * 1.2, 0, 0.8);
      c.dragon.root.position.copy(c.pos);
      c.dragon.root.quaternion.copy(c.quat);
      c.dragon.root.updateMatrix();
      c.dragon.update(dt, {
        flapping, dive, bank: c.yawVel * 0.9, speedNorm: clamp(speed / 38, 0.55, 1.55),
        lookYaw: Math.sin(t * 0.5 + ph) * 0.28 + (c.base.x > 0 ? -0.12 : 0.12), lookPitch: Math.sin(t * 0.4 + ph) * 0.1,
        turnRate: c.yawVel * 0.35, fire: 0,
      });
    }
  }
}

/* ================================================================== */
/*  Bird flocks (instanced, wing-flapping, reactive)                   */
/* ================================================================== */
const BIRD_VERT = /* glsl */`
attribute float aWing;
attribute float aPhase;
attribute float aFlapSpeed;
attribute float aFlapAmp;
uniform float uTime;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vWing;
varying float vTint;
void main(){
  mat4 im = instanceMatrix;
  vec3 p = position;
  float ang = sin(uTime * aFlapSpeed + aPhase) * aFlapAmp;
  ang += 0.15;
  // fold wing around local Z (forward axis -Z, up +Y)
  float a = ang * aWing;
  float ca = cos(a), sa = sin(a);
  p = vec3(p.x * ca - p.y * sa, p.x * sa + p.y * ca, p.z);
  // slight wing tip bend
  p.y -= abs(p.x) * abs(p.x) * abs(sin(uTime * aFlapSpeed + aPhase)) * 0.08 * aFlapAmp;
  vec4 wp = modelMatrix * im * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * mat3(im) * normal);
  vWing = aWing;
  vec4 ip = modelMatrix * im * vec4(0.0, 0.0, 0.0, 1.0);
  vTint = fract(sin(dot(floor(ip.xz * 0.2), vec2(12.9898, 78.233))) * 43758.5453);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BIRD_FRAG = /* glsl */`
precision highp float;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vWing;
varying float vTint;
${COMMON_GLSL}
void main(){
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 albedo = mix(vec3(0.045, 0.038, 0.034), vec3(0.16, 0.12, 0.09), vTint);
  albedo = mix(albedo, vec3(0.32, 0.28, 0.23), smoothstep(0.15, 0.55, abs(vWing)));
  float ndl = max(dot(N, uSunDir), 0.0);
  float sh = 0.4 + 0.6 * step(0.0, dot(N, uSunDir));
  vec3 col = albedo * (uSunColor * ndl * 0.9 + dq_ambient(N) * 0.9);
  // bright rim when backlit, makes silhouettes crisp and painterly
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);
  float back = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 4.0);
  col += (uSunColor * 0.5 + uFogSunColor * 0.6) * rim * (0.25 + 0.75 * back) * 1.1;
  col += albedo * uFlashColor * uFlash * 1.6;
  col = dq_applyFog(col, vWorldPos);
  gl_FragColor = vec4(col, 1.0);
}`;

function makeBirdGeometry() {
  // forward = -Z, wings along ±X.
  const pos = [], wing = [];
  const push = (x, y, z, w) => { pos.push(x, y, z); wing.push(w); return pos.length / 3 - 1; };
  const idx = [];
  // right wing (w > 0)
  const r0 = push(0.02, 0.00, -0.15, 0.0), r1 = push(0.72, 0.10, 0.02, 0.55), r2 = push(1.38, 0.02, 0.30, 1.0), r3 = push(0.68, 0.02, 0.34, 0.55), r4 = push(0.05, 0.0, 0.28, 0.0);
  idx.push(r0, r1, r4, r4, r1, r3, r1, r2, r3);
  // left wing (w < 0)
  const l0 = push(-0.02, 0.00, -0.15, 0.0), l1 = push(-0.72, 0.10, 0.02, -0.55), l2 = push(-1.38, 0.02, 0.30, -1.0), l3 = push(-0.68, 0.02, 0.34, -0.55), l4 = push(-0.05, 0.0, 0.28, 0.0);
  idx.push(l0, l4, l1, l4, l3, l1, l1, l3, l2);
  // body: slender diamond
  const b0 = push(0, 0.05, -0.58, 0.0), b1 = push(0.10, 0.02, -0.04, 0.0), b2 = push(-0.10, 0.02, -0.04, 0.0), b3 = push(0, 0.13, 0.06, 0.0), b4 = push(0, -0.10, 0.06, 0.0), b5 = push(0.055, 0.0, 0.42, 0.0), b6 = push(-0.055, 0.0, 0.42, 0.0);
  idx.push(b0, b3, b1, b0, b2, b3, b0, b4, b2, b3, b2, b4);
  idx.push(b1, b3, b5, b3, b4, b5, b5, b4, b6, b4, b2, b6, b5, b6, b1, b6, b2, b1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class BirdFlocks {
  constructor(scene) {
    this.scene = scene;
    const baseGeo = makeBirdGeometry();
    this.mat = new THREE.ShaderMaterial({
      uniforms: attachU({}), vertexShader: BIRD_VERT, fragmentShader: BIRD_FRAG, side: THREE.DoubleSide,
    });
    const defs = [
      { home: [330, 362, -285], orbitR: 78, w: 0.055, ph: 0.3, count: 120, rx: 54, ry: 20, rz: 46, size: 1.15, speed: 0.26 },
      { home: [-410, 352, 300], orbitR: 66, w: -0.07, ph: 2.1, count: 110, rx: 46, ry: 17, rz: 42, size: 1.05, speed: 0.3 },
      { home: [172, 345, 155], orbitR: 58, w: 0.085, ph: 4.2, count: 100, rx: 38, ry: 14, rz: 34, size: 1.3, speed: 0.34 },
      { home: [-690, 360, -150], orbitR: 72, w: -0.06, ph: 1.1, count: 95, rx: 48, ry: 16, rz: 42, size: 1.1, speed: 0.29 },
      { home: [-290, 336, 660], orbitR: 62, w: 0.07, ph: 3.5, count: 90, rx: 40, ry: 14, rz: 36, size: 1.15, speed: 0.31 },
      { home: [250, 400, 60], orbitR: 85, w: 0.045, ph: 5.0, count: 70, rx: 50, ry: 18, rz: 44, size: 1.0, speed: 0.28 },
    ];
    this.flocks = [];
    for (const d of defs) {
      const rnd = rng((d.ph * 1000) | 0 + 17);
      const n = d.count;
      const g = baseGeo.clone();
      const aPhase = new Float32Array(n), aFlapSpeed = new Float32Array(n), aFlapAmp = new Float32Array(n);
      const birds = [];
      for (let i = 0; i < n; i++) {
        // three sub-groups create a V / loose murmuration
        const sub = i % 3;
        birds.push({
          a0: rnd() * TAU, r: 0.35 + Math.pow(rnd(), 0.7) * 0.65, y: (rnd() - 0.5) * 2.0, sp: (0.55 + rnd() * 0.75) * (sub === 1 ? -1 : 1) * d.speed,
          wob: rnd() * TAU, ws: 0.7 + rnd() * 1.7, rad: 0.72 + rnd() * 0.5,
        });
        aPhase[i] = rnd() * TAU; aFlapSpeed[i] = 5.5 + rnd() * 3.5; aFlapAmp[i] = 0.55 + rnd() * 0.35;
      }
      g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(aPhase, 1));
      g.setAttribute('aFlapSpeed', new THREE.InstancedBufferAttribute(aFlapSpeed, 1));
      g.setAttribute('aFlapAmp', new THREE.InstancedBufferAttribute(aFlapAmp, 1));
      const mesh = new THREE.InstancedMesh(g, this.mat, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.layers.set(4);
      scene.add(mesh);
      this.flocks.push({ def: d, mesh, birds, n, stamp: 0, drawCount: n });
    }
    this._tmpM = new THREE.Matrix4(); this._tmpQ = new THREE.Quaternion(); this._tmpS = new THREE.Vector3();
  }
  update(dt, t, dragonPos) {
    const M = this._tmpM, Q = this._tmpQ, S = this._tmpS, E = new THREE.Euler();
    for (const fl of this.flocks) {
      const d = fl.def;
      const cx = d.home[0] + Math.cos(t * d.w + d.ph) * d.orbitR;
      const cz = d.home[2] + Math.sin(t * d.w + d.ph) * d.orbitR * 0.8;
      const cy = d.home[1] + Math.sin(t * 0.13 + d.ph) * 12 + Math.sin(t * 0.31 + d.ph * 2.0) * 5;
      const fAng = -t * d.w * 3.0 + d.ph;
      const cf = Math.cos(fAng), sf = Math.sin(fAng);
      const arr = fl.mesh.instanceMatrix.array;
      for (let i = 0; i < fl.n; i++) {
        const b = fl.birds[i];
        const ang = b.a0 + t * b.sp;
        let ox = Math.cos(ang) * d.rx * b.r * b.rad + Math.cos(t * b.ws + b.wob) * 6;
        let oy = b.y * d.ry * 0.5 + Math.sin(ang * 2.1 + b.wob) * d.ry * 0.42 + Math.sin(t * 1.1 + b.wob) * 2.2;
        let oz = Math.sin(ang) * d.rz * b.r * b.rad + Math.sin(t * b.ws * 0.8 + b.wob) * 6;
        // rotate local offset by flock orientation
        let px = cx + ox * cf - oz * sf, py = cy + oy, pz = cz + ox * sf + oz * cf;
        // velocity direction (analytic-ish finite difference)
        const ang2 = b.a0 + (t + 0.06) * b.sp;
        let ox2 = Math.cos(ang2) * d.rx * b.r * b.rad, oy2 = b.y * d.ry * 0.5 + Math.sin(ang2 * 2.1 + b.wob) * d.ry * 0.42, oz2 = Math.sin(ang2) * d.rz * b.r * b.rad;
        const f2 = -((t + 0.06) * d.w * 3.0) + d.ph;
        let vx = Math.cos(f2) * ox2 - Math.sin(f2) * oz2 - (ox * cf - oz * sf) + (cf * 0);
        let vy = oy2 - oy;
        let vz = Math.sin(f2) * ox2 + Math.cos(f2) * oz2 - (ox * sf + oz * cf);
        // dragon avoidance: scatter away and upward
        const dx = px - dragonPos.x, dy = py - dragonPos.y, dz = pz - dragonPos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 125) {
          const k = smoothstep(125, 30, dist) * 5.2;
          const inv = 1 / (dist + 1);
          px += dx * inv * k * 7.0; py += (dy * inv * 0.5 + 0.8) * k * 5.0; pz += dz * inv * k * 7.0;
          vx += dx * inv * k * 3.5; vy += k * 2.2; vz += dz * inv * k * 3.5;
        }
        // orientation: forward = velocity (normalized)
        const vl = Math.hypot(vx, vy, vz) || 1e-4;
        // local space: forward -Z, up +Y; compute yaw & pitch
        const fwdx = vx / vl, fwdy = clamp(vy / vl, -0.7, 0.7), fwdz = vz / vl;
        const yaw = Math.atan2(-fwdx, -fwdz);
        const pitch = Math.asin(clamp(fwdy, -1, 1));
        const bank = clamp(Math.sin(t * 0.8 + b.wob) * 0.35 + (dist < 125 ? smoothstep(125, 30, dist) * 0.6 : 0), -1.0, 1.0);
        E.set(pitch, yaw, bank, 'YXZ'); Q.setFromEuler(E);
        const sc = d.size * (0.85 + 0.35 * ((i * 37) % 11) / 11);
        S.set(sc, sc, sc);
        M.compose(_v.set(px, py, pz), Q, S);
        M.toArray(arr, i * 16);
      }
      fl.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/* ================================================================== */
/*  Sky jellyfish                                                      */
/* ================================================================== */
const JELLY_BELL_VERT = /* glsl */`
uniform float uTime;
uniform float uPhase;
varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vViewPos;
varying vec2 vUvJ;
void main(){
  vec3 p = position;
  float pulse = 1.0 + 0.09 * sin(uTime * 1.25 + uPhase);
  float squash = 1.0 - 0.08 * sin(uTime * 1.25 + uPhase + 0.4);
  p.xz *= pulse; p.y *= squash;
  vLocal = position; vUvJ = uv;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 vp = viewMatrix * wp;
  vViewPos = vp.xyz;
  gl_Position = projectionMatrix * vp;
}`;
const JELLY_BELL_FRAG = /* glsl */`
precision highp float;
varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vViewPos;
varying vec2 vUvJ;
${COMMON_GLSL}
uniform float uPhase;
uniform float uGlowBoost;
uniform vec3 uColA;
uniform vec3 uColB;
void main(){
  vec3 N = normalize(vNormalW);
  if (dot(N, normalize(uCamPos - vWorldPos)) < 0.0) N = -N;
  vec3 V = normalize(-vViewPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 2.0);
  float t = uTime;
  float ang = atan(vLocal.z, vLocal.x);
  float canal = smoothstep(0.07, 0.015, abs(fract(ang / 6.2831853 * 12.0 + 0.5) - 0.5) - 0.06) * smoothstep(0.98, 0.55, 1.0 - vUvJ.y);
  float canal2 = smoothstep(0.05, 0.012, abs(fract(ang / 6.2831853 * 24.0 + 0.25) - 0.5) - 0.2) * smoothstep(0.95, 0.3, 1.0 - vUvJ.y) * 0.5;
  float fr = 1.0 - vUvJ.y; // 0 apex -> 1 rim (vUvJ.y is radial fraction)
  float rimEdge = smoothstep(0.78, 1.0, fr) * (0.6 + 0.4 * sin(ang * 14.0 + t * 1.2 + uPhase));
  float apexGlow = smoothstep(0.38, 0.0, fr) * (0.6 + 0.4 * sin(t * 1.8 + uPhase));
  float n = dq_fbm2(vec2(ang * 1.4 + uPhase, fr * 4.0 - t * 0.18));
  vec3 colA = mix(uColA, uColB, 0.5 + 0.5 * sin(ang * 2.0 + t * 0.35 + uPhase));
  float pulse = 0.72 + 0.28 * sin(t * 1.25 + uPhase + 0.7);
  float night = clamp(uNight, 0.0, 1.0);
  float glow = (0.2 + 1.05 * night) * uGlowBoost;
  vec3 col = colA * (0.16 + 0.55 * rim + 0.38 * n) * (uSunColor * 0.4 * max(dot(N, uSunDir), 0.0) + uAmbientSky * 0.95 + 0.1);
  col += colA * (canal * 0.85 + canal2 * 0.8 + rimEdge * 0.5 + apexGlow * 0.7) * glow * (0.7 + 0.3 * pulse) * 1.75;
  col += mix(colA, vec3(1.0), 0.5) * rim * 0.35 * (uAmbientSky * 0.9 + uFogSunColor * 0.18);
  col += colA * uFlashColor * uFlash * 1.7;
  col = dq_applyFog(col, vWorldPos);
  float alpha = clamp(0.3 + 0.58 * rim + 0.35 * canal + 0.38 * rimEdge + 0.24 * n, 0.0, 0.94);
  gl_FragColor = vec4(col, alpha * 0.9);
}`;
const JELLY_TENT_VERT = /* glsl */`
uniform float uTime;
uniform float uPhase;
uniform float uAmp;
attribute float aLen; // 0 at bell, 1 at tip
attribute float aSeed;
varying vec3 vWorldPos;
varying float vLen;
varying float vSeed;
void main(){
  vec3 p = position;
  float t = uTime;
  float s = aLen;
  float w1 = sin(t * 1.15 - s * 7.0 + uPhase + aSeed * 6.0) * uAmp * s * s;
  float w2 = cos(t * 0.9 - s * 5.0 + uPhase * 1.3 + aSeed * 4.0) * uAmp * 0.65 * s * s;
  float w3 = sin(t * 2.1 - s * 13.0 + aSeed * 9.0) * uAmp * 0.16 * s;
  p.x += w1 + w3; p.z += w2; p.y -= s * s * 0.4;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz; vLen = aLen; vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const JELLY_TENT_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorldPos;
varying float vLen;
varying float vSeed;
${COMMON_GLSL}
uniform vec3 uColA;
uniform vec3 uColB;
uniform float uGlowBoost;
uniform float uPhase;
void main(){
  float t = uTime;
  float fade = 1.0 - smoothstep(0.55, 1.0, vLen);
  float pulse = 0.6 + 0.4 * sin(t * 2.2 - vLen * 16.0 + uPhase + vSeed * 12.0);
  vec3 col = mix(uColA, uColB, 0.5 + 0.5 * sin(vLen * 7.0 + t * 0.5 + uPhase));
  float night = clamp(uNight, 0.0, 1.0);
  float glow = (0.1 + 0.95 * night) * uGlowBoost;
  col *= (0.2 + glow * (0.8 + 0.4 * pulse)) * fade * 1.55;
  col += uFlashColor * uFlash * 0.7 * fade;
  float alpha = fade * (0.42 + 0.3 * pulse);
  gl_FragColor = vec4(col + uAmbientSky * 0.12 * fade, alpha);
}`;

function makeBellGeometry(R = 1, H = 0.85) {
  const rings = 12, segs = 28;
  const pos = [], uv = [], idx = [];
  for (let ir = 0; ir <= rings; ir++) {
    const fr = ir / rings; // 0 apex, 1 rim
    const phi = fr * Math.PI * 0.56;
    const yy = Math.cos(phi) * H;
    // bell flare near rim
    const rad = Math.pow(Math.sin(phi), 0.82) * R * (1.0 + 0.10 * Math.pow(fr, 3.0));
    for (let is = 0; is < segs; is++) {
      const th = (is / segs) * TAU;
      const lob = 1.0 + 0.055 * Math.sin(th * 8.0 + 0.5) * Math.pow(fr, 3.0) + 0.03 * Math.sin(th * 16.0 + fr * 2.0);
      const x = Math.cos(th) * rad * lob, z = Math.sin(th) * rad * lob;
      const y = yy - Math.pow(fr, 5.0) * H * 0.16; // drooping rim
      pos.push(x, y, z); uv.push(is / segs, fr);
    }
  }
  for (let ir = 0; ir < rings; ir++) for (let is = 0; is < segs; is++) {
    const is1 = (is + 1) % segs;
    const a = ir * segs + is, b = ir * segs + is1, c = (ir + 1) * segs + is, d = (ir + 1) * segs + is1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function makeTentaclesGeometry({ count = 10, length = 3.2, R = 0.72, width = 0.055, frilly = 4, seed = 1 }) {
  const rnd = rng(seed * 421 + 9);
  const pos = [], aLen = [], aSeed = [], idx = [];
  const addRibbon = (ang, rad, len, w, seedSel, isFrill) => {
    const segs = 26; const base = pos.length / 3;
    const cx = Math.cos(ang) * rad, cz = Math.sin(ang) * rad;
    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const ww = w * (isFrill ? (0.35 + 1.4 * Math.sin(Math.PI * Math.pow(s, 0.7))) : (1.0 - 0.55 * s));
      const x = cx, z = cz, y = -s * len;
      // ribbon plane oriented radially (width along tangent) + frill folds
      const tx = -Math.sin(ang), tz = Math.cos(ang);
      const fold = isFrill ? Math.sin(s * 28 + seedSel) * ww * 0.55 : 0;
      pos.push(x - tx * ww + tx * fold, y, z - tz * ww + tz * fold);
      pos.push(x + tx * ww + tx * fold, y, z + tz * ww + tz * fold);
      aLen.push(s, s); aSeed.push(seedSel, seedSel);
    }
    for (let i = 0; i < segs; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * TAU + rnd() * 0.3;
    addRibbon(ang, R * (0.2 + rnd() * 0.35), length * (0.7 + rnd() * 0.5), width * (0.8 + rnd() * 0.5), rnd(), false);
  }
  for (let i = 0; i < frilly; i++) {
    const ang = (i / frilly) * TAU + 0.4;
    addRibbon(ang, R * 0.12, length * (0.45 + rnd() * 0.2), width * 5.2, rnd(), true);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aLen', new THREE.Float32BufferAttribute(aLen, 1));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(aSeed, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class JellySwarm {
  constructor(scene) {
    this.scene = scene;
    const defs = [
      { home: [120, 330, -60], R: 8.5, len: 46, colA: [0.3, 0.85, 1.0], colB: [1.0, 0.42, 0.85], orbit: 26, w: 0.045, ph: 0.4, yAmp: 12, glow: 1.0 },
      { home: [486, 356, -408], R: 12.5, len: 62, colA: [0.25, 0.9, 0.95], colB: [0.85, 0.45, 1.0], orbit: 34, w: -0.036, ph: 2.2, yAmp: 10, glow: 1.05 },
      { home: [-520, 322, 170], R: 10.5, len: 54, colA: [0.35, 0.82, 1.0], colB: [1.0, 0.5, 0.72], orbit: 30, w: 0.05, ph: 4.4, yAmp: 14, glow: 1.0 },
      { home: [-790, 372, 390], R: 15.5, len: 76, colA: [1.0, 0.46, 0.8], colB: [0.3, 0.82, 1.0], orbit: 42, w: -0.03, ph: 1.3, yAmp: 12, glow: 1.0 },
      { home: [34, 316, 640], R: 11.5, len: 58, colA: [0.3, 0.9, 0.95], colB: [0.75, 0.48, 1.0], orbit: 32, w: 0.04, ph: 5.1, yAmp: 10, glow: 1.0 },
      { home: [620, 300, 240], R: 9.5, len: 48, colA: [0.35, 0.85, 1.0], colB: [1.0, 0.42, 0.75], orbit: 24, w: -0.055, ph: 3.0, yAmp: 11, glow: 0.95 },
    ];
    this.jellies = [];
    for (let ji = 0; ji < defs.length; ji++) {
      const d = defs[ji];
      const group = new THREE.Group();
      const colA = new THREE.Color(...d.colA), colB = new THREE.Color(...d.colB);
      const bellGeo = makeBellGeometry(d.R, d.R * 0.86);
      const phase = ji * 1.7 + 0.3;
      const bellMat = new THREE.ShaderMaterial({
        uniforms: attachU({ uPhase: { value: phase }, uGlowBoost: { value: d.glow }, uColA: { value: colA }, uColB: { value: colB } }),
        vertexShader: JELLY_BELL_VERT, fragmentShader: JELLY_BELL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      // give bell access to uTime & lighting via U in fragment (already via attachU + COMMON_GLSL)
      const bell = new THREE.Mesh(bellGeo, bellMat); bell.frustumCulled = false; bell.layers.set(4); bell.renderOrder = 6; group.add(bell);
      // tentacles
      const tentGeo = makeTentaclesGeometry({ count: 11 + (ji % 3), length: d.len, R: d.R * 0.78, width: d.R * 0.023 * 6.0, frilly: 4, seed: ji + 3 });
      const tentMat = new THREE.ShaderMaterial({
        uniforms: attachU({ uPhase: { value: phase }, uAmp: { value: d.R * 0.42 }, uGlowBoost: { value: d.glow }, uColA: { value: colA }, uColB: { value: colB } }),
        vertexShader: JELLY_TENT_VERT, fragmentShader: JELLY_TENT_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      const tents = new THREE.Mesh(tentGeo, tentMat); tents.position.y = -d.R * 0.78; tents.frustumCulled = false; tents.layers.set(4); tents.renderOrder = 5; group.add(tents);
      // inner glowing core: three small glowing orbs orbiting under the bell (gastrovascular detail)
      const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...d.colA).multiplyScalar(2.2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
      for (let k = 0; k < 4; k++) {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(d.R * 0.14, 10, 8), coreMat);
        const a = (k / 4) * TAU + 0.5;
        orb.position.set(Math.cos(a) * d.R * 0.32, -d.R * 0.2, Math.sin(a) * d.R * 0.32); orb.layers.set(4); group.add(orb);
      }
      scene.add(group);
      this.jellies.push({ def: d, group, bell, tents, mats: [bellMat, tentMat], phase });
    }
  }
  update(dt, t) {
    for (const j of this.jellies) {
      const d = j.def;
      const a = t * d.w + d.ph;
      const x = d.home[0] + Math.cos(a) * d.orbit + Math.sin(t * 0.07 + d.ph) * 14;
      const z = d.home[2] + Math.sin(a) * d.orbit * 0.82 + Math.cos(t * 0.06 + d.ph) * 14;
      const y = d.home[1] + Math.sin(t * 0.11 + d.ph * 1.7) * d.yAmp + Math.sin(t * 0.27 + d.ph) * 3.5;
      j.group.position.set(x, y, z);
      // gentle lean into drift direction & slow turn
      j.group.rotation.set(Math.sin(t * 0.14 + d.ph) * 0.18 + 0.08, t * 0.035 + d.ph, Math.cos(t * 0.12 + d.ph) * 0.16);
    }
  }
}
