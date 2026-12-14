import { THREE, U, attachU, clamp, lerp, smoothstep, TAU, rng, srgb } from './core.js';
import { createIsland, createPeakCluster, createTerrainMaterial } from './terrain.js';
import { scatterTrees, getTreeMaterial } from './vegetation.js';
import {
  buildRuinsKit, buildStoneRing, buildFloatingStones, buildBridge, buildObeliskStand,
  getStoneMaterial, createRuneMaterial,
} from './ruins.js';
import {
  LakeReflection, createWaterMaterial, createLakeMesh, createRiverMaterial, createRiverMesh, createWaterfall,
} from './water.js';
import { MistCluster } from './fx.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const FLIGHT_POINTS = [
  [42, 348, 365], [18, 326, 120], [-150, 300, -92], [-430, 288, -205], [-700, 322, -122],
  [-855, 388, 68], [-800, 404, 300], [-620, 350, 515], [-385, 310, 640], [-140, 318, 566], [8, 346, 462],
];
export function createFlightCurve() {
  return new THREE.CatmullRomCurve3(FLIGHT_POINTS.map(p => new THREE.Vector3(...p)), true, 'centripetal', 0.5);
}

export const HERO = { cx: 330, cy: 200, cz: -270, R: 250, lakeLocal: { x: 56, z: 44, rx: 80, rz: 56, rot: -0.2, level: 52, outDir: 1.12 } };
export const WATER_Y = HERO.cy + HERO.lakeLocal.level; // 252 world

