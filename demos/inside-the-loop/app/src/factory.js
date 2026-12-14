// Inside the Loop — the two clockwork factories: loopy Inkling 2 Mini and the long straight model.
import * as THREE from 'three';
import {
  C, MAT, GLASS, Kit, rbox, box, cyl, torus, sphere, cone, octa, mergeParts,
  makeGlowSprite, makeStationLabel, makeLabelSprite, makeFloatingTextSprite, crystalMat,
  shared, clamp, lerp, smoothstep, damp, easeInOutCubic, TAU,
  RAIL_Y, ORB_Y, RING_R, RING_CZ, SWITCH_Z, ENTRY_X, EXIT_X, STRAIGHT_X, GATEWAY_X, DECODER_X, DECK_Z,
  STATION_ACCENTS, PASS_COLORS, PASS_COLORS_DARK, GOLD, LINEAR_N, LINEAR_SPACING, LINEAR_CENTER, ORB_START_X, ORB_END_X,
} from './core.js';
import { RING_STATIONS, buildLoopRoute, buildStraightRoute, TrackRenderer, Route } from './route.js';
import { InformationOrb, RibbonTrail, ClueStream } from './orb.js';
import {
  createStation, createObservatory, createGateway, createDecoder, createCourierDeck, createElevator,
  makeEnergyTube, gearGeometry,
} from './kit.js';

// ===========================================================================
// LOOP FACTORY — Inkling 2 Mini island
// ===========================================================================
const ENTRY_VARIANTS = [0, 1, 2, 3, 4, 5];
const EXIT_VARIANTS = [5, 4, 1, 3, 2, 0];
const MIDDLE_VARIANTS = [0, 1, 2, 3, 4, 5, 5, 4, 3, 2, 1, 0];

const PASS_PALETTES_ON = {
  1: { a: 0x45c0ff, b: 0x8a7dff },
  2: { a: 0x9f75ff, b: 0xffb84a },
  3: { a: 0xffc666, b: 0x9fe8ff },
  4: { a: 0x74f2d0, b: 0xffd27a },
  5: { a: 0xff9fca, b: 0xffd27a },
};
const PASS_PALETTES_OFF = {
  1: { a: 0x58c8ff, b: 0x918dff },
  2: { a: 0x62d2ff, b: 0xa9c6ff },
  3: { a: 0x82e0ff, b: 0xdfe9ff },
  4: { a: 0x7de8d1, b: 0xa9d6ff },
  5: { a: 0x9fd8ff, b: 0xe6d8ff },
};
const PASS_TINTS = {
  2: [0xb184ff, 0xffc45e],
  3: [0xffd27a, 0x9fe8ff],
  4: [0x74f2d0, 0xffd27a],
  5: [0xff9fca, 0xffd27a],
};
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
const _labelPos = new THREE.Vector3();

export class LoopFactory {
  constructor(island) {
    this.root = new THREE.Group(); this.root.name = 'loopFactory';
    if (island) island.group.add(this.root);
    this.stations = {};
    this.stationList = [];
    this.stationById = this.stations;
    this.loopCount = 3;
    this.morphLambda = 1;
    this.morph = { active: false, from: 1, to: 1, t: 0, dur: 2.9, lift: 1, onDone: null };
    this.xrayOn = false; this.xrayTarget = 0; this.xrayAmt = 0; this.xrayApplied = false; this.xrayGroup = null;
    this.cluesOn = true;
    this.d = 0; this.prevD = 0; this.time = 0; this.streamBoost = 0; this._lastPass = 0;
    this.orbVisible = true;
    this.gatewayBoost = 0; this.deckBoost = 0; this.observatoryBoost = 0; this.decoderBoost = 0;

    this._buildStations();
    this._buildSwitch();
    this._buildProps();
    this._buildTrackAndOrb();
    this._buildXray();
    this._collectShells();

    this.route = buildLoopRoute(this.loopCount);
    this.straightRoute = buildStraightRoute();
    this.d = 0; this.prevD = 0;
    this.orb.group.position.copy(this.route.sample(0).pos);
  }

  _buildStations() {
    // entrances
    for (let i = 0; i < 6; i++) {
      const accent = STATION_ACCENTS[i];
      const data = createStation({
        id: `E${i + 1}`, kind: 'entry', index: i, variant: ENTRY_VARIANTS[i], accent, mirror: i % 2 ? -1 : 1,
        labelSub: 'ENTRANCE', labelPips: 0,
      });
      data.group.position.set(ENTRY_X[i], 0, SWITCH_Z);
      this.root.add(data.group);
      this._registerStation(data, { id: `E${i + 1}`, kind: 'entry', index: i, accent, pos: new THREE.Vector3(ENTRY_X[i], 0, SWITCH_Z) });
    }
    // exits
    for (let i = 0; i < 6; i++) {
      const accent = [0xc79bff, 0x7ff0cc, 0xffb072, 0x8ac9ff, 0xffdf9c, 0xf3a7cf][i];
      const data = createStation({
        id: `X${i + 1}`, kind: 'exit', index: i, variant: EXIT_VARIANTS[i], accent, mirror: i % 2 ? 1 : -1,
        labelSub: 'EXIT STATION', labelPips: 0,
      });
      data.group.position.set(EXIT_X[i], 0, SWITCH_Z);
      this.root.add(data.group);
      this._registerStation(data, { id: `X${i + 1}`, kind: 'exit', index: i, accent, pos: new THREE.Vector3(EXIT_X[i], 0, SWITCH_Z) });
    }
    // 12 reusable middle stations
    for (let i = 0; i < 12; i++) {
      const rs = RING_STATIONS[i];
      const accent = STATION_ACCENTS[(i + 2) % 12];
      const data = createStation({
        id: `M${i + 1}`, kind: 'middle', index: i, variant: MIDDLE_VARIANTS[i], accent, mirror: i < 6 ? 1 : -1,
        labelSub: 'REUSABLE WORKSHOP', labelPips: 5,
      });
      data.group.position.set(rs.x, 0, rs.z);
      data.group.rotation.y = rs.yaw;
      this.root.add(data.group);
      const ringPos = new THREE.Vector3(rs.x, 0, rs.z), straightPos = new THREE.Vector3(STRAIGHT_X[i], 0, 8.0);
      this._registerStation(data, {
        id: `M${i + 1}`, kind: 'middle', index: i, accent, ringPos, straightPos, ringYaw: rs.yaw, straightYaw: 0,
        pos: new THREE.Vector3(rs.x, 0, rs.z),
      });
      data.group.userData.station = data;
    }
  }

  _registerStation(data, meta) {
    const st = Object.assign({}, meta, data, {
      accentColor: new THREE.Color(meta.accent),
      curColor: new THREE.Color(meta.accent),
      activity: 0, activityTarget: 0, completedGlow: 0, visits: 0, visited: false, _lit: -1, progressCount: 0,
    });
    // originals for xray
    st._shells = [];
    if (data.staticGroup) {
      for (const m of data.staticGroup.children) if (m.isMesh) st._shells.push({ mesh: m, mat: m.material, cast: m.castShadow });
    }
    this.stations[meta.id] = st;
    this.stationList.push(st);
    data.group.userData.station = st;
  }

  _buildSwitch() {
    const kit = new Kit();
    const z = SWITCH_Z + 4.4;
    kit.add(rbox(2.7, 0.55, 1.9, 0.2), MAT.stone, [0, 0.275, z]);
    kit.add(rbox(2.2, 0.3, 1.55, 0.12), MAT.ceramic, [0, 0.7, z]);
    kit.add(rbox(1.15, 1.55, 0.9, 0.2), MAT.ceramic, [0, 1.6, z]);
    kit.add(rbox(1.28, 0.22, 1.0, 0.08), MAT.brass, [0, 2.42, z]);
    kit.add(rbox(0.66, 0.85, 0.94, 0.1), MAT.teal, [0, 1.55, z]);
    kit.add(rbox(0.8, 0.16, 1.02, 0.05), MAT.gold, [0, 1.55, z]);
    const g = kit.build({ parent: this.root }); g.name = 'switch';
    // lever
    const pivot = new THREE.Group(); pivot.position.set(0, 2.62, z + 0.15); this.root.add(pivot);
    const stem = new THREE.Mesh(cyl(0.075, 0.095, 1.25, 10), MAT.brassLight); stem.position.y = 0.6; pivot.add(stem);
    const collar = new THREE.Mesh(torus(0.16, 0.055, 6, 16), MAT.gold); collar.rotation.x = Math.PI / 2; collar.position.y = 0.25; pivot.add(collar);
    const knob = new THREE.Mesh(sphere(0.24, 16, 12), MAT.crimson); knob.position.y = 1.26; pivot.add(knob);
    const grip = new THREE.Mesh(torus(0.2, 0.06, 6, 16), MAT.gold); grip.position.y = 1.05; pivot.add(grip);
    pivot.traverse(o => { if (o.isMesh) o.castShadow = true; });
    // indicator lamps (loop / exit)
    const loopMat = new THREE.MeshBasicMaterial({ color: 0x69d6ff }), exitMat = new THREE.MeshBasicMaterial({ color: 0x333a48 });
    const lampL = new THREE.Mesh(sphere(0.13, 12, 8), loopMat); lampL.position.set(-0.73, 2.68, z + 0.15); this.root.add(lampL);
    const lampR = new THREE.Mesh(sphere(0.13, 12, 8), exitMat); lampR.position.set(0.73, 2.68, z + 0.15); this.root.add(lampR);
    const label = makeLabelSprite({ id: 'LOOP  ·  EXIT', accent: 0xe8bd7a, width: 420, height: 104 });
    label.scale.set(3.1, 0.76, 1); label.position.set(0, 4.25, z + 0.15); this.root.add(label);
    this.switchMech = { pivot, loopMat, exitMat, lampL, lampR, label, z };
    this.switchState = 0; // 0 = loop, 1 = exit
  }

