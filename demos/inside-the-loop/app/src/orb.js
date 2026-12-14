// Inside the Loop — the information sphere, persistent light trails and golden clue stream.
import * as THREE from 'three';
import {
  shared, GLSL_NOISE, makeGlowSprite, damp, clamp, lerp, TAU, C, PASS_COLORS, GOLD,
} from './core.js';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _c1 = new THREE.Color(), _c2 = new THREE.Color();

// ---------------------------------------------------------------------------
// InformationOrb — a glass sphere full of reorganising fragments of light
// ---------------------------------------------------------------------------
const FRAG_GEOS = [
  () => new THREE.OctahedronGeometry(0.2, 0),
  () => new THREE.BoxGeometry(0.24, 0.24, 0.24),
  () => new THREE.TetrahedronGeometry(0.24, 0),
  () => new THREE.TorusGeometry(0.15, 0.048, 6, 14),
  () => new THREE.IcosahedronGeometry(0.17, 0),
  () => { const g = new THREE.OctahedronGeometry(0.16, 0); g.scale(1, 1.7, 1); return g; },
  () => new THREE.TorusGeometry(0.12, 0.04, 6, 4),
  () => new THREE.ConeGeometry(0.16, 0.3, 4),
  () => new THREE.OctahedronGeometry(0.14, 0),
  () => new THREE.BoxGeometry(0.3, 0.12, 0.12),
  () => new THREE.IcosahedronGeometry(0.14, 0),
  () => new THREE.TorusKnotGeometry(0.11, 0.032, 24, 6, 2, 3),
];
const LATTICE = (() => {
  const phi = (1 + Math.sqrt(5)) / 2;
  const base = [
    [0, 1, phi], [0, -1, phi], [0, 1, -phi], [0, -1, -phi],
    [1, phi, 0], [-1, phi, 0], [1, -phi, 0], [-1, -phi, 0],
    [phi, 0, 1], [-phi, 0, 1], [phi, 0, -1], [-phi, 0, -1],
  ];
  const out = base.map(v => new THREE.Vector3(...v).normalize());
  // permute slightly so fragments travel interesting paths
  return [0, 4, 8, 1, 5, 9, 2, 6, 10, 3, 7, 11].map(i => out[i]);
})();

export class InformationOrb {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'informationOrb'; this.group.scale.setScalar(1.22);
    this.pattern = 0.3; // 0 split clusters · 1 orbit · 2 helix · 3 lattice
    this.patternTarget = 0.3;
    this.energy = 1.0;
    this.energyTarget = 1.0;
    this.spin = 0;
    this.timeScale = 1;
    this._colorA = new THREE.Color(0x62ccff);
    this._colorB = new THREE.Color(0xa58cff);
    this._targetA = new THREE.Color(0x62ccff);
    this._targetB = new THREE.Color(0xa58cff);
    this.clueHelix = 0;
    this.clueTarget = 0;
    this.firstPerson = false;

    // halo
    this.halo = makeGlowSprite(0x6fd0ff, 4.3, 0.31); this.halo.position.set(0, 0, 0); this.group.add(this.halo);
    this.halo2 = makeGlowSprite(0xffd27a, 2.8, 0.15); this.halo2.position.set(0, 0, 0); this.group.add(this.halo2);