/* ---------- volcano glow billboard ---------- */
function makeVolcanoGlow(pos, size, seed) {
  const g = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uPos: { value: pos.clone() }, uSize: { value: size }, uSeed: { value: seed }, uFlash: U.uFlash, uFlashColor: U.uFlashColor },
    vertexShader: `
      uniform vec3 uPos; uniform float uSize;
      varying vec2 vUv;
      void main(){
        vUv = uv;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = uPos + right * position.x * uSize + up * position.y * uSize;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv; uniform float uTime; uniform float uSeed; uniform float uFlash; uniform vec3 uFlashColor;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float r = length(p);
        if (r > 1.0) discard;
        float n = sin(uTime * 1.7 + uSeed) * 0.5 + 0.5;
        float core = exp(-r * r * 6.0);
        float halo = exp(-r * 2.6) * (0.6 + 0.25 * n);
        vec3 c = mix(vec3(1.2, 0.16, 0.025), vec3(3.3, 1.05, 0.22), core);
        c = c * (core * 1.1 + halo * 0.42) * (0.75 + 0.25 * n);
        c *= smoothstep(1.0, 0.5, r);
        gl_FragColor = vec4(c, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.layers.set(4); m.renderOrder = 6;
  return m;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.terrainMat = createTerrainMaterial();
    this.islands = [];
    this.islandsByName = {};
    this.floatersUpdate = [];
    this.waterfalls = [];
    this.volcanoes = [];
    this.reflectionHidden = [];
    this.mistPuffs = [];
    this.lowCloudPuffs = [];
    this.stats = { trees: 0, tris: 0 };

    this._buildIslands();
    this._buildHeroRuin();
    this._buildOtherRuins();
    this._buildWater();
    this._buildWaterfalls();
    this._buildFarWorld();
    this._buildMist();
    this._buildAtmosphereExtras();
  }

  _addIsland(def) {
    const isl = createIsland({ ...def, material: this.terrainMat });
    this.scene.add(isl.group);
    this.islands.push(isl); this.islandsByName[isl.name] = isl;
    return isl;
  }

  _buildIslands() {
    // ---- hero island ----
    const h = HERO;
    const hero = this._addIsland({
      name: 'aerie', cx: h.cx, cy: h.cy, cz: h.cz, R: h.R, depth: 215, seed: 12,
      baseH: 64, baseAmp: 14,
      peaks: [
        { x: 150, z: -82, r: 116, h: 238, pw: 1.62 },
        { x: -170, z: -68, r: 104, h: 148, pw: 1.7 },
        { x: -18, z: -182, r: 96, h: 108, pw: 1.8 },
        { x: -182, z: -168, r: 82, h: 75, pw: 1.8 },
        { x: 62, z: -168, r: 70, h: 78, pw: 1.8 },
      ],
      ridgedAmp: 15, detailAmp: 4.6, topRings: 76, topSegs: 156, underRings: 34, underSegs: 96, spires: 6,
      snowAmt: 0.95, snowLine: 0.68,
      lake: { ...h.lakeLocal },
      river: { wHalf: 6.2, lipY: 1.2 },
      flats: [{ x: -90, z: 87, r: 42, h: 88, rough: 0.4 }],
    });
    this.hero = hero;
    this.heroGroup = hero.group;

    // ---- central island ----
    const c = this._addIsland({
      name: 'earthheart', cx: -410, cy: 170, cz: 300, R: 186, depth: 195, seed: 22,
      baseH: 58, baseAmp: 14,
      peaks: [
        { x: 4, z: -8, r: 114, h: 236, pw: 1.55 },
        { x: -84, z: 50, r: 74, h: 112, pw: 1.7 },
        { x: 68, z: -74, r: 80, h: 118, pw: 1.7 },
      ],
      ridgedAmp: 20, detailAmp: 5.0, topRings: 64, topSegs: 124, underRings: 28, underSegs: 80, spires: 6,
      snowAmt: 0.95, snowLine: 0.66,
      flats: [{ x: 64, z: 96, r: 29, h: 62, rough: 0.35 }],
    });
    this.central = c;

    const b = this._addIsland({
      name: 'crown', cx: -885, cy: 282, cz: -322, R: 150, depth: 165, seed: 33,
      baseH: 62, baseAmp: 12,
      peaks: [{ x: -16, z: 8, r: 98, h: 212, pw: 1.5 }, { x: 56, z: -36, r: 56, h: 86, pw: 1.7 }],
      ridgedAmp: 16, detailAmp: 4.2, topRings: 52, topSegs: 104, underRings: 24, underSegs: 72, spires: 5,
      snowAmt: 0.3, snowLine: 0.86,
      flats: [{ x: 54, z: 62, r: 26, h: 64, rough: 0.35 }],
    });
    this.crown = b;

    const d = this._addIsland({
      name: 'twinfangs', cx: 148, cy: 252, cz: 690, R: 120, depth: 128, seed: 44,
      baseH: 48, baseAmp: 10,
      peaks: [{ x: -30, z: -8, r: 64, h: 118, pw: 1.5 }, { x: 33, z: 22, r: 50, h: 84, pw: 1.65 }],
      ridgedAmp: 11, detailAmp: 3.4, topRings: 44, topSegs: 96, underRings: 22, underSegs: 64, spires: 4,
      snowAmt: 0.18,
      flats: [{ x: 2, z: 66, r: 21, h: 49, rough: 0.35 }],
    });
    this.fangs = d;

    const e = this._addIsland({
      name: 'eastwatch', cx: 268, cy: 162, cz: 148, R: 88, depth: 95, seed: 55,
      baseH: 38, baseAmp: 8,
      peaks: [{ x: -10, z: -18, r: 56, h: 68, pw: 1.7 }, { x: 28, z: 22, r: 38, h: 42, pw: 1.8 }],
      ridgedAmp: 8, detailAmp: 2.6, topRings: 38, topSegs: 80, underRings: 18, underSegs: 56, spires: 3,
      flats: [{ x: 8, z: 44, r: 16, h: 38, rough: 0.35 }],
    });
    this.east = e;

    const f = this._addIsland({
      name: 'westspire', cx: -1068, cy: 336, cz: 150, R: 118, depth: 132, seed: 66,
      baseH: 52, baseAmp: 10,
      peaks: [{ x: 12, z: -10, r: 78, h: 155, pw: 1.55 }],
      ridgedAmp: 12, detailAmp: 3.4, topRings: 42, topSegs: 88, underRings: 22, underSegs: 64, spires: 4,
      flats: [{ x: -38, z: 44, r: 20, h: 54, rough: 0.35 }],
    });
    this.west = f;

    const g = this._addIsland({
      name: 'southgate', cx: -678, cy: 184, cz: 822, R: 112, depth: 120, seed: 77,
      baseH: 46, baseAmp: 10,
      peaks: [{ x: -30, z: 18, r: 64, h: 95, pw: 1.6 }, { x: 34, z: -22, r: 52, h: 75, pw: 1.7 }],
      ridgedAmp: 10, detailAmp: 3.2, topRings: 40, topSegs: 84, underRings: 20, underSegs: 60, spires: 3,
      flats: [{ x: 30, z: 44, r: 19, h: 46, rough: 0.35 }],
    });
    this.south = g;

    const hh = this._addIsland({
      name: 'skyfang', cx: 528, cy: 268, cz: 112, R: 64, depth: 78, seed: 88,
      baseH: 30, baseAmp: 7,
      peaks: [{ x: -4, z: 0, r: 42, h: 92, pw: 1.45 }],
      ridgedAmp: 8, detailAmp: 2.2, topRings: 30, topSegs: 64, underRings: 16, underSegs: 48, spires: 3,
      snowAmt: 0.2,
    });

    // ---- small satellite islets / floating rocks ----
    const satellites = [
      { name: 'isle1', cx: 346, cy: 244, cz: 726, R: 32, depth: 46, seed: 111, baseH: 18, baseAmp: 3, peaks: [{ x: 0, z: 0, r: 20, h: 14, pw: 1.8 }], topRings: 24, topSegs: 48, underRings: 14, underSegs: 36, spires: 2 },
      { name: 'isle2', cx: 156, cy: 288, cz: -142, R: 24, depth: 38, seed: 112, baseH: 14, baseAmp: 3, peaks: [{ x: 2, z: 0, r: 16, h: 20, pw: 1.7 }], topRings: 20, topSegs: 40, underRings: 12, underSegs: 32, spires: 2 },
      { name: 'isle3', cx: 548, cy: 296, cz: -402, R: 30, depth: 42, seed: 113, baseH: 16, baseAmp: 3, peaks: [{ x: 0, z: 2, r: 18, h: 30, pw: 1.65 }], topRings: 22, topSegs: 44, underRings: 14, underSegs: 34, spires: 2 },
      { name: 'isle4', cx: -648, cy: 252, cz: 122, R: 22, depth: 34, seed: 114, baseH: 12, baseAmp: 3, peaks: [{ x: 0, z: 0, r: 16, h: 16, pw: 1.7 }], topRings: 20, topSegs: 40, underRings: 12, underSegs: 32, spires: 2 },
      { name: 'isle5', cx: -252, cy: 372, cz: 104, R: 25, depth: 38, seed: 115, baseH: 14, baseAmp: 3, peaks: [{ x: 0, z: 0, r: 16, h: 22, pw: 1.7 }], topRings: 20, topSegs: 40, underRings: 12, underSegs: 32, spires: 2 },
      { name: 'isle6', cx: 12, cy: 232, cz: 582, R: 20, depth: 32, seed: 116, baseH: 13, baseAmp: 2, peaks: [{ x: 1, z: 0, r: 14, h: 18, pw: 1.7 }], topRings: 18, topSegs: 38, underRings: 12, underSegs: 28, spires: 2 },
      { name: 'isle7', cx: -610, cy: 330, cz: -420, R: 21, depth: 34, seed: 117, baseH: 13, baseAmp: 2, peaks: [{ x: 0, z: 1, r: 14, h: 18, pw: 1.7 }], topRings: 18, topSegs: 38, underRings: 12, underSegs: 28, spires: 2 },
      { name: 'umbral', cx: -255, cy: 326, cz: 694, R: 66, depth: 78, seed: 131, baseH: 25, baseAmp: 5, peaks: [{ x: -8, z: 2, r: 42, h: 86, pw: 1.55 }, { x: 20, z: 14, r: 25, h: 38, pw: 1.7 }], ridgedAmp: 8, detailAmp: 2.4, topRings: 34, topSegs: 72, underRings: 20, underSegs: 52, spires: 3, snowAmt: 0.25, flats: [{ x: 16, z: 38, r: 13, h: 27, rough: 0.35 }] },
    ];
    this.satellites = satellites.map(s => this._addIsland(s));

    // ---- scatter forests ----
    scatterTrees(hero, this.scene, { count: 960, mix: [0.46, 0.34, 0.2], pineBias: 0.05, exclude: [{ x: -90, z: 87, r: 66 }, { x: -6, z: 118, r: 16 }] });
    scatterTrees(c, this.scene, { count: 760, mix: [0.42, 0.38, 0.2], pineBias: 0.1, exclude: [{ x: 64, z: 96, r: 44 }] });
    scatterTrees(b, this.scene, { count: 460, mix: [0.32, 0.44, 0.24], pineBias: 0.16, exclude: [{ x: 54, z: 62, r: 40 }] });
    scatterTrees(d, this.scene, { count: 340, mix: [0.46, 0.32, 0.22], pineBias: 0.05, exclude: [{ x: 2, z: 66, r: 34 }] });
    scatterTrees(e, this.scene, { count: 270, mix: [0.5, 0.3, 0.2], exclude: [{ x: 8, z: 44, r: 28 }] });
    scatterTrees(f, this.scene, { count: 300, mix: [0.28, 0.46, 0.26], pineBias: 0.2, exclude: [{ x: -38, z: 44, r: 32 }] });
    scatterTrees(g, this.scene, { count: 270, mix: [0.48, 0.32, 0.2], exclude: [{ x: 30, z: 44, r: 30 }] });
    scatterTrees(hh, this.scene, { count: 105, mix: [0.15, 0.6, 0.25], pineBias: 0.3 });
    for (const s of this.satellites) scatterTrees(s, this.scene, { count: 10 + Math.floor(s.params.R * 0.35), mix: [0.4, 0.32, 0.28], pineBias: 0.1, exclude: [] });

    let total = 0;
    for (const isl of this.islands) total += isl.treeCount || 0;
    this.stats.trees = total;
  }

  _buildHeroRuin() {
    const h = HERO, isl = this.hero, p = isl.params;
    // wrapper sits on the flattened plateau at local (-108,-78), h=86
    const wrap = new THREE.Group();
    wrap.position.set(p.cx - 90, p.cy + 88.0, p.cz + 87);
    wrap.rotation.y = 0.10;
    this.scene.add(wrap);
    const scale = 1.72;
    const kit = buildRuinsKit({ seed: 101, scale, variant: 'temple' });
    wrap.add(kit);
    // the sky gate
    const gate = buildStoneRing({ radius: 16, thickness: 3.0, depth: 2.8, gap: [0.58, 1.03], segments: 32, seed: 5 });
    gate.scale.setScalar(scale);
    gate.position.set(0, 31.4, -3.4 * scale);
    kit.add(gate);
    const stones = buildFloatingStones({ ringRadius: 16, seed: 7, count: 7 });
    gate.add(stones);
    this.floatersUpdate.push((t) => stones.userData.update(t));
    this.heroRuin = wrap; this.heroGate = gate; this.heroStones = stones;

    // ---- hide island body & trees during planar reflection pass ----
    this.reflectionHidden.push(this.hero.topMesh, this.hero.underMesh, ...this.hero.spires);
    if (this.hero.treeMeshes) this.reflectionHidden.push(...this.hero.treeMeshes);
  }

  _buildOtherRuins() {
    // helper to place a ruin kit on a flat spot
    const place = (isl, flatLocal, level, variant, scale, seed, rotY = 0, withGate = 0) => {
      const p = isl.params;
      const wrap = new THREE.Group();
      wrap.position.set(p.cx + flatLocal[0], p.cy + level, p.cz + flatLocal[1]);
      wrap.rotation.y = rotY;
      this.scene.add(wrap);
      const kit = buildRuinsKit({ seed, scale, variant });
      wrap.add(kit);
      if (withGate) {
        const gate = buildStoneRing({ radius: withGate, thickness: Math.max(2.0, withGate * 0.18), depth: Math.max(2.1, withGate * 0.2), gap: [0.55, 1.05], segments: 26, seed: seed + 3 });
        gate.scale.setScalar(scale);
        gate.position.set(0, (4.7 + (withGate + 0.4) * scale + 8.5) / 1.0, -2.2 * scale);
        // adjust so ring bottom rests on plinth: plinth top ~ 2.75*scale; ring base bottom offset ~ -(r+0.4)*scale
        gate.position.y = 2.75 * scale + (withGate + 0.5) * scale;
        kit.add(gate);
        const st = buildFloatingStones({ ringRadius: withGate, seed: seed + 5, count: 5 });
        gate.add(st); this.floatersUpdate.push((t) => st.userData.update(t));
      }
      wrap.updateMatrixWorld(true);
      return wrap;
    };
    // central island: shrine + broken gate
    this.centralRuin = place(this.central, [64, 96], 62, 'spire', 1.38, 203, 0.7, 11);
    // crown island
    this.crownRuin = place(this.crown, [54, 62], 64, 'spire', 1.15, 211, -0.5);
    // twin fangs: aqueduct arch ruin
    this.fangsRuin = place(this.fangs, [2, 66], 49, 'arch', 0.72, 223, 0.1);
    // east watch
    this.eastRuin = place(this.east, [8, 44], 38, 'arch', 0.5, 229, 1.3);
    // west spire
    this.westRuin = place(this.west, [-38, 44], 54, 'spire', 0.95, 233, 0.5);
    // south gate
    this.southRuin = place(this.south, [30, 44], 46, 'arch', 0.62, 239, -0.6);

    // twin fangs bridge toward the satellite islet
    const d = this.fangs.params;
    const bridge = buildBridge({ length: 58, width: 4.8, archSpan: 9.5, seed: 311, gapFrac: [0.5, 0.72] });
    const bx = d.cx + 128, bz = d.cz + 46, by = d.cy + 44;
    bridge.position.set(bx, by, bz);
    bridge.rotation.y = -0.2; bridge.rotation.z = 0.02;
    this.scene.add(bridge);
    this.fangsBridge = bridge;

    // umbral crown: slender arch ruin & hanging falls
    this.umbralRuin = place(this.satellites[this.satellites.length - 1], [16, 38], 27, 'arch', 0.42, 251, -0.3);

    // standalone obelisk on east watch
    const ob = buildObeliskStand({ height: 13, seed: 401 });
    const ep = this.east.params;
    const eg = new THREE.Group(); eg.position.set(ep.cx - 34, ep.cy + 28, ep.cz + 12); eg.rotation.y = 0.4; eg.add(ob); this.scene.add(eg);
  }

  _buildWater() {
    this.lakeRefl = new LakeReflection(WATER_Y, 768, 448);
    this.waterMat = createWaterMaterial(this.lakeRefl);
    const h = HERO, Rl = this.hero.water.lake;
    const lx = h.cx + Rl.x, lz = h.cz + Rl.z;
    const lake = createLakeMesh({ cx: lx, waterY: WATER_Y, cz: lz, rx: Rl.rx, rz: Rl.rz, rot: Rl.rot, seed: 9, material: this.waterMat });
    this.scene.add(lake); this.lakeMesh = lake;
    // inlet location in lake uv (approximate for foam): angle of river start relative to lake space
    this.waterMat.uniforms.uStir.value = (Math.atan2(Rl.outDir ? Math.sin(Rl.outDir) : 0.8, Rl.outDir ? Math.cos(Rl.outDir) : 0.6) / TAU + 0.5) % 1.0;

    // river ribbon
    const p = this.hero.params;
    const pts = Rl.riverPts, n = pts.length;
    const waterYs = [], halfWidths = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      waterYs.push(lerp(Rl.level, p.river.lipY, smoothstep(0, 1, t)) + 0.25);
      halfWidths.push(p.river.wHalf * (1.12 + 0.62 * Math.pow(t, 1.4)));
    }
    const riverMat = createRiverMaterial(17.3);
    const river = createRiverMesh({ pts, cx: p.cx, cy: p.cy, cz: p.cz, waterYs, halfWidths, material: riverMat, seed: 17 });
    this.scene.add(river); this.riverMesh = river;
    this.reflectionHidden.push(river);

    // store lip + dir for waterfall
    const lipL = Rl.lip, lipW = V(p.cx + lipL.x - lipL.dir[0] * 3.5, p.cy + p.river.lipY - 0.6, p.cz + lipL.z - lipL.dir[1] * 3.5);
    this.heroLip = { pos: lipW, dir: V(lipL.dir[0], 0, lipL.dir[1]).normalize() };
  }

  _buildWaterfalls() {
    const addFall = (lip, dir, width, length, seed, drift, mist = true) => {
      const g = createWaterfall({ lip, dir, width, length, drift, seed, layers: 3 });
      this.scene.add(g);
      const d = dir.clone().normalize();
      const bottom = lip.clone().addScaledVector(d, drift * 0.95).add(V(0, -length, 0));
      this.waterfalls.push({ group: g, lip, bottom, dir: d, width, seed });
      if (mist) {
        const rnd = rng(seed * 193 + 7);
        const puffs = [];
        for (let i = 0; i < 26; i++) {
          const s = rnd();
          const x = bottom.x + d.x * (6 + s * 22) + (rnd() - 0.5) * (28 + s * 30);
          const z = bottom.z + d.z * (6 + s * 22) + (rnd() - 0.5) * (28 + s * 30);
          const y = bottom.y - 6 + s * 36 + (rnd() - 0.5) * 12;
          puffs.push({ x, y, z, size: 18 + rnd() * 26 + s * 18, alpha: 0.34 + rnd() * 0.18 });
        }
        for (let i = 0; i < 12; i++) {
          const s = rnd();
          puffs.push({ x: lip.x + d.x * (3 + s * 14) + (rnd() - 0.5) * 15, y: lip.y - 5 - s * 18, z: lip.z + d.z * (3 + s * 14) + (rnd() - 0.5) * 15, size: 10 + rnd() * 15, alpha: 0.2 + rnd() * 0.15 });
        }
        const mc = new MistCluster({ puffs, seed: seed * 1.7, brightness: 0.95, tint: [0.92, 0.97, 1.0], opacity: 0.5 });
        this.scene.add(mc.mesh); this.mistClusters = this.mistClusters || []; this.mistClusters.push(mc);
      }
    };
    // hero main fall
    this.heroFallLength = Math.max(140, this.heroLip.pos.y - 26);
    addFall(this.heroLip.pos, this.heroLip.dir, 11.5, this.heroFallLength, 31, 26);
    this.heroFallInfo = { lip: this.heroLip.pos.clone(), dir: this.heroLip.dir.clone(), length: this.heroFallLength };

    // central island falls (from cliff sides)
    const edgeFall = (isl, angle, width, seed, drift = 10) => {
      const p = isl.params, rb = isl.Rb(angle);
      const lx = Math.cos(angle) * rb * 0.985, lz = Math.sin(angle) * rb * 0.985;
      const lip = V(p.cx + lx, p.cy - 1.0, p.cz + lz);
      const dir = V(Math.cos(angle), 0, Math.sin(angle)).normalize();
      const len = Math.max(90, lip.y - 20);
      addFall(lip, dir, width, len, seed, drift);
      return { lip, dir, len };
    };
    edgeFall(this.central, 0.25, 4.6, 41, 13);
    edgeFall(this.central, 2.15, 3.8, 42, 11);
    edgeFall(this.crown, 0.72, 4.2, 43, 11);
    edgeFall(this.south, 0.4, 3.4, 44, 9);
    edgeFall(this.west, 1.2, 3.6, 45, 10);
    edgeFall(this.satellites[this.satellites.length - 1], 0.8, 3.2, 46, 9);
  }

  _buildFarWorld() {
    const peaks = [
      { cx: 2460, cz: -560, R: 560, height: 760, baseY: -120, seed: 101, snow: 0.85, peaks: 5 },
      { cx: -1480, cz: 2300, R: 540, height: 720, baseY: -120, seed: 103, snow: 0.6, peaks: 4 },
      { cx: 680, cz: 2920, R: 580, height: 690, baseY: -120, seed: 104, snow: 0.62, peaks: 5 },
      { cx: -300, cz: -2950, R: 660, height: 880, baseY: -120, seed: 105, snow: 0.9, peaks: 6 },
      { cx: -2760, cz: -860, R: 600, height: 860, baseY: -120, seed: 106, snow: 0.85, peaks: 5 },
      { cx: 1000, cz: -2750, R: 560, height: 740, baseY: -120, seed: 107, snow: 0.8, peaks: 5 },
      { cx: 2960, cz: 1780, R: 620, height: 740, baseY: -120, seed: 108, snow: 0.7, peaks: 5 },
      { cx: -3360, cz: 320, R: 580, height: 850, baseY: -120, seed: 109, snow: 0.76, peaks: 5 },
      { cx: 1560, cz: 3250, R: 580, height: 680, baseY: -120, seed: 110, snow: 0.6, peaks: 4 },
      { cx: 1280, cz: -4450, R: 800, height: 1120, baseY: -120, seed: 111, snow: 0.95, peaks: 6 },
      { cx: -1400, cz: -3850, R: 720, height: 1040, baseY: -120, seed: 112, snow: 0.9, peaks: 6 },
    ];
    this.farGroup = new THREE.Group(); this.scene.add(this.farGroup);
    const peakMat = this.terrainMat;
    for (const pk of peaks) {
      const m = createPeakCluster({ ...pk, material: peakMat, rings: 34, segs: 60 });
      this.farGroup.add(m);
    }
    // volcanoes
    const volcDefs = [
      { cx: 1720, cz: -1850, R: 740, height: 1120, baseY: -120, seed: 31, volcano: true, peaks: 5, rings: 40, segs: 72, glowSize: 170 },
      { cx: -1980, cz: -1900, R: 680, height: 980, baseY: -120, seed: 47, volcano: true, peaks: 4, rings: 36, segs: 64, glowSize: 140 },
    ];
    for (const vd of volcDefs) {
      const m = createPeakCluster({ ...vd, material: peakMat });
      this.farGroup.add(m);
      const top = m.userData.topY;
      const glowPos = V(m.userData.craterX, top - 6, m.userData.craterZ);
      const glow = makeVolcanoGlow(glowPos, vd.glowSize, vd.seed);
      this.scene.add(glow);
      this.volcanoes.push({ mesh: m, glowPos, topY: top, cx: vd.cx, cz: vd.cz, R: vd.R, height: vd.height, glow });
      // ash & smoke plume
      const rnd = rng(vd.seed * 811 + 2);
      const puffs = [];
      for (let i = 0; i < 22; i++) {
        const f = i / 21;
        puffs.push({
          x: glowPos.x + f * 220 + Math.sin(i * 1.7) * 40 + (rnd() - 0.5) * 90,
          y: glowPos.y + 22 + f * 560 + (rnd() - 0.5) * 40,
          z: glowPos.z + f * 110 + Math.cos(i * 1.3) * 40 + (rnd() - 0.5) * 90,
          size: 55 + f * 150 + rnd() * 45, alpha: (0.42 - f * 0.18) * (0.8 + rnd() * 0.4),
        });
      }
      // warm glowing lower puffs
      for (let i = 0; i < 5; i++) puffs.push({ x: glowPos.x + (rnd() - 0.5) * 60, y: glowPos.y + 16 + i * 16, z: glowPos.z + (rnd() - 0.5) * 60, size: 38 + i * 8, alpha: 0.42 });
      const pl = new MistCluster({ puffs, seed: vd.seed * 2.3, brightness: 0.62, tint: [0.52, 0.43, 0.46], opacity: 0.45 });
      // give the shared mist shader a warmer lower glow via per-mesh uniform? keep subtle
      this.scene.add(pl.mesh); (this.farMists = this.farMists || []).push(pl);
    }
  }

  _buildMist() {
    // volumetric low cloud puffs hugging the floating island undersides
    const rnd = rng(8841);
    const puffs = [];
    const addBank = (isl, count, sizeMul = 1.0) => {
      const p = isl.params;
      for (let i = 0; i < count; i++) {
        const th = rnd() * TAU, rr = p.R * (0.45 + rnd() * 0.7);
        const islL = rnd();
        puffs.push({
          x: p.cx + Math.cos(th) * rr, y: p.cy - 28 - islL * p.depth * 0.9, z: p.cz + Math.sin(th) * rr,
          size: p.R * (0.22 + rnd() * 0.22) * sizeMul, alpha: 0.26 + rnd() * 0.16,
        });
      }
    };
    addBank(this.hero, 26, 1.0); addBank(this.central, 20, 1.0); addBank(this.crown, 14, 1.0);
    addBank(this.fangs, 10, 0.9); addBank(this.east, 9, 0.9); addBank(this.west, 12, 1.0); addBank(this.south, 10, 0.95);
    // a few very large distant cloud forms between islands
    const spots = [[420, 60, -520, 150], [-720, 70, 480, 140], [120, 50, 320, 135], [-180, 60, -80, 130], [760, 100, 120, 170], [-980, 90, 620, 170], [-540, 40, -680, 160], [200, 30, 820, 140]];
    for (const [x, y, z, s] of spots) for (let k = 0; k < 3; k++) puffs.push({ x: x + (rnd() - 0.5) * s, y: y + rnd() * 30, z: z + (rnd() - 0.5) * s, size: s * (0.42 + rnd() * 0.3), alpha: 0.22 + rnd() * 0.12 });
    const bank = new MistCluster({ puffs, seed: 91, brightness: 0.72, tint: [0.94, 0.95, 1.0], opacity: 0.4 });
    this.scene.add(bank.mesh); this.lowCloudCluster = bank;
  }

  _buildAtmosphereExtras() {
    // sparkle rings / floating dust near the hero gate
    // (atmosphere motes are global in FX; here we add warm braziers glow sprites around the temple)
    const puffs = [];
    const rnd = rng(4411);
    // warm ember glow clusters at the temple plinth corners (magical flames)
    const wrap = this.heroRuin;
    const glowMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uColor: { value: new THREE.Color(3.6, 1.5, 0.38) } },
      vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 wp = modelMatrix*vec4(position,1.0); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
      fragmentShader: `precision highp float; varying vec2 vUv; varying vec3 vW; uniform float uTime; uniform vec3 uColor;
        void main(){ vec2 p=vUv*2.0-1.0; float r=length(p); if(r>1.0) discard; float f=0.65+0.35*sin(uTime*13.0+vW.x*2.0+sin(uTime*7.0+vW.z)*2.0); float glow=exp(-r*r*4.2)*f + exp(-r*2.0)*0.25*f; gl_FragColor=vec4(uColor*glow*(0.5+0.5*f),1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    // 4 small standing flame orbs on poles around the plaza (point-sprite glows using mesh planes facing camera would need billboard; reuse Points)
    const positions = [new THREE.Vector3(-25, 14.5, 4), new THREE.Vector3(25, 14.5, 4), new THREE.Vector3(-24, 14.5, -18), new THREE.Vector3(24, 14.5, -18)];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions.flatMap(p => [p.x * 1.72 / 1.2, p.y, p.z]), 3));
    // billboard points via PointsMaterial? Use custom Points with point size; local positions already in kit unscaled-ish
    const pg = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uScale: { value: 900 } },
      vertexShader: `uniform float uScale; varying float vD; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vec4 mv=viewMatrix*wp; gl_Position=projectionMatrix*mv; vD=-mv.z; gl_PointSize=clamp(16.0*uScale/max(vD,1.0), 18.0, 190.0); }`,
      fragmentShader: `precision highp float; varying float vD; uniform float uTime; void main(){ vec2 p=gl_PointCoord*2.0-1.0; float r=length(p); if(r>1.0) discard; float f=0.62+0.38*sin(uTime*12.0+p.y*4.0); float g=exp(-r*r*5.0)*f*2.2+exp(-r*2.5)*0.35; vec3 c=mix(vec3(3.8,0.75,0.12), vec3(9.0,4.2,1.0), exp(-r*r*9.0)); gl_FragColor=vec4(c*g,1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    pg.position.set(0, 1.0, 0); pg.frustumCulled = false; pg.layers.set(4);
    // braziers disabled (kept for reference): wrap.add(pg);
    this.braziers = pg;
  }

  adjustCamera(pos) {
    // keep cinematic cameras out of the floating islands (above their tops or outside their rims)
    for (const isl of this.islands) {
      const p = isl.params;
      const dx = pos.x - p.cx, dz = pos.z - p.cz;
      const d = Math.hypot(dx, dz);
      if (d > p.R * 1.25) continue;
      const th = Math.atan2(dz, dx), rb = isl.Rb(th);
      if (d > rb * 1.02) continue;
      const top = p.cy + isl.sampleTop(dx, dz).h;
      if (pos.y < top + 9) {
        pos.y = top + 9;
      }
    }
    return pos;
  }

  clearCameraY(pos) {
    // keep cinematic cameras from clipping through the big floating islands
    let y = pos.y;
    for (const isl of this.islands) {
      const p = isl.params;
      const dx = pos.x - p.cx, dz = pos.z - p.cz;
      const d = Math.hypot(dx, dz);
      if (d > p.R * 1.22) continue;
      const th = Math.atan2(dz, dx);
      if (d > isl.Rb(th) * 0.99) continue;
      const top = p.cy + isl.sampleTop(dx, dz).h;
      const bottom = p.cy - p.depth * 0.92;
      if (y < top + 7 && y > bottom - 10) y = top + 7;
    }
    return y;
  }

  setProjection(height, camera, scale = 1) {
    const ps = height * 0.5 * camera.projectionMatrix.elements[5];
    if (this.braziers) this.braziers.material.uniforms.uScale.value = ps * 1.6;
  }

  update(dt) {
    const t = U.uTime.value;
    for (const f of this.floatersUpdate) f(t);
  }
}