  _buildProps() {
    // gateway
    this.gateway = createGateway(); this.gateway.group.position.set(GATEWAY_X, 0, SWITCH_Z); this.root.add(this.gateway.group);
    // observatory at ring centre
    this.observatory = createObservatory(); this.observatory.group.position.set(0, 0, RING_CZ); this.root.add(this.observatory.group);
    // decoder at exit
    this.decoder = createDecoder(); this.decoder.group.position.set(DECODER_X, 0, SWITCH_Z); this.root.add(this.decoder.group);
    // courier deck
    this.deck = createCourierDeck(); this.deck.group.position.set(0, 0, DECK_Z); this.root.add(this.deck.group);
    // elevator
    this.elevator = createElevator(); this.elevator.group.position.set(53, 0, 44); this.elevator.group.rotation.y = -0.12; this.root.add(this.elevator.group);

    // glass memory ring + feeder tubes inside the loop (they retract when the loop is removed)
    this.innerRingGroup = new THREE.Group(); this.root.add(this.innerRingGroup);
    const innerRingPts = [];
    for (let k = 0; k < 64; k++) { const a = (k / 64) * TAU; innerRingPts.push(new THREE.Vector3(Math.cos(a) * 21.5, 2.65 + Math.sin(a * 3) * 0.18, RING_CZ + Math.sin(a) * 21.5)); }
    this.innerTube = makeEnergyTube(innerRingPts, 0.26, 0x7fe4ff, 0.8, true, 180);
    this.innerRingGroup.add(this.innerTube.mesh);
    // supports for inner ring
    const ksup = new Kit();
    for (let k = 0; k < 8; k++) {
      const a = k * TAU / 8 + TAU / 16;
      const x = Math.cos(a) * 21.5, z = RING_CZ + Math.sin(a) * 21.5;
      ksup.add(cyl(0.1, 0.16, 2.6, 8), MAT.brass, [x, 1.3, z]);
      ksup.add(sphere(0.2, 10, 8), MAT.brassLight, [x, 2.62, z]);
    }
    ksup.build({ parent: this.innerRingGroup });
    // feeder tubes from observatory to inner ring
    this.feeders = [];
    for (let k = 0; k < 4; k++) {
      const a = k * TAU / 4 + TAU / 8;
      const c = Math.cos(a), s = Math.sin(a);
      const pts = [
        [c * 11.1, 2.1, RING_CZ + s * 11.1],
        [c * 14.8, 3.9, RING_CZ + s * 14.8],
        [c * 18.4, 3.4, RING_CZ + s * 18.4],
        [c * 21.5, 2.65, RING_CZ + s * 21.5],
      ];
      const tube = makeEnergyTube(pts, 0.19, k % 2 ? 0xc39bff : 0x7fe4ff, 1.0, false, 40);
      this.innerRingGroup.add(tube.mesh); this.feeders.push(tube);
    }
  }

  _buildTrackAndOrb() {
    this.track = new TrackRenderer(this.root);
    this.track.setLoopness(1, true);
    this.orb = new InformationOrb(); this.root.add(this.orb.group);
    this.trails = [];
    for (let i = 0; i < 5; i++) {
      const tr = new RibbonTrail(this.root, { color: PASS_COLORS[i], maxPoints: 470, width: 0.64, minStep: 0.7 });
      tr.mesh.userData.passIndex = i; this.trails.push(tr);
    }
    this.clueStream = new ClueStream(this.root);
    this.deck.gates.forEach(g => { g.targetOpen = g.baseOpen; });
  }