    // glass shell
    this.shellMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: {
        uTime: shared.uTime, uColorA: { value: this._colorA }, uColorB: { value: this._colorB },
        uEnergy: { value: 1 }, uOpacity: { value: 1 },
      },
      vertexShader: /* glsl */`
        varying vec3 vN; varying vec3 vView; varying vec3 vPos;
        void main(){
          vPos = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform float uTime, uEnergy, uOpacity; uniform vec3 uColorA, uColorB;
        varying vec3 vN; varying vec3 vView; varying vec3 vPos;
        void main(){
          float ndv = abs(dot(normalize(vN), normalize(vView)));
          float f = pow(1.0 - ndv, 2.1);
          float rim = smoothstep(0.42, 0.0, ndv);
          float band = 0.5 + 0.5 * sin(vPos.y * 5.0 + sin(atan(vPos.z, vPos.x) * 3.0 + uTime * 1.1) * 1.4);
          vec3 col = mix(uColorA, uColorB, clamp(0.32 + 0.38 * band + f * 0.4, 0.0, 1.0));
          col = mix(col, vec3(1.18, 1.14, 1.04), pow(f, 2.1) * 0.62);
          // thin specular glint
          float glint = pow(max(0.0, dot(normalize(vN), normalize(vec3(0.35, 0.55, 0.76)))), 46.0);
          col += vec3(1.5, 1.42, 1.25) * glint * 1.25;
          // soft moving glass sheen across the front
          float sheen = 0.5 + 0.5 * sin(vPos.x * 3.6 + vPos.y * 2.2 + uTime * 0.8);
          col += uColorA * sheen * 0.16;
          float alpha = (0.10 + f * 0.55 + rim * 0.05 + glint * 0.42 + sheen * 0.035) * uOpacity;
          gl_FragColor = vec4(col * (0.48 + uEnergy * 0.26 + f * 0.82 + glint * 0.75), alpha);
        }
      `,
    });
    this.shell = new THREE.Mesh(new THREE.SphereGeometry(1.07, 40, 28), this.shellMat);
    this.shell.renderOrder = 6; this.group.add(this.shell);

    // inner energy core
    this.coreMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: shared.uTime, uColorA: { value: this._colorA }, uColorB: { value: this._colorB }, uEnergy: { value: 1 }, uOpacity: { value: 1 } },
      vertexShader: /* glsl */`
        varying vec3 vPos; varying vec3 vN; varying vec3 vView;
        void main(){
          vPos = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal); vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform float uTime, uEnergy, uOpacity; uniform vec3 uColorA, uColorB;
        varying vec3 vPos; varying vec3 vN; varying vec3 vView;
        ${GLSL_NOISE}
        void main(){
          vec3 p = normalize(vPos);
          // swirling turbulence inside the core
          vec3 q = p * 2.3;
          float sw = uTime * 0.55;
          vec3 w = vec3(sin(q.y * 1.7 + sw), cos(q.z * 1.9 - sw * 0.8), sin(q.x * 2.1 + sw * 0.6)) * 0.55;
          float n1 = fbm3(q + w + vec3(0.0, sw * 0.35, 0.0));
          float n2 = fbm3(q * 2.15 - w * 0.8 + vec3(sw * 0.25, 0.0, -sw * 0.3));
          float energy = smoothstep(0.40, 0.76, n1 * 0.68 + n2 * 0.42);
          float veins = pow(clamp(n2 * 1.15 + n1 * 0.18, 0.0, 1.0), 4.0);
          float ndv = abs(dot(normalize(vN), normalize(vView)));
          vec3 col = mix(uColorA, uColorB, smoothstep(0.25, 0.8, n2 + 0.2 * sin(uTime * 0.7)));
          col = mix(col, vec3(1.12, 1.02, 0.88), smoothstep(0.66, 0.94, n1 + veins * 0.35) * 0.7);
          col *= (0.26 + energy * 1.32 + veins * 1.12) * (0.5 + uEnergy * 0.46);
          col += uColorA * pow(1.0 - ndv, 2.5) * 0.3;
          float alpha = clamp((0.2 + energy * 0.44 + veins * 0.28) * uOpacity, 0.0, 1.0);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
    });
    this.core = new THREE.Mesh(new THREE.SphereGeometry(0.8, 36, 26), this.coreMat);
    this.core.renderOrder = 4; this.group.add(this.core);

    // reorganising fragments
    this.fragGroup = new THREE.Group(); this.group.add(this.fragGroup);
    this.fragMats = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    this.frags = [];
    for (let i = 0; i < 12; i++) {
      const mat = this.fragMats[i % 3];
      const mesh = new THREE.Mesh(FRAG_GEOS[i](), mat);
      mesh.scale.setScalar(1.0 + (i % 3) * 0.06);
      mesh.renderOrder = 5;
      mesh.userData.spin = new THREE.Vector3(0.6 + (i % 4) * 0.3, 0.4 + (i % 3) * 0.5, 0.3 + (i % 5) * 0.2);
      this.fragGroup.add(mesh);
      this.frags.push({ mesh, pos: new THREE.Vector3(Math.cos(i * 2.1) * 0.4, Math.sin(i * 1.7) * 0.3, Math.sin(i * 2.1) * 0.4), phase: i * 0.7 });
    }

    // orbital light rings
    this.ringMatA = new THREE.MeshBasicMaterial({ color: 0x8fe0ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.ringMatB = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.018, 6, 72), this.ringMatA); this.ring1.rotation.x = 1.05; this.group.add(this.ring1);
    this.ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.014, 6, 72), this.ringMatB); this.ring2.rotation.x = -0.85; this.ring2.rotation.y = 0.5; this.group.add(this.ring2);
    this.ring1.renderOrder = 6; this.ring2.renderOrder = 6;

    // light cast on surroundings
    this.light = new THREE.PointLight(0x6fd0ff, 16, 20, 2); this.group.add(this.light);

    // small golden clue helix wrapping the orb on passes 2+
    const HN = 40;
    this.helixGeo = new THREE.BufferGeometry();
    this.helixPos = new Float32Array(HN * 3);
    const hCol = new Float32Array(HN * 3), hSize = new Float32Array(HN), hAlpha = new Float32Array(HN);
    const gc1 = new THREE.Color(0xffcf6e), gc2 = new THREE.Color(0xfff2cf), gc3 = new THREE.Color(0xc09bff);
    for (let i = 0; i < HN; i++) {
      const c = i % 5 === 0 ? gc3 : (i % 3 === 0 ? gc2 : gc1);
      hCol[i * 3] = c.r; hCol[i * 3 + 1] = c.g; hCol[i * 3 + 2] = c.b;
      hSize[i] = 0.42 + (i % 4) * 0.1;
    }
    this.helixGeo.setAttribute('position', new THREE.BufferAttribute(this.helixPos, 3));
    this.helixGeo.setAttribute('aColor', new THREE.BufferAttribute(hCol, 3));
    this.helixGeo.setAttribute('aSize', new THREE.BufferAttribute(hSize, 1));
    this.helixGeo.setAttribute('aAlpha', new THREE.BufferAttribute(hAlpha, 1));
    this.helixMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: shared.uTime, uOpacity: { value: 1 } },
      vertexShader: /* glsl */`
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha; uniform float uOpacity;
        varying vec3 vC; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * 250.0 / max(-mv.z, 1.0), 1.0, 34.0);
          vC = aColor; vA = aAlpha * uOpacity;
        }
      `,
      fragmentShader: `precision highp float; varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); a *= a; gl_FragColor = vec4(vC * 1.95, a * vA); }`,
    });
    this.helix = new THREE.Points(this.helixGeo, this.helixMat); this.helix.frustumCulled = false; this.helix.renderOrder = 7; this.group.add(this.helix);
    this._hN = HN;
  }

  setPalette(colorA, colorB, energy = 1.0, instant = false) {
    this._targetA.set(colorA); this._targetB.set(colorB); this.energyTarget = energy;
    if (instant) { this._colorA.copy(this._targetA); this._colorB.copy(this._targetB); this.energy = energy; }
  }
  setPattern(p) { this.patternTarget = p; }
  setClueHelix(v) { this.clueTarget = v; }
  setFirstPerson(on) {
    this.firstPerson = on;
    this.shell.visible = !on; this.halo.visible = !on; this.core.visible = !on; this.halo2.visible = !on;
    this.fragGroup.visible = !on; this.ring1.visible = !on; this.ring2.visible = !on; this.helix.visible = !on && this.helix.visible;
    if (on) this.helix.visible = false;
  }
  _patternPos(i, pattern, time, out) {
    // split clusters (0)
    let x, y, z;
    const side = i < 6 ? -1 : 1, j = i % 6;
    x = side * 0.27 + Math.cos(j * 1.9) * 0.26; y = Math.sin(j * 2.1) * 0.36 - 0.04; z = side * 0.14 + Math.sin(j * 1.6) * 0.28;
    _v1.set(x, y, z);
    // orbit ring (1)
    const a1 = (i / 12) * TAU + time * 0.38;
    _v2.set(Math.cos(a1) * 0.63, Math.sin(a1 * 2.0 + i * 0.9) * 0.15, Math.sin(a1) * 0.63);
    // double helix (2)
    const strand = i % 2, tt = i / 12, a2 = tt * TAU * 1.55 + time * 0.62 + strand * Math.PI;
    _v3.set(Math.cos(a2) * 0.46, (tt * 2 - 1) * 0.52, Math.sin(a2) * 0.46);
    // lattice (3)
    const lat = LATTICE[i];
    const p = clamp(pattern, 0, 3);
    if (p <= 1) {
      const k = p; out.set(lerp(_v1.x, _v2.x, k), lerp(_v1.y, _v2.y, k), lerp(_v1.z, _v2.z, k));
    } else if (p <= 2) {
      const k = p - 1; out.set(lerp(_v2.x, _v3.x, k), lerp(_v2.y, _v3.y, k), lerp(_v2.z, _v3.z, k));
    } else {
      const k = p - 2; out.set(lerp(_v3.x, lat.x * 0.68, k), lerp(_v3.y, lat.y * 0.68, k), lerp(_v3.z, lat.z * 0.68, k));
    }
    return out;
  }

  update(dt, time) {
    const k = 1 - Math.exp(-3.2 * dt);
    this._colorA.lerp(this._targetA, k); this._colorB.lerp(this._targetB, k);
    this.energy = damp(this.energy, this.energyTarget, 3, dt);
    this.pattern = damp(this.pattern, this.patternTarget, 1.9, dt);
    this.clueHelix = damp(this.clueHelix, this.clueTarget, 4.5, dt);
    this.spin += dt;

    // shaders
    this.shellMat.uniforms.uEnergy.value = this.energy;
    this.coreMat.uniforms.uEnergy.value = this.energy;
    this.shellMat.uniforms.uOpacity.value = this.firstPerson ? 0 : 1;
    this.coreMat.uniforms.uOpacity.value = this.firstPerson ? 0 : 1;

    // fragments
    const t = time;
    for (let i = 0; i < this.frags.length; i++) {
      const f = this.frags[i];
      this._patternPos(i, this.pattern, t, _v1);
      f.pos.lerp(_v1, 1 - Math.exp(-2.5 * dt));
      f.mesh.position.copy(f.pos);
      f.mesh.position.x += Math.sin(t * 1.7 + f.phase) * 0.014;
      f.mesh.position.y += Math.cos(t * 1.4 + f.phase * 1.3) * 0.018;
      f.mesh.rotation.x += dt * f.mesh.userData.spin.x * 0.8;
      f.mesh.rotation.y += dt * f.mesh.userData.spin.y * 0.8;
      f.mesh.rotation.z += dt * f.mesh.userData.spin.z * 0.4;
    }
    this.fragGroup.rotation.y = Math.sin(t * 0.22) * 0.28;
    this.fragGroup.rotation.x = Math.sin(t * 0.17 + 1.0) * 0.12;
    // fragment colours (HDR for bloom)
    const A = this._colorA, B = this._colorB, boost = 1.34 + this.energy * 0.28;
    this.fragMats[0].color.setRGB(A.r * boost + 0.03, A.g * boost + 0.03, A.b * boost + 0.04);
    this.fragMats[1].color.setRGB(B.r * boost + 0.04, B.g * boost + 0.03, B.b * boost + 0.03);
    this.fragMats[2].color.setRGB(1.22, 0.95, 0.6);
    // rings
    this.ring1.rotation.z += dt * 0.55; this.ring1.rotation.x = 1.05 + Math.sin(t * 0.4) * 0.28;
    this.ring2.rotation.z -= dt * 0.42; this.ring2.rotation.x = -0.85 + Math.cos(t * 0.35) * 0.3;
    this.ringMatA.color.setRGB(A.r * 1.35 + 0.06, A.g * 1.35 + 0.06, A.b * 1.35 + 0.06);
    this.ringMatB.color.setRGB(B.r * 1.35 + 0.08, B.g * 1.35 + 0.07, B.b * 1.35 + 0.06);
    this.ringMatA.opacity = 0.28 + 0.12 * Math.sin(t * 2.0) + this.clueHelix * 0.1;
    // halo
    this.halo.material.color.copy(A);
    this.halo.material.opacity = (this.firstPerson ? 0.1 : 0.3) + 0.045 * Math.sin(t * 2.2);
    const hs = 4.15 + 0.2 * Math.sin(t * 1.8) + this.energy * 0.28;
    this.halo.scale.setScalar(hs);
    this.halo2.material.color.copy(B);
    this.halo2.material.opacity = (this.firstPerson ? 0.04 : 0.14) + this.clueHelix * 0.18;
    this.halo2.scale.setScalar(2.8 + this.clueHelix * 1.0 + 0.2 * Math.sin(t * 2.6 + 1.0));
    // light
    _c1.copy(A).lerp(B, 0.3 + 0.25 * this.clueHelix);
    this.light.color.copy(_c1); this.light.intensity = (10 + 5 * this.energy + 11 * this.clueHelix) * (this.firstPerson ? 0.5 : 1);
    // golden clue helix particles
    const vis = this.clueHelix > 0.015 && !this.firstPerson;
    this.helix.visible = vis;
    if (vis) {
      const pos = this.helixPos, alpha = this.helixGeo.attributes.aAlpha.array;
      for (let i = 0; i < this._hN; i++) {
        const u = i / this._hN;
        const ang = u * TAU * 2.1 + t * 1.75 + Math.sin(u * 12.0) * 0.25;
        const r = 1.2 + 0.22 * Math.sin(u * 17.0 + t * 1.3);
        pos[i * 3] = Math.cos(ang) * r;
        pos[i * 3 + 1] = Math.sin(ang * 1.0) * 0.95 + Math.sin(u * 8.0 + t * 1.6) * 0.18;
        pos[i * 3 + 2] = Math.sin(ang * 1.35 + 0.8) * 0.62;
        alpha[i] = this.clueHelix * (0.45 + 0.55 * Math.pow(Math.sin(u * Math.PI + t * 1.2) * 0.5 + 0.5, 1.4));
      }
      this.helixGeo.attributes.position.needsUpdate = true;
      this.helixGeo.attributes.aAlpha.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------------------
// RibbonTrail — camera-facing, persistent ribbon of light
// ---------------------------------------------------------------------------
export class RibbonTrail {
  constructor(parent, { color = 0x58c8ff, maxPoints = 420, width = 0.62, minStep = 0.75 } = {}) {
    this.color = new THREE.Color(color);
    this.maxPoints = maxPoints; this.width = width; this.minStep = minStep;
    this.points = [];
    this.alpha = 0; this.alphaTarget = 0;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(maxPoints * 2 * 3);
    this.uv = new Float32Array(maxPoints * 2 * 2);
    const idx = [];
    for (let i = 0; i < maxPoints - 1; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
    for (let i = 0; i < maxPoints * 2; i++) this.uv[i * 2] = i % 2;
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx); geo.setDrawRange(0, 0);
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: shared.uTime, uColor: { value: this.color }, uAlpha: { value: 0 }, uWidth: { value: width } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        precision highp float; uniform float uTime, uAlpha; uniform vec3 uColor; varying vec2 vUv;
        void main(){
          float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
          float glow = pow(clamp(edge, 0.0, 1.0), 1.7);
          float core = smoothstep(0.55, 1.0, edge);
          float fadeIn = smoothstep(0.0, 0.045, vUv.y);
          float sparks = pow(0.5 + 0.5 * sin(vUv.y * 150.0 - uTime * 5.5 + vUv.x * 4.0), 7.0);
          float fade = fadeIn * (0.42 + 0.58 * vUv.y);
          vec3 col = uColor * (0.8 + sparks * 1.15 + core * 0.45) + vec3(0.28, 0.22, 0.16) * (core * 0.5 + sparks * 0.25);
          col *= 1.12;
          float alpha = glow * fade * uAlpha * (0.62 + 0.28 * sparks) + core * fade * uAlpha * 0.3;
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
    });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false;
    if (parent) parent.add(this.mesh);
  }
  setColor(hex) { this.color.set(hex); }
  setAlphaTarget(a) { this.alphaTarget = a; }
  clear() { this.points.length = 0; this.geo.setDrawRange(0, 0); this.mesh.visible = false; this.alpha = this.alphaTarget; }
  append(pos) {
    const n = this.points.length;
    if (n > 0) {
      const last = this.points[n - 1];
      const dx = pos.x - last.x, dy = pos.y - last.y, dz = pos.z - last.z;
      if (dx * dx + dy * dy + dz * dz < this.minStep * this.minStep) return false;
    }
    this.points.push(pos.clone());
    if (this.points.length > this.maxPoints) this.points.shift();
    return true;
  }
  update(dt, camera) {
    this.alpha = damp(this.alpha, this.alphaTarget, 3.2, dt);
    this.mat.uniforms.uAlpha.value = this.alpha;
    const n = this.points.length;
    if (n < 2 || this.alpha < 0.004) { this.mesh.visible = false; this.geo.setDrawRange(0, 0); return; }
    this.mesh.visible = true;
    const cam = camera.position;
    const pos = this.pos, uv = this.uv, pts = this.points;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const pa = pts[Math.max(0, i - 1)], pb = pts[Math.min(n - 1, i + 1)];
      _v1.set(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z); if (_v1.lengthSq() < 1e-8) _v1.set(1, 0, 0); _v1.normalize();
      _v2.set(cam.x - p.x, cam.y - p.y, cam.z - p.z).normalize();
      _v3.crossVectors(_v1, _v2); if (_v3.lengthSq() < 1e-6) _v3.set(0, 1, 0); _v3.normalize();
      const u = i / (n - 1);
      const w = this.width * (0.6 + 0.4 * u) * (0.85 + 0.15 * Math.sin(i * 1.7));
      const o = i * 6;
      pos[o] = p.x - _v3.x * w; pos[o + 1] = p.y - _v3.y * w; pos[o + 2] = p.z - _v3.z * w;
      pos[o + 3] = p.x + _v3.x * w; pos[o + 4] = p.y + _v3.y * w; pos[o + 5] = p.z + _v3.z * w;
      uv[i * 4 + 1] = u; uv[i * 4 + 3] = u;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.uv.needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
  }
}

// ---------------------------------------------------------------------------
// ClueStream — a smaller golden stream flowing from the previous journey into the orb
// ---------------------------------------------------------------------------
export class ClueStream {
  constructor(parent) {
    this.N = 84;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.N * 3);
    const col = new Float32Array(this.N * 3), size = new Float32Array(this.N), alpha = new Float32Array(this.N);
    this.alpha = alpha;
    const cGold = new THREE.Color(0xffc85f), cLight = new THREE.Color(0xfff0c8), cViolet = new THREE.Color(0xc39bff);
    for (let i = 0; i < this.N; i++) {
      const c = i % 6 === 0 ? cViolet : (i % 3 === 0 ? cLight : cGold);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      size[i] = 0.48 + (i % 5) * 0.095;
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uOpacity: { value: 1 } },
      vertexShader: /* glsl */`
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha; uniform float uOpacity;
        varying vec3 vC; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * 300.0 / max(-mv.z, 1.0), 1.0, 42.0);
          vC = aColor; vA = aAlpha * uOpacity;
        }
      `,
      fragmentShader: `precision highp float; varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); a = a * a; gl_FragColor = vec4(vC * 2.25, a * vA); }`,
    });
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 7; this.points.visible = false;
    if (parent) parent.add(this.points);
    this._right = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
  }
  update(orbPos, tangent, time, intensity) {
    const vis = intensity > 0.015;
    this.points.visible = vis;
    if (!vis) return;
    // build orthonormal frame around the direction of travel
    this._right.crossVectors(tangent, this._up); if (this._right.lengthSq() < 1e-5) this._right.set(1, 0, 0); this._right.normalize();
    const up2 = _v1.crossVectors(this._right, tangent).normalize();
    for (let i = 0; i < this.N; i++) {
      const u = (i / this.N + time * 0.34) % 1; // 0 far behind -> 1 absorbed
      const behind = Math.pow(1 - u, 1.25) * 7.2 + 0.8;
      const ang = i * 2.399 + time * 2.6 + u * 6.0;
      const radius = 0.42 + (1 - u) * 1.35 + 0.12 * Math.sin(i * 1.7 + time * 3.1);
      const cx = Math.cos(ang) * radius, cy = Math.sin(ang) * radius * 0.72;
      this.pos[i * 3] = orbPos.x - tangent.x * behind + this._right.x * cx + up2.x * cy;
      this.pos[i * 3 + 1] = orbPos.y - tangent.y * behind + this._right.y * cx + up2.y * cy;
      this.pos[i * 3 + 2] = orbPos.z - tangent.z * behind + this._right.z * cx + up2.z * cy;
      const a = Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.55) * (0.42 + 0.58 * Math.sin(time * 3.0 + i * 0.9) ** 2);
      this.alpha[i] = Math.min(1, a * intensity * 1.5);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}