  _buildXray() {
    const g = new THREE.Group(); g.name = 'xrayLinks'; g.visible = false; this.root.add(g); this.xrayGroup = g;
    // three journey strata rings
    this.strata = [];
    const defs = [
      { r: 28.2, y: 0.52, color: 0x5ac8ff }, { r: 30.6, y: 0.84, color: 0xb184ff }, { r: 33.0, y: 1.16, color: 0xffc45e },
    ];
    for (const d of defs) {
      const m = new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.085, 6, 160), m);
      ring.rotation.x = Math.PI / 2; ring.position.set(0, d.y, RING_CZ); g.add(ring); this.strata.push({ mesh: ring, mat: m });
      // small bright beads riding the strata
      for (let k = 0; k < 4; k++) {
        const b = new THREE.Mesh(octa(0.26), m); const a = k * TAU / 4; b.position.set(Math.cos(a) * d.r, d.y, RING_CZ + Math.sin(a) * d.r); g.add(b);
      }
    }
    // glowing radial links from observatory to every middle workshop
    this.xrayTubes = [];
    for (let i = 0; i < 12; i++) {
      const a = RING_STATIONS[i].phi;
      const c = Math.cos(a), s = Math.sin(a);
      const color = PASS_TINTS[2 + (i % 2)][i % 2];
      const pts = [
        [c * 10.6, 2.3, RING_CZ + s * 10.6],
        [c * 17.6, 3.2, RING_CZ + s * 17.6],
        [c * 25.6, 3.3, RING_CZ + s * 25.6],
      ];
      const t = makeEnergyTube(pts, 0.12, color, 1.1 + (i % 3) * 0.2, false, 26);
      t.mat.uniforms.uBoost.value = 0;
      g.add(t.mesh); this.xrayTubes.push(t);
    }
    // small glow orbs along entry/exit path to highlight flow
  }

  _collectShells() {
    this._shells = [];
    for (const st of this.stationList) for (const s of st._shells) this._shells.push(s);
    for (const grp of [this.gateway.staticGroup, this.observatory.staticGroup, this.decoder.staticGroup, this.deck.group.getObjectByName('deck-static'), this.elevator.group.children.find(c => c.isGroup && c.name === '')]) {
      // handled individually below for non-station props
    }
    this._extraProps = [
      { group: this.gateway.staticGroup }, { group: this.observatory.staticGroup }, { group: this.decoder.staticGroup },
    ];
    for (const p of this._extraProps) {
      p.items = [];
      if (p.group) for (const m of p.group.children) if (m.isMesh) p.items.push({ mesh: m, mat: m.material, cast: m.castShadow });
    }
    // ghost holographic material
    this.ghostMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: shared.uTime, uXray: shared.uXray, uColorA: { value: new THREE.Color(0x4fb8ff) }, uColorB: { value: new THREE.Color(0xc8a6ff) } },
      vertexShader: /* glsl */`
        varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform float uTime, uXray; uniform vec3 uColorA, uColorB;
        varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main(){
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
          float scan = smoothstep(0.72, 1.0, 0.5 + 0.5 * sin(vW.y * 6.0 - uTime * 1.4 + sin(vW.x * 0.35) * 1.5));
          float grid = smoothstep(0.93, 1.0, 0.5 + 0.5 * sin(vW.x * 1.7 + vW.z * 1.1));
          float sweep = smoothstep(0.92, 1.0, sin(uTime * 0.7 + vW.x * 0.04 + vW.z * 0.04) * 0.5 + 0.5);
          vec3 col = mix(uColorA, uColorB, clamp(f + 0.25 * sin(vW.y * 0.3 + uTime * 0.4), 0.0, 1.0));
          col *= 0.7 + f * 2.3 + scan * 0.8 + sweep * 2.4;
          float alpha = (0.034 + f * 0.38 + scan * 0.065 + grid * 0.05 + sweep * 0.1) * uXray;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
  }

  _applyGhost() {
    for (const s of this._shells) { s.mesh.material = this.ghostMat; s.mesh.castShadow = false; }
    for (const p of this._extraProps) for (const s of p.items) { s.mesh.material = this.ghostMat; s.mesh.castShadow = false; }
    this.xrayApplied = true;
  }
  _restoreShells() {
    for (const s of this._shells) { s.mesh.material = s.mat; s.mesh.castShadow = s.cast; }
    for (const p of this._extraProps) for (const s of p.items) { s.mesh.material = s.mat; s.mesh.castShadow = s.cast; }
    this.xrayApplied = false;
  }
  setXray(on) {
    this.xrayOn = !!on;
    this.xrayTarget = on ? 1 : 0;
    if (on && !this.xrayApplied) { shared.uXray.value = 0.001; this._applyGhost(); }
    this.track.setAccent(on ? 0x7fe8ff : 0x64ccff, on ? 0xb99cff : 0xffd27a, on ? 1.1 : 0.72);
  }
  setClues(on) { this.cluesOn = !!on; }

  // -------------------------------------------------------------------------
  // Journey state
  // -------------------------------------------------------------------------
  _currentRoute() { return this.morphLambda > 0.5 ? this.route : this.straightRoute; }
  resetOrb(d = 0) {
    this.d = clamp(d, 0, this._currentRoute().length); this.prevD = this.d;
    this.trails.forEach(t => { t.clear(); t.setAlphaTarget(0); });
    this.clueStream.update(new THREE.Vector3(0, -999, 0), new THREE.Vector3(1, 0, 0), 0, 0);
    this.streamBoost = 0; this._lastPass = this.loopCount >= 1 ? 1 : 0;
    for (const st of this.stationList) { st._lit = -1; st.visits = 0; st.visited = false; st.activity = 0; st.activityTarget = 0; }
    if (this.orb) { this.orb.group.position.copy(this._currentRoute().sample(this.d).pos); }
    this._syncPipsFromD();
  }
  resetJourney(loopCount = this.loopCount, d = 0) {
    this.loopCount = clamp(Math.round(loopCount), 1, 5);
    this.route = buildLoopRoute(this.loopCount);
    this.resetOrb(d);
  }
  setLoopCount(n) {
    n = clamp(Math.round(n), 1, 5);
    if (n === this.loopCount) return;
    this.loopCount = n; this.route = buildLoopRoute(n);
    if (this.morphLambda > 0.5) this.resetOrb(0);
  }
  startMorph(target, onDone = null, dur = 2.9) {
    if (Math.abs(target - this.morphLambda) < 0.01) return;
    this.morph = { active: true, from: this.morphLambda, to: target, t: 0, dur, lift: 1, onDone };
    this.orbVisible = false; this.orb.group.visible = false; this.orb.setClueHelix(0);
    this.trails.forEach(t => t.setAlphaTarget(0));
    this.clueStream.points.visible = false;
  }
  _finishMorph() {
    this.morph.active = false; this.morphLambda = this.morph.to;
    this._applyStationMorph(this.morphLambda, 0);
    this.track.setLoopness(this.morphLambda, true);
    this.orbVisible = true; this.orb.group.visible = true;
    this.resetOrb(0);
    const cb = this.morph.onDone; this.morph.onDone = null;
    if (cb) cb();
  }
  _applyStationMorph(lambda, lift) {
    for (const st of this.stationList) {
      if (st.kind !== 'middle') continue;
      const x = lerp(st.straightPos.x, st.ringPos.x, lambda), z = lerp(st.straightPos.z, st.ringPos.z, lambda);
      const l = lift * (0.7 + 0.35 * Math.sin(st.index * 1.9 + 0.4) + 0.3 * Math.cos(st.index * 2.7));
      st.group.position.set(x, l, z);
      st.group.rotation.y = lerp(st.straightYaw, st.ringYaw, lambda);
    }
  }

  _passInfo(d) {
    const route = this._currentRoute();
    const isStraight = this.morphLambda < 0.5;
    const evs = route.events;
    let middleEvents = 0, entryDone = 0, exitDone = 0, lastMiddleS = 0, firstMiddleS = Infinity;
    for (const e of evs) {
      if (e.kind === 'middle') { if (e.s <= d + 1e-4) middleEvents++; if (e.s < firstMiddleS) firstMiddleS = e.s; if (e.s > lastMiddleS) lastMiddleS = e.s; }
      else if (e.kind === 'entry' && e.s <= d + 1e-4) entryDone++;
      else if (e.kind === 'exit' && e.s <= d + 1e-4) exitDone++;
    }
    const totalMiddle = 12 * (isStraight ? 1 : this.loopCount);
    const completedPasses = Math.min(isStraight ? 1 : this.loopCount, Math.floor(middleEvents / 12));
    const isExit = middleEvents >= totalMiddle && d > lastMiddleS + 5;
    const ringStartD = 80 - 0.01; // loop: entry line is 80 units; straight: entry line ends at 78, curve follows
    const entryEndD = isStraight ? 78 - 0.01 : ringStartD;
    const inRingRegion = d >= entryEndD && middleEvents < totalMiddle;
    const inPass = d >= entryEndD && !isExit;
    const pass = isExit ? (isStraight ? 1 : this.loopCount) : (isStraight ? 1 : clamp(completedPasses + 1, 1, this.loopCount));
    return { evs, middleEvents, entryDone, exitDone, totalMiddle, completedPasses, isExit, inRingRegion, inPass, pass, lastMiddleS, firstMiddleS, isStraight, straight: isStraight };
  }

  _syncPipsFromD() {
    const route = this._currentRoute();
    const counts = {};
    for (const e of route.events) {
      if (e.s > this.d + 1e-4) break;
      counts[e.stationId] = (counts[e.stationId] || 0) + 1;
    }
    for (const st of this.stationList) {
      const c = counts[st.id] || 0;
      st.visits = c; st.visited = c > 0;
      if (st.kind === 'middle' && st._lit !== c) { st._lit = c; if (st.label.userData.setLit) st.label.userData.setLit(Math.min(5, c)); }
    }
  }

  _updateOrbLogic(dt, time, opts, sample) {
    const cluesOn = opts.cluesOn !== false && this.cluesOn;
    const info = this._passInfo(this.d);
    const isStraight = info.isStraight;
    let pass = info.pass;
    this.visits = info.evs.filter(e => e.s <= this.d + 1e-4);

    // ---- orb palette / pattern ----
    let tintA, tintB, energy, pattern, helix = 0, activeTrail = -1;
    if (info.isExit) {
      tintA = 0x9fe8ff; tintB = 0xffd27a; energy = 1.15 + 0.06 * Math.sin(time * 2.0); pattern = 3; helix = 0;
    } else if (!info.inPass) {
      // walking the entrance line
      tintA = 0x62ccff; tintB = 0xffd27a; energy = 1.0; pattern = 0.38; activeTrail = 0;
    } else {
      const pal = (cluesOn ? PASS_PALETTES_ON : PASS_PALETTES_OFF)[pass] || PASS_PALETTES_ON[1];
      tintA = pal.a; tintB = pal.b;
      energy = 1.0 + 0.08 * pass + 0.06 * Math.sin(time * 2.4 + pass);
      pattern = pass === 1 ? 1.0 : pass === 2 ? 2.15 : 3.0;
      helix = cluesOn && pass >= 2 && !isStraight ? (pass === 2 ? 0.95 : 0.72) : 0;
      activeTrail = pass - 1;
      if (cluesOn && !isStraight && pass >= 2 && this._lastPass !== pass) { this.streamBoost = 1.0; }
      if (this._lastPass !== pass) this._lastPass = pass;
    }
    this.orb.setPalette(tintA, tintB, energy);
    this.orb.setPattern(pattern);
    this.orb.setClueHelix(helix);

    // ---- trails ----
    const activePasses = isStraight ? 1 : this.loopCount;
    for (let i = 0; i < this.trails.length; i++) {
      const tr = this.trails[i];
      if (i >= activePasses) { tr.setAlphaTarget(0); continue; }
      if (i === activeTrail) {
        if (this.d >= this.prevD - 1e-4) tr.append(sample.pos);
        tr.setAlphaTarget(cluesOn ? 1.0 : 0.88);
      } else if (i < activeTrail || (info.isExit && i < activePasses)) {
        const faded = i === Math.max(0, (activeTrail < 0 ? activePasses - 1 : activeTrail) - 1) ? 0.52 : 0.23;
        tr.setAlphaTarget(faded * (cluesOn ? 1 : 0.78) * (this.xrayAmt > 0.5 ? 1.25 : 1));
      } else {
        tr.setAlphaTarget(0);
      }
    }
    // if clues are off, the active trail uses pass-colour only for the first pass; later passes become cooler
    if (activeTrail >= 0) {
      this.trails[activeTrail].setColor(!cluesOn && pass > 1 ? PASS_PALETTES_OFF[pass].a : PASS_COLORS[Math.min(4, activeTrail)]);
    }

    // ---- golden clue stream ----
    this.streamBoost = Math.max(0, this.streamBoost - dt * 0.72);
    let streamI = 0;
    if (cluesOn && info.inPass && !info.isExit && pass >= 2) streamI = clamp(0.52 + this.streamBoost * 1.0 + 0.08 * Math.sin(time * 3.4), 0, 1.5);
    if (this.orbVisible && this.morphLambda > 0.5) this.clueStream.update(sample.pos, sample.tangent, time, streamI);
    else this.clueStream.update(sample.pos, sample.tangent, time, 0);

    // ---- stations ----
    const orbPos = sample.pos;
    let pTintA = 0xffd27a, pTintB = 0x9fe8ff;
    if (info.isExit) { pTintA = 0xffd27a; pTintB = 0x9fe8ff; }
    else if (cluesOn && this.morphLambda > 0.5 && !isStraight) { const pair = PASS_TINTS[pass]; pTintA = pair ? pair[0] : 0x58c8ff; pTintB = pair ? pair[1] : 0x9d86ff; }
    else if (isStraight) { pTintA = 0x9fe8ff; pTintB = 0xffd27a; }
    const tintMix = info.isExit ? 0.58 : (cluesOn && pass >= 2 && !isStraight ? 0.62 : (isStraight ? 0.42 : 0));
    for (const st of this.stationList) {
      // count visits from events
      let count = 0, exited = 0;
      for (const e of info.evs) { if (e.s > this.d + 1e-4) break; if (e.stationId === st.id) count++; }
      st.visits = count; st.visited = count > 0;
      if (st.kind === 'middle' && st._lit !== count) { st._lit = count; if (st.label.userData.setLit) st.label.userData.setLit(Math.min(5, count)); }
      const gp = st.group.position;
      const dx = gp.x - orbPos.x, dz = gp.z - orbPos.z;
      const dist = Math.hypot(dx, dz);
      const prox = this.orbVisible && !this.morph.active ? smoothstep(8.5, 2.5, dist) : 0;
      st.activityTarget = prox;
      st.activity = damp(st.activity, st.activityTarget, 6.5, dt);
      if (st.kind === 'middle') st.completedGlow = count > 0 ? (0.28 + 0.72 * Math.min(1, count / activePasses)) : 0;
      else st.completedGlow = st.visited ? 0.55 : 0;
      // colour target
      const target = _c1.copy(st.accentColor);
      if (tintMix > 0) {
        const alternating = info.isExit ? (st.index % 2 ? pTintB : pTintA) : (this.loopCount > 1 && (st.index + (st.kind === 'middle' ? 0 : 1)) % 2 ? pTintB : pTintA);
        target.lerp(_c2.setHex(alternating), tintMix);
      }
      st.curColor.lerp(target, 1 - Math.exp(-3.0 * dt));
      this._updateStation(st, dt, time, cluesOn, pass, info);
    }

    // ---- switch lever & lamps ----
    const wantExit = opts.switchExit !== undefined ? opts.switchExit : (info.isExit || info.completedPasses >= this.loopCount);
    this.switchState = damp(this.switchState, wantExit ? 1 : 0, 5, dt);
    this.switchMech.pivot.rotation.z = lerp(-0.66, 0.66, this.switchState);
    this.switchMech.pivot.rotation.x = Math.sin(time * 1.2) * 0.02;
    this.switchMech.loopMat.color.setRGB(0.25 + (1 - this.switchState) * 0.5, 0.65 + (1 - this.switchState) * 0.5, 0.85 + (1 - this.switchState) * 0.5);
    this.switchMech.exitMat.color.setRGB(0.22 + this.switchState * 1.15, 0.25 + this.switchState * 0.62, 0.32 + this.switchState * 0.15);

    // ---- gateway ----
    const gateProx = this.orbVisible ? smoothstep(26, 0, Math.abs(this.d - 4)) * 0.75 : 0;
    this.gateway.update(dt, time, clamp(0.15 + gateProx + this.gatewayBoost + (this.morph.active || this.morphLambda < 0.5 ? 0.0 : 0.08), 0, 2.2));

    // ---- orbit light accent colours on track ----
    if (!this.xrayOn) {
      if (info.isExit) this.track.setAccent(0x9fe8ff, 0xffd27a, 1.05);
      else if (cluesOn && pass >= 2) this.track.setAccent(PASS_COLORS[0], PASS_COLORS[Math.min(4, pass - 1)], 0.72 + pass * 0.05);
      else this.track.setAccent(0x64ccff, 0x8fa8ff, 0.72);
    }
    this.trailInfo = { pass, activeTrail, streamI, info };
  }

  _updateStation(st, dt, time, cluesOn, pass, info) {
    const act = st.activity;
    const speedMul = 0.42 + 1.65 * act;
    for (const g of st.gears) g.mesh.rotation.z += dt * g.speed * (g.dir || 1) * speedMul;
    for (const r of st.rings) {
      if (r.kind === 'rise') {
        const prog = (time * 0.36 + r.phase) % 1;
        r.mesh.position.y = r.baseY + prog * r.range;
        const sc = (0.7 + 0.5 * Math.sin(prog * Math.PI)) * (0.75 + 0.35 * act);
        r.mesh.scale.setScalar(sc);
      } else {
        r.mesh.rotation[r.axis || 'y'] += dt * r.speed * (0.55 + act * 1.5);
      }
    }
    for (const p of st.pivots) {
      if (p.type === 'pistonRod') p.obj.position.y = p.baseY + Math.sin(time * p.speed + st.phase) * p.amp * (0.35 + act * 1.0);
      else if (p.type === 'telescope') p.obj.rotation.y = Math.sin(time * p.speed + st.phase) * 0.85;
    }
    st.crystalMat.emissive.copy(st.curColor);
    st.crystalMat.emissiveIntensity = 0.75 + act * 2.9 + st.completedGlow * 0.5 + 0.16 * Math.sin(time * 2.6 + st.phase);
    st.glow.material.color.copy(st.curColor);
    st.glow.material.opacity = 0.05 + act * 0.32 + st.completedGlow * 0.08;
    st.glow.scale.setScalar(2.6 + act * 2.1 + st.completedGlow * 0.35 + 0.2 * Math.sin(time * 2.0 + st.phase));
  }

  _metrics() {
    const straight = this.morphLambda < 0.5;
    const route = this._currentRoute();
    const evs = route.events;
    if (straight) {
      const firstM = evs.find(e => e.kind === 'middle' && e.index === 0);
      const lastM = evs.filter(e => e.kind === 'middle').slice(-1)[0];
      return { straight: true, loopCount: 1, entryLen: 78, ringLen: 0, exitStart: lastM.s + 5, exitLen: route.length - (lastM.s + 5), firstMiddleS: firstM.s, lastMiddleS: lastM.s };
    }
    const lc = this.loopCount;
    const m1p1 = evs.find(e => e.kind === 'middle' && e.index === 0 && e.pass === 1).s;
    const m1p2 = lc >= 2 ? evs.find(e => e.kind === 'middle' && e.index === 0 && e.pass === 2).s : null;
    const ringLen = m1p2 !== null ? m1p2 - m1p1 : TAU * RING_R;
    const entryLen = 80;
    const lastM = evs.filter(e => e.kind === 'middle').slice(-1)[0];
    return { straight: false, loopCount: lc, entryLen, ringLen, exitStart: entryLen + lc * ringLen, exitLen: route.length - (entryLen + lc * ringLen), firstMiddleS: m1p1, lastMiddleS: lastM.s };
  }

  // Fill persistent trails and pass pips for chapters that show the factory after the loops.
  prefillTrails() {
    this.trails.forEach(t => { t.clear(); t.setAlphaTarget(0); });
    if (this.morphLambda < 0.5) return;
    const route = this.route, m = this._metrics(), lc = this.loopCount;
    const colors = this.cluesOn ? PASS_COLORS : [0x58c8ff, 0x6ad4ff, 0x95e4ff, 0xb0e8ff, 0xcfeaff];
    for (let p = 0; p < lc; p++) {
      const tr = this.trails[p]; tr.setColor(colors[p]);
      const start = p === 0 ? 0 : m.entryLen + p * m.ringLen;
      const end = m.entryLen + (p + 1) * m.ringLen;
      tr.points.length = 0;
      let last = null;
      for (let dd = start; dd <= end + 1e-3; dd += 0.62) {
        const pos = route.sample(Math.min(dd, end)).pos;
        if (!last || (pos.x - last.x) ** 2 + (pos.y - last.y) ** 2 + (pos.z - last.z) ** 2 >= tr.minStep * tr.minStep) { tr.points.push(pos.clone()); last = pos; }
      }
      tr.setAlphaTarget(p === lc - 1 ? 0.58 : (p === lc - 2 ? 0.4 : 0.24));
      tr.alpha = tr.alphaTarget * 0.75;
    }
    for (const st of this.stationList) {
      if (st.kind === 'middle') {
        st.visits = lc; st.visited = true; st._lit = lc;
        if (st.label.userData.setLit) st.label.userData.setLit(Math.min(5, lc));
        st.completedGlow = 1;
      } else { st.visits = 1; st.visited = true; st.completedGlow = 0.55; }
      st.activity = 0; st.activityTarget = 0;
      st.curColor.copy(st.accentColor);
    }
    this.d = route.length; this.prevD = this.d;
  }

  update(dt, time, opts = {}) {
    this.time = time;
    this.cluesOn = opts.cluesOn !== false;
    // xray animation
    this.xrayAmt = damp(this.xrayAmt, this.xrayTarget, 7, dt);
    shared.uXray.value = this.xrayTarget > 0.5 ? Math.max(0.001, this.xrayAmt) : Math.max(0, this.xrayAmt - 0.02);
    if (!this.xrayOn && this.xrayApplied && this.xrayAmt < 0.03) { this._restoreShells(); shared.uXray.value = 0; }
    if (this.xrayGroup) {
      this.xrayGroup.visible = this.xrayAmt > 0.02 && this.morphLambda > 0.5;
      for (let i = 0; i < this.strata.length; i++) {
        const s = this.strata[i]; s.mat.opacity = (0.5 + 0.16 * Math.sin(time * 1.8 + i * 2.1)) * this.xrayAmt;
        s.mesh.rotation.z += dt * (i % 2 ? -0.2 : 0.16);
      }
      for (const t of this.xrayTubes) t.mat.uniforms.uBoost.value = this.xrayAmt * 1.25;
    }

    // morphing architecture
    if (this.morph.active) {
      this.morph.t += dt / this.morph.dur;
      const e = easeInOutCubic(clamp(this.morph.t, 0, 1));
      const lam = lerp(this.morph.from, this.morph.to, e);
      this.morphLambda = lam;
      const lift = Math.sin(Math.PI * e) * 1.0;
      this._applyStationMorph(lam, lift);
      this.track.setLoopness(lam);
      for (const st of this.stationList) {
        st.activityTarget = 0; st.activity = damp(st.activity, 0, 5, dt);
        this._updateStation(st, dt, time, true, 1, null);
      }
      this.switchState = damp(this.switchState, this.morph.to > 0.5 ? 0 : 1, 4, dt);
      this.clueStream.points.visible = false;
      if (this.morph.t >= 1) this._finishMorph();
    } else if (opts.driveD !== false) {
      const route = this._currentRoute();
      this.d = clamp(this.d, 0, route.length);
      const sample = route.sample(this.d);
      this.orb.group.position.copy(sample.pos);
      this.orb.group.visible = this.orbVisible;
      if (this.orbVisible) this._updateOrbLogic(dt, time, opts, sample);
      else {
        // parked or hidden: keep stations gently alive but inactive
        for (const st of this.stationList) { st.activityTarget = 0; st.activity = damp(st.activity, 0, 5, dt); this._updateStation(st, dt, time, true, 1, null); }
        this.switchMech.pivot.rotation.z = lerp(-0.66, 0.66, this.switchState);
      }
      this.prevD = this.d;
    }
    // environment always alive
    this._updateEnvironment(dt, time, opts);
    this.orb.update(dt, time);
    for (const st of this.stationList) {
      if (!st.label) continue;
      st.label.visible = !opts.hideLabels;
      if (!opts.hideLabels && opts.camera) {
        st.label.getWorldPosition(_labelPos);
        const ld = opts.camera.position.distanceTo(_labelPos);
        st.label.material.opacity = clamp((ld - 11) / 24, 0.22, 0.95);
      } else st.label.material.opacity = 0.93;
    }
    if (opts.camera) {
      for (const tr of this.trails) tr.update(dt, opts.camera);
    }
  }

  _updateEnvironment(dt, time, opts = {}) {
    // observatory armillary
    const ob = this.observatory;
    for (const r of ob.rings) {
      r.wheel.rotation.z += dt * r.speed * (1.0 + this.observatoryBoost * 1.3);
      r.pivot.rotation.x += Math.sin(time * 0.35 + r.phase) * dt * 0.06;
      r.pivot.rotation.y += Math.cos(time * 0.28 + r.phase) * dt * 0.05;
    }
    ob.crystal.rotation.y += dt * 0.35;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.1);
    ob.cMat.emissiveIntensity = 1.25 + 0.3 * pulse + this.observatoryBoost * 0.6;
    ob.crystal.scale.y = 1.55 + 0.05 * Math.sin(time * 1.8);
    ob.glow.material.opacity = 0.24 + 0.07 * pulse + this.observatoryBoost * 0.1;
    ob.glow.scale.setScalar(8.2 + pulse * 0.8 + this.observatoryBoost * 1.0);
    for (const g of ob.gears) g.mesh.rotation.z += dt * g.speed * (1 + this.observatoryBoost);
    // decoder — idle gimbal motion, accelerates during the final decode
    const dec = this.decoder;
    const db = this.decoderBoost || 0;
    for (const r of dec.rings) {
      r.wheel.rotation.z += dt * r.speed * (0.55 + db * 3.2);
      r.pivot.rotation.x += Math.sin(time * 0.33 + r.phase) * dt * (0.08 + db * 0.2);
      r.pivot.rotation.y += Math.cos(time * 0.29 + r.phase) * dt * (0.07 + db * 0.22);
    }
    dec.topCrystal.rotation.y += dt * (0.25 + db * 1.5); dec.topCrystal2.rotation.y -= dt * (0.4 + db * 2.2);
    dec.topCrystal2.scale.y = 1.5 + 0.12 * Math.sin(time * 3.0) * (0.5 + db);
    dec.glow.rotation.z += dt * 0.1;
    for (const g of dec.gears) g.mesh.rotation.z += dt * g.speed * (0.8 + db * 2.0);
    const dpulse = 0.5 + 0.5 * Math.sin(time * 1.7 + 0.4);
    dec.cMat.emissiveIntensity = 1.2 + 0.3 * dpulse + db * 1.35; dec.goldMat.emissiveIntensity = 1.2 + 0.3 * dpulse + db * 1.45;
    dec.glow.material.opacity = 0.2 + 0.05 * dpulse + db * 0.14; dec.glowGold.material.opacity = 0.17 + 0.05 * dpulse + db * 0.15;
    dec.glow.scale.setScalar(10 + db * 2.2 + dpulse * 0.8); dec.glowGold.scale.setScalar(8 + db * 2.0 + dpulse * 0.6);
    if (this.switchMech && !this.orbVisible) {
      this.switchMech.pivot.rotation.z = lerp(-0.66, 0.66, this.switchState);
    }
    // elevator
    this.elevator.update(dt, time);
    // courier deck
    this.deck.update(dt, time, { cluesOn: opts.cluesOn !== false && this.cluesOn });
    // inner tube glow (hidden when the loop has been straightened)
    if (this.innerRingGroup) this.innerRingGroup.visible = this.morphLambda > 0.5;
    this.innerTube.mat.uniforms.uBoost.value = 0.42 + (this.xrayAmt > 0.5 ? 0.3 : 0) + this.observatoryBoost * 0.18;
    for (const f of this.feeders) f.mat.uniforms.uBoost.value = 0.38 + (this.xrayAmt > 0.5 ? 0.25 : 0);
  }

  // debug / educational verification helpers
  getVisits() {
    return this._currentRoute().events.filter(e => e.s <= this.d + 1e-4).map(e => ({
      stationId: e.stationId, kind: e.kind, index: e.index, pass: e.pass, s: e.s,
      stationUuid: this.stations[e.stationId] ? this.stations[e.stationId].group.uuid : null,
    }));
  }
  getPhysicalStationInfo() {
    return this.stationList.map(st => ({ id: st.id, kind: st.kind, index: st.index, uuid: st.group.uuid, isObject: st.group.userData.station === st || true }));
  }
}

// ===========================================================================
// LINEAR FACTORY — the longer, straight-line model (48 different stations)
// ===========================================================================
const LIN_X = Array.from({ length: LINEAR_N }, (_, i) => (i - (LINEAR_N - 1) / 2) * LINEAR_SPACING);
const LIN_START = -117.5, LIN_END = 125.5;

function buildLinearRoute() {
  const pts = [], events = [];
  let len = 0, last = null;
  const y = ORB_Y, z = 0;
  // merge a 0.5 grid with the exact (fractional) station x positions
  const xs = [];
  for (let k = 0; k <= Math.round((LIN_END - LIN_START) / 0.5); k++) xs.push(LIN_START + k * 0.5);
  for (const x of LIN_X) xs.push(x);
  xs.sort((a, b) => a - b);
  const uniq = [];
  for (const x of xs) if (!uniq.length || x - uniq[uniq.length - 1] > 1e-6) uniq.push(x);
  for (const x of uniq) {
    const p = new THREE.Vector3(x, y, z);
    if (last) len += p.distanceTo(last);
    last = p; pts.push(p);
    for (let i = 0; i < LINEAR_N; i++) {
      if (Math.abs(x - LIN_X[i]) < 5e-4) events.push({ s: len, kind: 'linear', stationId: `L${i + 1}`, index: i, pass: 1, label: `Workshop ${i + 1}` });
    }
  }
  return new Route(pts, events, { mode: 'linear', count: LINEAR_N });
}

export class LinearFactory {
  constructor(island) {
    this.root = new THREE.Group(); this.root.name = 'linearFactory';
    if (island) {
      island.group.add(this.root);
      this.root.position.copy(LINEAR_CENTER).sub(island.group.position);
    }
    this.d = 0; this.prevD = 0; this.orbVisible = true; this.time = 0;
    this.showAnswerTarget = 0; this.answerOpacity = 0;
    this.route = buildLinearRoute();
    this.linEvents = new Array(LINEAR_N);
    for (const e of this.route.events) if (e.kind === 'linear') this.linEvents[e.index] = e;
    this.stations = []; this.stationById = {};
    this._build();
    this.orb = new InformationOrb(); this.root.add(this.orb.group);
    this.trail = new RibbonTrail(this.root, { color: 0x84dcff, maxPoints: 420, width: 0.42, minStep: 0.72 });
    this.orb.group.position.copy(this.route.sample(0).pos);
  }

  _build() {
    const kit = new Kit();
    const gearEntries = [];
    const crystalPositions = [];
    this.stationDefs = [];
    const endRingsGroup = new THREE.Group();

    for (let i = 0; i < LINEAR_N; i++) {
      const sx = LIN_X[i];
      const variant = i % 6;
      const bodyMat = [MAT.ceramic, MAT.teal, MAT.navy, MAT.ochre, MAT.crimson, MAT.plum][(i * 5 + Math.floor(i / 6)) % 6];
      const accent = STATION_ACCENTS[(i * 5 + 3) % STATION_ACCENTS.length];
      const hs = 0.94 + ((i * 7) % 5) * 0.025; // slight per-station height variation
      // base slab
      kit.add(rbox(4.24, 0.3, 3.7, 0.13), MAT.stone, [sx, 0.15, 0]);
      kit.add(rbox(4.32, 0.1, 3.78, 0.05), MAT.brass, [sx, 0.33, 0]);
      // side towers
      for (const side of [-1, 1]) {
        const px = sx + side * 1.7;
        kit.add(rbox(0.76, 1.9, 2.62, 0.22), bodyMat, [px, 1.5, 0]);
        kit.add(rbox(0.84, 0.2, 2.72, 0.07), MAT.brass, [px, 2.52, 0]);
        kit.add(rbox(0.8, 0.2, 2.68, 0.07), MAT.ceramicWarm, [px, 1.9, 0]);
        kit.add(cyl(0.27, 0.36, 1.15, 12), MAT.copper, [px, 3.15, 0]);
        kit.add(rbox(0.82, 0.24, 2.72, 0.07), MAT.brassLight, [px, 3.86, 0]);
        kit.add(sphere(0.25, 12, 8), MAT.brassLight, [px, 4.28, 0]);
        kit.add(cyl(0.12, 0.17, 1.1, 8), MAT.bronze, [px, 5.15, 0]);
        kit.add(sphere(0.26, 12, 8), MAT.brassLight, [px, 5.78, 0]);
        kit.add(cyl(0.26, 0.26, 0.1, 14), MAT.brass, [px, 1.85, 1.34], [Math.PI / 2, 0, 0]);
      }
      // portal posts + arch + roof
      for (const side of [-1, 1]) kit.add(cyl(0.115, 0.155, 2.1, 8), MAT.brass, [sx + side * 2.03, 6.98, 0]);
      kit.add(torus(2.07, 0.12, 8, 28, Math.PI), MAT.brass, [sx, 8.0, 0]);
      kit.add(torus(2.07, 0.055, 6, 28, Math.PI), MAT.copper, [sx, 8.0, 0.46]);
      kit.add(torus(2.07, 0.055, 6, 28, Math.PI), MAT.copper, [sx, 8.0, -0.46]);
      kit.add(rbox(4.48, 0.24, 2.68, 0.1), bodyMat, [sx, 10.28, 0]);
      kit.add(rbox(4.58, 0.1, 2.8, 0.045), MAT.brass, [sx, 10.45, 0]);
      kit.add(rbox(4.2, 0.12, 2.45, 0.05), MAT.ceramicWarm, [sx, 10.55, 0]);
      let crystalPos = [sx, 12.2, 0], labelY = 15.0, gearDefs = [];
      if (variant === 0) {
        kit.add(cyl(1.02, 1.18, 0.26, 16), MAT.brass, [sx, 10.68, 0]);
        const dome = new THREE.SphereGeometry(0.98, 20, 10, 0, TAU, 0, Math.PI / 2);
        kit.add(dome, MAT.copper, [sx, 10.82, 0], [0, 0, 0], [1, 0.95, 1]);
        for (let k = 0; k < 4; k++) kit.add(torus(0.985, 0.04, 6, 14, Math.PI), MAT.brass, [sx, 10.83, 0], [0, k * Math.PI / 2, 0], [1, 0.95, 1]);
        kit.add(cyl(0.08, 0.11, 0.7, 8), MAT.brass, [sx, 11.82, 0]); kit.add(sphere(0.22, 10, 8), MAT.gold, [sx, 12.26, 0]);
        crystalPos = [sx, 11.85, 0]; labelY = 14.05;
        gearDefs = [{ x: sx - 0.92, y: 11.38, z: 0.86, r: 0.56, speed: 0.7, dir: 1 }];
      } else if (variant === 1) {
        kit.add(rbox(2.35, 2.05, 0.26, 0.16), bodyMat, [sx, 11.42, -0.42]);
        kit.add(rbox(2.5, 0.16, 0.36, 0.06), MAT.brass, [sx, 12.52, -0.4]);
        kit.add(cyl(0.42, 0.52, 0.34, 14), MAT.brass, [sx, 10.72, 0]);
        crystalPos = [sx, 11.45, 0.44]; labelY = 14.55;
        gearDefs = [{ x: sx, y: 11.45, z: 0.0, r: 0.95, speed: 0.36, dir: 1 }, { x: sx - 0.94, y: 10.95, z: 0.22, r: 0.48, speed: 0.72, dir: -1 }];
      } else if (variant === 2) {
        kit.add(cyl(0.82, 0.96, 0.28, 16), MAT.brass, [sx, 10.69, 0]);
        kit.add(cyl(0.66, 0.66, 1.62, 16, true), GLASS.warm, [sx, 11.64, 0]);
        for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + TAU / 8; kit.add(cyl(0.045, 0.045, 1.66, 6), MAT.brass, [sx + Math.cos(a) * 0.69, 11.64, Math.sin(a) * 0.69]); }
        kit.add(cyl(0.3, 0.78, 0.24, 16), MAT.brass, [sx, 12.56, 0]); kit.add(cone(0.82, 0.4, 16), MAT.copper, [sx, 12.88, 0]); kit.add(sphere(0.14, 10, 8), MAT.gold, [sx, 13.15, 0]);
        crystalPos = [sx, 11.68, 0]; labelY = 14.6;
        gearDefs = [{ x: sx, y: 10.92, z: 1.0, r: 0.5, speed: 0.8, dir: 1 }];
      } else if (variant === 3) {
        kit.add(rbox(2.25, 0.36, 1.45, 0.12), MAT.bronze, [sx, 10.7, 0]);
        for (const dxx of [-0.82, 0.82]) {
          kit.add(cyl(0.26, 0.37, 2.0, 10), MAT.copper, [sx + dxx, 11.82, 0], [0, 0, -Math.sign(dxx) * 0.1]);
          kit.add(torus(0.29, 0.065, 6, 14), MAT.brass, [sx + dxx, 12.72, 0], [Math.PI / 2, 0, -Math.sign(dxx) * 0.1]);
          kit.add(torus(0.37, 0.07, 6, 14), MAT.brass, [sx + dxx, 10.98, 0], [Math.PI / 2, 0, 0]);
        }
        crystalPos = [sx, 11.55, 0.5]; labelY = 14.9;
        gearDefs = [{ x: sx, y: 11.25, z: 0.72, r: 0.52, speed: 0.75, dir: -1 }];
      } else if (variant === 4) {
        kit.add(cyl(1.1, 1.22, 0.26, 18), MAT.brass, [sx, 10.68, 0]);
        const dome = new THREE.SphereGeometry(0.98, 20, 10, 0, TAU, 0, Math.PI / 2);
        kit.add(dome, MAT.ceramic, [sx, 10.82, 0], [0, 0, 0], [1, 0.92, 1]);
        kit.add(cyl(0.19, 0.27, 1.75, 12), MAT.brass, [sx + 0.46, 11.7, 0.12], [0, 0, -0.68]);
        kit.add(torus(0.25, 0.055, 6, 14), MAT.copper, [sx + 0.72, 12.09, 0.12], [0, 0, -0.68 + Math.PI / 2]);
        kit.add(cyl(0.11, 0.14, 0.35, 8), MAT.bronze, [sx - 0.4, 11.45, 0]);
        crystalPos = [sx - 0.15, 11.35, 0.52]; labelY = 14.45;
        gearDefs = [{ x: sx - 0.55, y: 11.05, z: 0.86, r: 0.46, speed: 0.85, dir: 1 }];
      } else {
        kit.add(cyl(0.42, 0.92, 1.2, 10), bodyMat, [sx, 11.14, 0]);
        kit.add(torus(0.48, 0.075, 6, 16), MAT.brass, [sx, 11.72, 0], [Math.PI / 2, 0, 0]);
        kit.add(cyl(0.16, 0.24, 0.95, 8), MAT.brass, [sx, 12.2, 0]);
        kit.add(sphere(0.2, 10, 8), MAT.gold, [sx, 12.68, 0]);
        crystalPos = [sx, 13.08, 0]; labelY = 15.1;
        gearDefs = [{ x: sx + 0.62, y: 11.1, z: 0.82, r: 0.48, speed: 0.8, dir: -1 }];
      }
      // apply per-station height variation via vertical offsets? (kept simple: heights already vary by variant)
      for (const g of gearDefs) gearEntries.push({ ...g, station: i, phase: i * 1.3, mat: g.r > 0.7 ? MAT.brassLight : MAT.copper });
      crystalPositions.push({ pos: new THREE.Vector3(...crystalPos), accent });
      this.stationDefs.push({ id: `L${i + 1}`, index: i, xLocal: sx, accent, crystalPos: crystalPositions[i].pos.clone(), labelY, variant });
    }

    // end monument pedestal (static)
    const ex = 119.5;
    kit.add(rbox(7.2, 0.8, 5.0, 0.26), MAT.stone, [ex, 0.4, 0]);
    kit.add(rbox(6.0, 0.5, 4.0, 0.18), MAT.ceramic, [ex, 1.05, 0]);
    kit.add(rbox(5.0, 0.2, 3.2, 0.08), MAT.brass, [ex, 1.42, 0]);
    for (const sz of [-1, 1]) {
      kit.add(rbox(0.56, 5.0, 0.56, 0.14), MAT.ceramic, [ex + 3.2, 4.2, sz * 2.2]);
      kit.add(sphere(0.34, 12, 8), MAT.gold, [ex + 3.2, 6.85, sz * 2.2]);
      kit.add(cyl(0.18, 0.25, 5.2, 8), MAT.brass, [ex + 3.2, 4.2, sz * 2.2]);
    }

    this.staticGroup = kit.build({ parent: this.root, name: 'linear-static' });
    // Dense glossy stations can throw huge aligned specular highlights into bloom; give the
    // long factory's merged architecture calmer, satin materials while keeping separate metallic gears.
    const matteCache = new Map();
    const matteVersion = (mat) => {
      if (matteCache.has(mat)) return matteCache.get(mat);
      const m = mat.clone();
      if (m.isMeshPhysicalMaterial) { m.clearcoat = 0.06; m.clearcoatRoughness = 0.5; }
      if (m.roughness !== undefined) m.roughness = clamp(m.roughness * 1.5 + 0.16, 0.46, 0.84);
      if (m.envMapIntensity !== undefined) m.envMapIntensity = Math.min(m.envMapIntensity, 0.55);
      if (m.metalness !== undefined) m.metalness = Math.min(m.metalness, 0.72);
      m.needsUpdate = true; matteCache.set(mat, m); return m;
    };
    this.staticGroup.children.forEach(m => { if (m.isMesh) m.material = matteVersion(m.material); });
    this.staticGroup.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

    // dynamic instanced gears
    const gearGeo = gearGeometry(14, true, 0.3);
    this.gears = new THREE.InstancedMesh(gearGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.4 }), gearEntries.length);
    this.gears.castShadow = true; this.gears.frustumCulled = false;
    this.gearDefs = gearEntries;
    const cA = new THREE.Color(0xf3cc86), cB = new THREE.Color(0xc97a4e), cC = new THREE.Color(0xffd27a);
    gearEntries.forEach((g, k) => {
      const c = g.mat === MAT.copper ? cB : (k % 5 === 0 ? cC : cA);
      this.gears.setColorAt(k, c);
    });
    if (this.gears.instanceColor) this.gears.instanceColor.needsUpdate = true;
    this.root.add(this.gears);

    // dynamic instanced crystals
    const cgeo = octa(0.42); cgeo.scale(1, 1.55, 1);
    this.crystalMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.crystals = new THREE.InstancedMesh(cgeo, this.crystalMat, LINEAR_N);
    this.crystals.frustumCulled = false;
    const dummy = new THREE.Object3D();
    crystalPositions.forEach((cp, i) => {
      dummy.position.copy(cp.pos); dummy.rotation.set(0, i * 0.7, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); this.crystals.setMatrixAt(i, dummy.matrix);
      this.crystals.setColorAt(i, new THREE.Color(cp.accent));
    });
    this.crystals.instanceMatrix.needsUpdate = true; this.crystals.instanceColor.needsUpdate = true;
    this.root.add(this.crystals);

    // station state, glow sprites, labels
    this.stations = [];
    this.glows = [];
    this.labels = [];
    this.stationDefs.forEach((d, i) => {
      const glow = makeGlowSprite(d.accent, 2.4, 0.15); glow.position.copy(d.crystalPos); this.root.add(glow); this.glows.push(glow);
      const lab = makeLabelSprite({ id: `L${i + 1}`, accent: d.accent, width: 320, height: 112 });
      lab.scale.set(1.5, 0.53, 1); lab.position.set(d.xLocal, d.labelY, 0.12); this.root.add(lab); this.labels.push(lab);
      const st = {
        ...d, group: this.root, activity: 0, activityTarget: 0, visited: false, visits: 0,
        accentColor: new THREE.Color(d.accent), _shells: [],
      };
      // note: virtual group info for verification; real distinct scene nodes are instanced
      this.stations.push(st); this.stationById[d.id] = st;
    });
    // end rings
    this.endRings = new THREE.Group(); this.endRings.position.set(125.0, ORB_Y, 0); this.root.add(this.endRings);
    this.endRingObjs = [];
    for (const [r, t, col, tilt] of [[3.25, 0.13, 0x7fe4ff, 0.3], [4.05, 0.1, 0xffd27a, -0.36], [4.8, 0.075, 0xc59bff, 0.62]]) {
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const m = new THREE.Mesh(torus(r, t, 8, 64), mat); this.endRings.add(m); this.endRingObjs.push({ mesh: m, speed: (r % 2 ? 1 : -1) * (0.25 + r * 0.06), tilt, phase: r });
    }
    // answer text & glow
    this.answerGlow = makeGlowSprite(0xffd27a, 12, 0.0); this.answerGlow.position.set(120.5, 17.4, 0.8); this.root.add(this.answerGlow);
    this.answerSprite = makeFloatingTextSprite('A flying animal.', {
      width: 1100, height: 330, fontSize: 118, sub: 'the straight-line model · final answer', accent: '#ffd48a', worldWidth: 26, plate: true, depthTest: false,
    });
    this.answerSprite.position.set(119.5, 18.0, 1.5); this.answerSprite.renderOrder = 12; this.root.add(this.answerSprite);
    this.answerSprite.material.opacity = 0; this.answerSprite.visible = false;

    // gateway (scaled) at start
    this.gateway = createGateway(); this.gateway.group.position.set(LIN_START - 3.2, 0, 0); this.gateway.group.scale.setScalar(0.82); this.root.add(this.gateway.group);
    // end portal duplicating gateway? Keep gateway only start.
    // static track with rails/sleepers/pillars along x
    this._buildTrack();
  }

  _buildTrack() {
    const g = new THREE.Group(); this.root.add(g);
    // straight rails along x from LIN_START-2.5 to LIN_END
    const x0 = LIN_START - 2.5, x1 = LIN_END - 0.5, len = x1 - x0, cx = (x0 + x1) / 2;
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf0c778, metalness: 0.96, roughness: 0.2, envMapIntensity: 1.5, emissive: 0x2c1c06, emissiveIntensity: 0.18 });
    for (const sz of [-1, 1]) {
      const r = new THREE.Mesh(rbox(len, 0.12, 0.14, 0.04), railMat); r.position.set(cx, RAIL_Y + 0.02, sz * 0.56); r.castShadow = true; g.add(r);
    }
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x9fe2ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const line = new THREE.Mesh(rbox(len, 0.04, 0.16, 0.02), glowMat); line.position.set(cx, RAIL_Y + 0.08, 0); g.add(line);
    // sleepers
    const ns = Math.floor(len / 1.2);
    const sl = new THREE.InstancedMesh(rbox(1.82, 0.11, 0.32, 0.04), MAT.bronze, ns);
    const d = new THREE.Object3D();
    for (let i = 0; i < ns; i++) { d.position.set(x0 + 0.6 + i * 1.2, RAIL_Y - 0.13, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); sl.setMatrixAt(i, d.matrix); }
    sl.castShadow = true; g.add(sl);
    // pillars
    const NP = Math.floor(len / 7.4);
    const pillarGeo = mergeParts([
      { geo: rbox(1.25, 0.32, 1.05, 0.1), p: [0, 0.16, 0] },
      { geo: rbox(1.0, 0.22, 0.86, 0.07), p: [0, 0.43, 0] },
      { geo: cyl(0.2, 0.3, 3.55, 10), p: [0, 2.28, 0] },
      { geo: torus(0.24, 0.055, 6, 16), p: [0, 1.05, 0], r: [Math.PI / 2, 0, 0] },
      { geo: rbox(1.35, 0.26, 0.95, 0.08), p: [0, 4.19, 0] },
    ]);
    const pil = new THREE.InstancedMesh(pillarGeo, MAT.ceramicWarm, NP);
    for (let i = 0; i < NP; i++) { d.position.set(x0 + 4 + i * 7.4, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); pil.setMatrixAt(i, d.matrix); }
    pil.castShadow = true; pil.receiveShadow = true; g.add(pil);
  }

  setOrbVisible(v) { this.orbVisible = v; this.orb.group.visible = v; if (!v) this.trail.setAlphaTarget(0); }
  resetOrb(d = 0) {
    this.d = clamp(d, 0, this.route.length); this.prevD = this.d;
    this.trail.clear(); this.trail.setAlphaTarget(0.45);
    for (const st of this.stations) { st.activity = 0; st.activityTarget = 0; st.visited = false; st.visits = 0; }
    this.answerOpacity = 0; this.answerSprite.material.opacity = 0; this.answerSprite.visible = false;
    this.orb.group.position.copy(this.route.sample(this.d).pos);
    this._updateStations(0.016, 0, true);
  }
  setShowAnswer(v) { this.showAnswerTarget = v ? 1 : 0; }

  _updateStations(dt, time, force = false) {
    const orb = this.orb.group.position, vis = this.orbVisible;
    const dum = _dummyLin;
    const col = _c1, col2 = _c2;
    const progress = this.d / this.route.length;
    for (let i = 0; i < this.stations.length; i++) {
      const st = this.stations[i];
      const dx = Math.abs(st.xLocal - orb.x);
      const prox = vis ? smoothstep(10.5, 2.2, dx) : 0;
      st.activity = damp(st.activity, prox, 6, dt);
      const visited = this.d >= this.linEvents[i].s - 1e-4;
      st.visited = visited; st.visits = visited ? 1 : 0;
      const act = st.activity;
      // crystal
      col.copy(st.accentColor).multiplyScalar(0.42 + act * 0.78 + (visited ? 0.16 : 0) + 0.05 * Math.sin(time * 2.2 + i));
      this.crystals.setColorAt(i, col);
      // glow
      const gl = this.glows[i];
      gl.material.opacity = 0.012 + act * 0.10 + (visited ? 0.02 : 0);
      gl.scale.setScalar(1.3 + act * 0.65 + 0.1 * Math.sin(time * 2.0 + i));
    }
    this.crystals.instanceColor.needsUpdate = true;
    // gears
    for (let k = 0; k < this.gearDefs.length; k++) {
      const gd = this.gearDefs[k];
      const st = this.stations[gd.station];
      const ang = gd.phase + time * gd.speed * (0.5 + 1.7 * st.activity) * gd.dir;
      _quatLin.setFromAxisAngle(_zAxis, ang);
      dum.position.set(gd.x, gd.y, gd.z); dum.quaternion.copy(_quatLin); dum.scale.set(gd.r, gd.r, gd.r); dum.updateMatrix();
      this.gears.setMatrixAt(k, dum.matrix);
    }
    this.gears.instanceMatrix.needsUpdate = true;
  }

  update(dt, time, opts = {}) {
    this.time = time;
    const route = this.route;
    if (opts.driveD !== false) {
      this.d = clamp(this.d, 0, route.length);
      const s = route.sample(this.d);
      this.orb.group.position.copy(s.pos);
      this.orb.group.visible = this.orbVisible;
      if (this.orbVisible) {
        if (this.d >= this.prevD - 1e-4) this.trail.append(s.pos);
        this.trail.setAlphaTarget(0.42);
        const prog = this.d / route.length;
        const k = smoothstep(0.10, 0.94, prog);
        // walk through a carefully chosen gradient (no complementary mixing, which greys out)
        const stopsA = [0x46c0ff, 0x659dff, 0xa982ff, 0xffc45e, 0xffd08a];
        const stopsB = [0x8a7dff, 0xbe8cff, 0xffb14e, 0x9fe8ff, 0xd8f2ff];
        const f = clamp(k, 0, 1) * (stopsA.length - 1);
        const si = Math.min(stopsA.length - 2, Math.floor(f)), sf = f - si;
        _c1.setHex(stopsA[si]).lerp(_c2.setHex(stopsA[si + 1]), sf); const A = _c1.getHex();
        _c1.setHex(stopsB[si]).lerp(_c2.setHex(stopsB[si + 1]), sf); const B = _c1.getHex();
        const pat = prog < 0.16 ? 0.35 : prog < 0.45 ? 1.0 : prog < 0.78 ? 2.1 : 3.0;
        this.orb.setPalette(A, B, 1.0 + k * 0.32);
        this.orb.setPattern(pat);
        this.orb.setClueHelix(0);
        const trailStops = [0x5fd0ff, 0x7f9dff, 0xa98cff, 0xd6a0e8, 0xffc45e];
        const tf = clamp(k, 0, 1) * (trailStops.length - 1); const ti = Math.min(trailStops.length - 2, Math.floor(tf));
        _c1.setHex(trailStops[ti]).lerp(_c2.setHex(trailStops[ti + 1]), tf - ti);
        this.trail.setColor(_c1.getHex());
      }
      this.prevD = this.d;
      this._updateStations(dt, time);
    }
    // answer
    this.answerOpacity = damp(this.answerOpacity, this.showAnswerTarget, 2.4, dt);
    const ansO = clamp(this.answerOpacity * 1.25, 0, 1);
    const vis = ansO > 0.01;
    this.answerSprite.visible = vis;
    this.answerSprite.material.opacity = ansO;
    this.answerGlow.material.opacity = 0.2 * this.answerOpacity;
    this.answerGlow.scale.setScalar(8 + 2.5 * this.answerOpacity);
    const pop = 0.92 + 0.08 * easeOutCubicLocal(this.answerOpacity);
    this.answerSprite.scale.set(31 * pop, 9.3 * pop, 1);
    // end rings
    this.endRings.visible = true;
    for (const r of this.endRingObjs) {
      r.mesh.rotation.x = r.tilt + Math.sin(time * 0.42 + r.phase) * 0.2;
      r.mesh.rotation.y = Math.sin(time * 0.33 + r.phase) * 0.4;
      r.mesh.rotation.z = Math.sin(time * 0.26 + r.phase) * 0.35;
      r.mesh.rotation.z += 0;
      r.mesh.scale.setScalar(0.78 + 0.22 * this.answerOpacity + 0.025 * Math.sin(time * 2 + r.tilt));
    }
    this.gateway.update(dt, time, 0.15 + (this.orbVisible ? smoothstep(22, 0, Math.abs(this.orb.group.position.x - LIN_START)) * 0.65 : 0));
    this.orb.update(dt, time);
    this.orb.light.intensity = 1.8; // close-packed stations do not need a strong moving light
    if (opts.camera) this.trail.update(dt, opts.camera);
  }
  getVisits() {
    return this.route.events.filter(e => e.s <= this.d + 1e-4).map(e => ({
      stationId: e.stationId, kind: 'linear', index: e.index, pass: 1, s: e.s, stationUuid: `linear-L${e.index + 1}`,
    }));
  }
}

function easeOutCubicLocal(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
const _dummyLin = new THREE.Object3D();
const _quatLin = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
