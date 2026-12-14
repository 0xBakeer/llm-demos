// Inside the Loop — How AI Thinks Twice
// Main orchestration: guided story, camera choreography, free exploration, input, debug API.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWorld } from './world.js';
import { Post } from './post.js';
import {
  clamp, lerp, smoothstep, easeInOutCubic, easeOutCubic, easeInOutSine, damp, TAU,
  PASS_COLORS, LINEAR_CENTER, RING_R, RING_CZ, ORB_Y, DECODER_X,
} from './core.js';
import { GATE_DEFS } from './kit.js';
import { STAGE_POS } from './questions.js';
import { RibbonTrail } from './orb.js';
import { MusicEngine } from './music.js';

// ============================================================================
// STORY — seven chapters, 118.5 seconds, every caption at most two sentences
// ============================================================================
const STORY = [
  {
    id: 1, title: 'A Simple Question', short: 'Question', beats: [
      { id: '1.1', dur: 5.0, cap: 'A bat is hanging upside down inside a cave. What kind of bat is it?' },
      { id: '1.2', dur: 5.5, cap: 'Some words can mean different things. How does an AI work out what you mean?' },
      { id: '1.3', dur: 5.0, cap: "An AI turns your words into glowing pieces of information. Let's follow them into the machine!" },
    ],
  },
  {
    id: 2, title: 'How a Regular AI Works', short: 'Straight line', beats: [
      { id: '2.1', dur: 5.0, cap: 'Imagine a long line of workshops. Each workshop does something to the information and passes it to the next.' },
      { id: '2.2', dur: 4.5, cap: 'Every station has its own special machinery, and each one is used just once.' },
      { id: '2.3', dur: 4.5, cap: 'When the information reaches the last station, an answer appears.' },
    ],
  },
  {
    id: 3, title: 'What If We Reused the Workshops?', short: 'Reuse', beats: [
      { id: '3.1', dur: 3.6, cap: 'What if the same workshops could work on the information more than once?' },
      { id: '3.2', dur: 3.4, cap: 'A second island shows another way: a giant circular railway through the same middle workshops.' },
      { id: '3.3', dur: 3.0, cap: 'The sphere comes around the circle, and a switch sends it back through the loop instead of straight to the exit.' },
      { id: '3.4', dur: 3.0, cap: 'Same workshops — used more than once.' },
    ],
  },
  {
    id: 4, title: 'The Three Loops', short: 'Three loops', beats: [
      { id: '4.1', dur: 4.5, cap: 'Six entrance stations prepare the information. Each one is used once.' },
      { id: '4.2', dur: 6.5, cap: 'The model begins working with the information. This is the first journey around the same twelve middle workshops.' },
      { id: '4.3', dur: 6.5, cap: 'The same machinery works again, using information from its previous journey.' },
      { id: '4.4', dur: 5.5, cap: 'The model gets another opportunity to process what it already knows.' },
      { id: '4.5', dur: 4.5, cap: 'After the third journey, the switch finally opens the exit route. Six final stations will finish the job.' },
    ],
  },
  {
    id: 5, title: 'What Gets Passed Between Loops?', short: 'Clues', beats: [
      { id: '5.1', dur: 4.0, cap: 'Between journeys, a tiny mechanical courier carries a glowing notebook of useful patterns from the last pass.' },
      { id: '5.2', dur: 3.8, cap: 'At every workshop, a little gate decides how much of that information should come in. Some open wide, some slightly, some stay shut.' },
      { id: '5.3', dur: 3.7, cap: "The model has learned how much of that information to use. The notebook is only a picture — the AI doesn't really write notes." },
    ],
  },
  {
    id: 6, title: 'Why Is This Clever?', short: 'Clever?', beats: [
      { id: '6.1', dur: 4.5, cap: 'You can build more workshops, or you can use some of the same workshops again.' },
      { id: '6.2', dur: 4.0, cap: 'The longer factory needs 48 separate stations. Inkling 2 Mini reaches 48 visits with only 24.' },
      { id: '6.3', dur: 3.75, cap: 'Reusing workshops can reduce how much machinery you need. But traveling through them again still takes time and work.' },
      { id: '6.4', dur: 3.75, cap: 'This picture is only about sharing parts. It does not prove two models have equal intelligence, speed, memory use or performance.' },
    ],
  },
  {
    id: 7, title: 'The Answer', short: 'The answer', beats: [
      { id: '7.1', dur: 4.0, cap: 'Back to our question: which bat did you mean?' },
      { id: '7.2', dur: 4.3, cap: 'The information enters an extraordinary decoding machine. Rings turn, crystals light up, and an answer appears.' },
      { id: '7.3', dur: 4.2, cap: 'The living bat unfolds its wings and wakes up. The wooden bat quietly disappears.' },
      { id: '7.4', dur: 3.8, cap: 'It soars through the same workshops that helped find the answer.' },
      { id: '7.5', dur: 4.7, cap: 'Sometimes, intelligence comes from using the same tools in a smarter way.' },
    ],
  },
];
let acc = 0;
for (const ch of STORY) {
  ch.start = acc; ch.dur = 0;
  for (const b of ch.beats) { b.start = acc; ch.dur += b.dur; acc += b.dur; }
  ch.dur = ch.beats.reduce((s, b) => s + b.dur, 0);
}
const TOTAL = acc;

function locateTime(t) {
  t = clamp(t, 0, TOTAL);
  let ci = 0;
  for (let i = 0; i < STORY.length; i++) { if (t >= STORY[i].start - 1e-9) ci = i; }
  const ch = STORY[ci];
  let bi = ch.beats.length - 1;
  for (let i = 0; i < ch.beats.length; i++) { if (t < ch.beats[i].start + ch.beats[i].dur - 1e-9) { bi = i; break; } }
  const b = ch.beats[bi];
  const bt = clamp(t - b.start, 0, b.dur);
  return { ci, bi, beat: b, beatT: bt, u: clamp(bt / b.dur, 0, 1), chTime: t - ch.start, chDur: ch.dur };
}

const QUESTIONS = {
  bat: {
    sky: 'A bat is hanging upside down inside a cave.<br>What kind of bat is it?',
    q: '“A bat is hanging upside down inside a cave. What kind of bat is it?”',
    explain: 'A furry animal that flies at night? Or a smooth wooden bat you swing in a baseball game? The same word paints two completely different pictures.',
  },
  mouse: {
    sky: 'A mouse ran across the desk and hid behind the cup.<br>Which kind of mouse is it?',
    q: '“A mouse ran across the desk and hid behind the cup. Which kind of mouse is it?”',
    explain: 'A little animal with whiskers? Or the gadget that moves your cursor? The desk is a clue — but both meanings are still possible.',
  },
  bank: {
    sky: 'She sat on the bank and watched the river go by.<br>Which kind of bank is it?',
    q: '“She sat on the bank and watched the river go by. Which kind of bank is it?”',
    explain: 'The grassy edge of a river? Or a place that keeps money? Here the river is the clue that points to the muddy, grassy meaning.',
  },
  crane: {
    sky: 'A crane rose slowly above the building site.<br>Which kind of crane is it?',
    q: '“A crane rose slowly above the building site. Which kind of crane is it?”',
    explain: 'A tall white bird? Or a tall machine for lifting steel? The building site is the clue that points to the construction machine.',
  },
  ring: {
    sky: 'The ring made everyone in the room look up.<br>Which kind of ring is it?',
    q: '“The ring made everyone in the room look up. Which kind of ring is it?”',
    explain: 'A circle of gold for a finger? Or the sound of a telephone? You can’t see a sound, so “made everyone look up” points to the ringing phone.',
  },
};

// ============================================================================
// DOM helpers
// ============================================================================
const $ = (id) => document.getElementById(id);
const el = {
  preloader: $('preloader'), preloadStatus: $('preloadStatus'), ui: $('ui'), restoreUiHint: $('restoreUiHint'),
  chapterRail: $('chapterRail'), curiousBtn: $('curiousBtn'), exploreBtn: $('exploreBtn'), hideBtn: $('hideBtn'),
  skyQuestion: $('skyQuestion'), skyQuestionText: $('skyQuestionText'), compareCard: $('compareCard'),
  stageLabelL: $('stageLabelL'), stageLabelR: $('stageLabelR'), stageLabelLText: $('stageLabelLText'), stageLabelRText: $('stageLabelRText'),
  journeyTag: $('journeyTag'), journeyTagText: $('journeyTagText'), answerBig: $('answerBig'), answerBigText: $('answerBigText'),
  gateHover: $('gateHover'), gateInfo: $('gateInfo'), gateInfoTitle: $('gateInfoTitle'), gateInfoText: $('gateInfoText'), gateInfoEyebrow: $('gateInfoEyebrow'), gateCloseBtn: $('gateCloseBtn'),
  captionCard: $('captionCard'), capChapter: $('capChapter'), capTitle: $('capTitle'), captionText: $('captionText'), capProgressBar: $('capProgressBar'),
  endActions: $('endActions'), endExploreBtn: $('endExploreBtn'), endReplayBtn: $('endReplayBtn'),
  prevBtn: $('prevBtn'), playBtn: $('playBtn'), playIcon: $('playIcon'), nextBtn: $('nextBtn'), replayBtn: $('replayBtn'), fsBtn: $('fsBtn'), chapterCounter: $('chapterCounter'), musicBtn: $('musicBtn'),
  explorePanel: $('explorePanel'), expCloseBtn: $('expCloseBtn'), expBody: $('expBody'),
  loopSeg: $('loopSeg'), loopBadge: $('loopBadge'), loopBadgeText: $('loopBadgeText'), loopMidVisits: $('loopMidVisits'), loopTotalVisits: $('loopTotalVisits'), loopFormula: $('loopFormula'), loopNote: $('loopNote'),
  followSeg: $('followSeg'), followToggle: $('followToggle'), followToggleText: $('followToggleText'), followDesc: $('followDesc'),
  morphBtn: $('morphBtn'), morphBtnText: $('morphBtnText'), morphReadout: $('morphReadout'), morphNote: $('morphNote'),
  cluesToggle: $('cluesToggle'), cluesStateText: $('cluesStateText'), cluesDesc: $('cluesDesc'), viewDeckBtn: $('viewDeckBtn'), viewFactoryBtn: $('viewFactoryBtn'),
  questionChips: $('questionChips'), expQuestionText: $('expQuestionText'), expQuestionExplain: $('expQuestionExplain'), questionFactoryBtn: $('questionFactoryBtn'),
  xrayToggle: $('xrayToggle'), xrayStateText: $('xrayStateText'), xrayDesc: $('xrayDesc'),
  speedSeg: $('speedSeg'), slowPauseBtn: $('slowPauseBtn'), stepBtn: $('stepBtn'), slowReadout: $('slowReadout'),
  statusStation: $('statusStation'), statusLoops: $('statusLoops'), statusReuse: $('statusReuse'),
  curious: $('curious'), curiousCloseBtn: $('curiousCloseBtn'), toast: $('toast'),
  railItems: Array.from(document.querySelectorAll('.rail-item')),
  expTabs: Array.from(document.querySelectorAll('.exp-tab')),
  expPanes: Array.from(document.querySelectorAll('.exp-pane')),
  loopBtns: Array.from(document.querySelectorAll('#loopSeg button')),
  followBtns: Array.from(document.querySelectorAll('#followSeg button')),
  qChips: Array.from(document.querySelectorAll('#questionChips .q-chip')),
  speedBtns: Array.from(document.querySelectorAll('#speedSeg button')),
};

// ============================================================================
// Boot
// ============================================================================
const ICON_PLAY = '<path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l11-6.8c.6-.4.6-1.3 0-1.7l-11-6.8c-.7-.4-1.6.1-1.6.8z"/>';
const ICON_PAUSE = '<rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/>';
const ICON_REPLAY = '<path d="M12 5a7 7 0 1 0 6.7 9h-2.2A5 5 0 1 1 12 7c1.4 0 2.7.6 3.6 1.5L13 11h7V4l-2.4 2.4A8.9 8.9 0 0 0 12 4z"/>';

async function init() {
  // Boot stays synchronous (no early awaits): procedural labels use local system
  // font stacks, and the first complete frame is rendered before the module yields.
  // That guarantees a finished first paint and lets frozen-rAF smoke harnesses read
  // real pixels instead of racing an asynchronous build.
  const canvas = $('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.95;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.4, 6500);
  camera.position.set(0, 34, 104); camera.lookAt(0, 29.6, 46);

  el.preloadStatus.textContent = 'Building the floating factory…';
  const W = createWorld(scene, renderer);
  const loop = W.loop, linear = W.linear, stage = W.questionStage, loopIsland = W.loopIsland, linearIsland = W.linearIsland, sky = W.sky;
  const post = new Post(renderer, scene, camera);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enabled = false; controls.enableDamping = true; controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.55; controls.zoomSpeed = 0.8; controls.panSpeed = 0.55;
  controls.minDistance = 11; controls.maxDistance = 260; controls.maxPolarAngle = Math.PI * 0.495; controls.screenSpacePanning = false;
  controls.addEventListener('start', () => { if (app.mode === 'explore' && !app.followActive) document.body.dataset.cursor = 'grabbing'; });
  controls.addEventListener('end', () => { if (app.mode === 'explore' && !app.followActive) document.body.dataset.cursor = 'grab'; });

  const heroTrail = new RibbonTrail(scene, { color: 0xffcf78, maxPoints: 420, width: 0.6, minStep: 0.9 });
  heroTrail.setAlphaTarget(0.72);
  heroTrail.mesh.visible = false;
  heroTrail.mesh.renderOrder = 3;

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  const app = {
    ready: false, mode: 'guided', guidedTime: 0, chapterIndex: 0, beatIndex: 0, lastLoc: null,
    playing: true, ended: false, afterEndT: 0, simTime: 0, realTime: 0,
    gateFocus: -1, hoverGate: -1, uiHidden: false, curiousOpen: false,
    pausedByCurious: false, explorePausedByCurious: false,
    // explore
    loopCount: 3, loopLooped: true, cluesOn: true, xrayOn: false, morphBusy: false, exploreD: 0, exploreLinger: 0, exploreRuns: 0,
    explorePaused: false, stepTween: null, speed: 1, selectedExp: 1, followActive: false, followMode: 'cinematic', questionType: 'mouse',
    exploreView: 'factory', explorePresetPos: new THREE.Vector3(10, 54, 136), explorePresetLook: new THREE.Vector3(0, 8, 4), explorePresetFov: 40, explorePresetAp: 0.00003,
    gatePrevView: null, exploreSnapCam: false, savedGuided: null, exploreUnlocked: false,
    // camera
    camPos: new THREE.Vector3(0, 34, 104), camLook: new THREE.Vector3(0, 29.6, 46), camFov: 40, camAp: 0.00004, camMb: 0.0032,
    camLambda: 2.6, snapCamera: true, followRoll: 0, followBlend: 1, followBlendDur: 1.0, followFromPos: new THREE.Vector3(), followFromLook: new THREE.Vector3(), followFromFov: 40,
    camTween: { active: false, t: 0, dur: 1.6, fromPos: new THREE.Vector3(), fromLook: new THREE.Vector3(), toPos: new THREE.Vector3(), toLook: new THREE.Vector3(), fov0: 40, fov1: 40, ap: 0.00003 },
    // outputs for world, overlay, DOM
    desired: { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40, ap: 0.00004, mb: 0.0032 },
    overlay: { skyQ: false, skyQKey: 'bat', stageKey: 'bat', answer: false, answerText: 'A flying animal.', compare: false, journey: { show: false, text: '', color: '#7fdcff', anchor: new THREE.Vector3(), paused: false } },
    hideStationLabels: false,
    stageOpts: { batPose: 0, batInverted: 1, batFlap: false, batFlapSpeed: 2.2 },
    forceOrbVisible: null, forcedSwitchExit: undefined,
    currentCaptionKey: '', captionTimer: 0, captionShownKey: '', captionPendingKey: '',
    activeFocus: 0, effectiveFocus: 60,
    // pointer
    pointer: { x: 0, y: 0, downX: 0, downY: 0, downT: 0, down: false, moved: 0 },
  };
  // expose early for debugging
  const debug = { THREE, renderer, scene, camera, world: W, post, controls, app, STORY, TOTAL, ready: false };
  window.__loop = debug;

  // -------------------------------------------------------------------------
  // Camera math helpers
  // -------------------------------------------------------------------------
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _fwd = new THREE.Vector3(), _q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const orbitPos = (cx, cz, angleDeg, radius, height, out) => {
    const a = angleDeg * Math.PI / 180;
    return out.set(cx + Math.sin(a) * radius, height, cz + Math.cos(a) * radius);
  };
  const setDesired = (px, py, pz, lx, ly, lz, fov, ap = 0.00003, mb = 0.0032) => {
    app.desired.pos.set(px, py, pz); app.desired.look.set(lx, ly, lz); app.desired.fov = fov; app.desired.ap = ap; app.desired.mb = mb;
  };
  const orbWorldPos = (which = 'loop', d = null, out = _v4) => {
    if (which === 'loop') {
      const dd = d === null ? loop.d : d;
      const s = loop._currentRoute().sample(dd).pos;
      return out.set(s.x, s.y + loopIsland.group.position.y, s.z);
    }
    const dd = d === null ? linear.d : d;
    const s = linear.route.sample(dd).pos;
    return out.set(s.x + LINEAR_CENTER.x, s.y + LINEAR_CENTER.y, s.z + LINEAR_CENTER.z);
  };
  const addWorld = (v, pos, add) => v.set(pos.x + add[0], pos.y + add[1], pos.z + add[2]);
  // On narrow/portrait screens, pull the camera back so horizontal compositions still fit.
  const narrowFit = (aspect) => clamp(1.42 / Math.max(aspect, 0.35), 1, 3.05);
  const fitPos = (pos, look, aspect, out) => out.copy(pos).sub(look).multiplyScalar(narrowFit(aspect)).add(look);
  let _fitTmp = new THREE.Vector3();
  // For free exploration on portrait phones the panel is a bottom sheet: lift the subject into the visible top area.
  function fitExploreTargets(pos, look, aspect, fov, outPos, outLook) {
    fitPos(pos, look, aspect, outPos); outLook.copy(look);
    if (aspect < 0.82) {
      const dist = outPos.distanceTo(outLook);
      const dy = 0.21 * 2 * dist * Math.tan((fov * Math.PI / 180) / 2);
      outPos.y -= dy; outLook.y -= dy;
    }
  }

  // -------------------------------------------------------------------------
  // Chapter preparation
  // -------------------------------------------------------------------------
  function resetCommon() {
    loop.orb.setFirstPerson(false);
    loop.cluesOn = true; app.cluesOn = true;
    loop.decoderBoost = 0; loop.gatewayBoost = 0.15; loop.observatoryBoost = 0; loop.deckBoost = 0;
    loop.switchState = 0; loop.xrayTarget = 0;
    if (loop.xrayApplied) { loop.setXray(false); }
    loop.xrayOn = false; loop.xrayTarget = 0; loop.xrayAmt = 0; app.xrayOn = false;
    loop.morph.active = false;
    loop.morphLambda = 1;
    loop._applyStationMorph(1, 0);
    loop.track.setLoopness(1, true);
    loop.root.visible = true;
    loopIsland.group.visible = true; loopIsland.group.position.set(0, 0, 0);
    linearIsland.group.visible = false; linearIsland.group.position.copy(LINEAR_CENTER);
    linear.setOrbVisible(true);
    linear.setShowAnswer(false);
    W.compareLabels.forEach(l => { l.visible = false; l.material.opacity = 0; });
    W.wordFlux.update(0, 0, 0, false);
    W.heroBat.group.visible = false;
    stage.group.visible = false; stage.show('bat'); stage.setWoodOpacity(1);
    app.forceOrbVisible = null; app.forcedSwitchExit = undefined;
    app.stageOpts = { batPose: 0, batInverted: 1, batFlap: false, batFlapSpeed: 2.2 };
    app.overlay.skyQ = false; app.overlay.answer = false; app.overlay.compare = false; app.overlay.journey.show = false;
    closeGateFocus(false);
  }

  function prepareChapter(ci, opts = {}) {
    const ch = STORY[ci];
    app.chapterIndex = ci; app.beatIndex = 0; app.ended = false; app.afterEndT = 0; app.camLambda = opts.lambda ?? 2.4;
    document.body.classList.remove('ended', 'gate-focus');
    loop.loopCount = 4; // force rebuild below to 3
    resetCommon();
    // reset all step/gate state
    app.stepTween = null; app.exploreLinger = 0;
    if (ci === 0) {
      loop.loopCount = 3; loop.route = loop.route;
      loop.setLoopCount(3); loop.resetJourney(3, 0);
      loop.orbVisible = false; loop.orb.group.visible = false;
      stage.group.visible = true; stage.show('bat'); stage.setWoodOpacity(1);
      app.stageOpts = { batPose: 0, batInverted: 1, batFlap: false, batFlapSpeed: 2.2 };
      setDesired(0, 34, 104, 0, 29.6, 46, 40, 0.000026, 0.0028);
    } else if (ci === 1) {
      loopIsland.group.visible = false; linearIsland.group.visible = true; linearIsland.group.position.copy(LINEAR_CENTER);
      linear.setOrbVisible(true); linear.resetOrb(0); linear.setShowAnswer(false);
      setDesired(-228, 78, 186, -282, 2, 0, 42, 0.000014, 0.0024);
    } else if (ci === 2) {
      loopIsland.group.visible = true; loopIsland.group.position.set(0, -88, 0);
      linearIsland.group.visible = true; linearIsland.group.position.copy(LINEAR_CENTER);
      linear.setOrbVisible(true); linear.resetOrb(linear.route.length * 0.88); linear.setShowAnswer(true);
      loop.resetJourney(2, 40); loop.orbVisible = false; loop.orb.group.visible = false;
      setDesired(-166, 26, 68, -160, 3, 0, 42, 0.00002, 0.0028);
    } else if (ci === 3) {
      loop.resetJourney(3, 0); loop.orbVisible = true; loop.orb.group.visible = true;
      setDesired(-68, 36, 98, -72, 8, 27, 41, 0.00003, 0.003);
    } else if (ci === 4) {
      loop.resetJourney(3, 0); loop.prefillTrails(); loop.orbVisible = false; loop.orb.group.visible = false; loop.deckBoost = 1.2;
      loop.deck.gates.forEach(g => { g.targetOpen = g.baseOpen; g.hoverTarget = 0; g.hover = 0; });
      setDesired(0, 26, 104, 0, 10.6, 58.5, 38, 0.000028, 0.0034);
    } else if (ci === 5) {
      loop.resetJourney(3, 0); loop.orbVisible = true; loop.orb.group.visible = true;
      linearIsland.group.visible = true; linearIsland.group.position.copy(LINEAR_CENTER);
      linear.resetOrb(0); linear.setOrbVisible(true); linear.setShowAnswer(false);
      W.compareLabels.forEach(l => { l.visible = true; l.material.opacity = 0; });
      setDesired(-126, 176, 494, -146, 18, 0, 42, 0.000012, 0.0022);
    } else if (ci === 6) {
      loop.resetJourney(3, 0); loop.prefillTrails(); loop.orbVisible = false; loop.orb.group.visible = false;
      stage.group.visible = true; stage.show('bat'); stage.setWoodOpacity(1);
      app.stageOpts = { batPose: 0, batInverted: 1, batFlap: false, batFlapSpeed: 2.2 };
      app.overlay.skyQ = true; app.overlay.skyQKey = 'bat';
      setDesired(0, 34, 104, 0, 29.6, 46, 40, 0.000026, 0.0028);
    }
    heroTrail.clear(); heroTrail.setAlphaTarget(0.72);
    app.overlay.journey.show = false;
    app.overlay.skyQ = false; app.overlay.answer = false; app.overlay.compare = false;
    if (ci === 0 || ci === 6) { app.overlay.skyQ = true; app.overlay.skyQKey = 'bat'; }
    app.camPos.copy(app.desired.pos); app.camLook.copy(app.desired.look); app.camFov = app.desired.fov; app.camAp = app.desired.ap; app.camMb = app.desired.mb;
    app.snapCamera = true;
    // reset UI overlay cache to force refresh
    app.captionShownKey = ''; app.captionPendingKey = ''; el.captionCard.classList.remove('switching');
    const last = ch.beats[ch.beats.length - 1];
    if (ci === 2) { loop.loopCount = 2; loop.route = loop._currentRoute(); }
    void last;
  }

  // -------------------------------------------------------------------------
  // Guided scene updates
  // -------------------------------------------------------------------------
  const CH7 = { launchLead: 0.58, heroStarted: false };
  function heroIntroCurve() {
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(-24, 33.3, 48.0), new THREE.Vector3(-34, 33.0, 57.0), new THREE.Vector3(-54, 28.2, 54.0),
      new THREE.Vector3(-74, 18.2, 40.0), new THREE.Vector3(-86, 8.2, 25.5), new THREE.Vector3(-68, 9.6, 25.5),
      new THREE.Vector3(-40, 9.8, 25.5), new THREE.Vector3(-12, 10.8, 25.8), new THREE.Vector3(0.6, 15.5, 26.3),
      new THREE.Vector3(7.97, 18.82, 25.46),
    ], false, 'catmullrom', 0.4);
  }
  const HERO_INTRO = heroIntroCurve();
  const HERO_INTRO_DUR = 4.25, HERO_ORBIT_R = 31, HERO_ORBIT_Y = 18.2, HERO_ORBIT_S0 = 0.26;
  const HERO_LAUNCH_LOCAL = 0.58 * STORY[6].beats[2].dur; // seconds into beat 7.3
  const HERO_LAUNCH_ABS = STORY[6].beats[2].start - STORY[6].start + HERO_LAUNCH_LOCAL;

  function heroFlightPose(tau, outPos, outTan) {
    if (tau <= 0) { outPos.copy(HERO_INTRO.getPointAt(0)); outTan.copy(HERO_INTRO.getTangentAt(0.02)); return 0; }
    if (tau < HERO_INTRO_DUR) {
      const u = clamp(tau / HERO_INTRO_DUR, 0.001, 0.999);
      outPos.copy(HERO_INTRO.getPointAt(u)); outTan.copy(HERO_INTRO.getTangentAt(u)); return 0;
    }
    const s = HERO_ORBIT_S0 + (tau - HERO_INTRO_DUR) * 0.62;
    const phi = Math.PI / 2 - s;
    outPos.set(Math.cos(phi) * HERO_ORBIT_R, HERO_ORBIT_Y + 1.25 * Math.sin(2 * s), RING_CZ + Math.sin(phi) * HERO_ORBIT_R);
    const v = 0.62;
    outTan.set(Math.sin(phi) * v, 2.5 * Math.cos(2 * s) * v, Math.cos(phi) * v).normalize();
    return 1;
  }
  function updateHeroBat(tau) {
    const pos = _v.set(0, 0, 0), tan = _v2.set(0, 0, 0);
    heroFlightPose(tau, pos, tan);
    const yaw = Math.atan2(tan.x, tan.z);
    const pitch = -Math.asin(clamp(tan.y, -0.85, 0.85)) * 0.72;
    const bat = W.heroBat;
    bat.group.position.copy(pos);
    bat.group.rotation.set(pitch, yaw, 0, 'YXZ');
    app.heroPos.copy(pos); app.heroTan.copy(tan);
    app.heroActive = true;
  }
  app.heroPos = new THREE.Vector3(); app.heroTan = new THREE.Vector3(1, 0, 0); app.heroActive = false;
  function heroChasePose(outPos, outLook, outTan) {
    const bp = app.heroPos, T = app.heroTan;
    const side = _v3.set(-T.z, 0, T.x); // camera sits on the front/south side of travel when heading east
    const sl = Math.hypot(side.x, side.z) || 1; side.multiplyScalar(1 / sl);
    outPos.set(bp.x - T.x * 15.5 + side.x * 6.4, bp.y - T.y * 15.5 + 6.6, bp.z - T.z * 15.5 + side.z * 6.4);
    outLook.set(bp.x + T.x * 4.4, bp.y + T.y * 4.4 + 0.3, bp.z + T.z * 4.4);
    return T;
  }
  app.heroPos = new THREE.Vector3(); app.heroTan = new THREE.Vector3(1, 0, 0); app.heroActive = false;

  function loopMetrics3() { const m = loop._metrics(); return m; }

  function updateCh1(loc, dt, worldDt) {
    const bi = loc.bi, u = loc.u;
    loop.orbVisible = false; loop.d = 0; loop.cluesOn = true; loop.gatewayBoost = 0.15;
    app.overlay.stageKey = 'bat';
    app.stageOpts = { batPose: 0, batInverted: 1, batFlap: false, batFlapSpeed: 2.2 };
    if (bi === 0) {
      stage.group.visible = true; stage.setWoodOpacity(1);
      app.overlay.skyQ = true; app.overlay.skyQKey = 'bat';
      setDesired(Math.sin(app.simTime * 0.16) * 1.2, 33.8 - u * 0.25, 102 - u * 3, 0, 30.6, 46, 40, 0.000026, 0.0030);
      app.camLambda = 2.0;
    } else if (bi === 1) {
      stage.group.visible = true; stage.setWoodOpacity(1);
      app.overlay.skyQ = true;
      const e = easeInOutSine(u);
      setDesired(lerp(-3.4, 3.4, e), 33.0 - Math.sin(u * Math.PI) * 0.45, lerp(98.6, 92.2, u), lerp(-8.6, 8.6, e), lerp(31.3, 31.0, u), 46.5, 39.5, 0.00003, 0.0032);
      app.camLambda = 1.8;
    } else {
      stage.group.visible = u < 0.34;
      app.overlay.skyQ = u < 0.16;
      W.wordFlux.update(worldDt, app.simTime, u * 1.08, true);
      const orbStartT = 0.68;
      if (u > orbStartT) {
        const k = smoothstep(orbStartT, 1.0, u);
        loop.orbVisible = true; loop.d = lerp(0, 15, k);
        loop.gatewayBoost = 0.55 + 0.8 * k;
      } else {
        loop.orbVisible = false; loop.d = 0;
        loop.gatewayBoost = 0.25 + 0.55 * smoothstep(0.3, 0.8, u);
      }
      const e = easeInOutCubic(u);
      setDesired(lerp(3.4, -64, e), lerp(33.0, 24.0, e) + Math.sin(e * Math.PI) * 4.5, lerp(92.2, 68, e),
        lerp(0, -85.5, e), lerp(30.6, 8.4, e), lerp(46, 25.5, e), lerp(40, 38, e), 0.000028, 0.003);
      app.camLambda = 2.1;
    }
  }

  function updateCh2(loc, dt, worldDt) {
    const bi = loc.bi, u = loc.u;
    loopIsland.group.visible = false; linearIsland.group.visible = true; linearIsland.group.position.copy(LINEAR_CENTER);
    linear.setOrbVisible(true); stage.group.visible = false;
    const R = linear.route.length;
    let d;
    if (bi === 0) d = lerp(0, R * 0.30, u);
    else if (bi === 1) d = lerp(R * 0.30, R * 0.78, u);
    else d = lerp(R * 0.78, R, u);
    linear.d = d;
    linear.setShowAnswer(bi === 2 && d > linear.linEvents[47].s + 1.5);
    const op = orbWorldPos('linear', d, _v);
    if (bi === 0) {
      const e = easeInOutSine(u);
      setDesired(lerp(-232, -306, e), lerp(92, 50, e), lerp(208, 114, e), lerp(-280, -336, e), lerp(0, 0.5, e), 0, 42, 0.000014, 0.0024);
      app.camLambda = 1.7;
    } else if (bi === 1) {
      const e = easeInOutSine(u);
      addWorld(_v2, op, [lerp(17, 12, e), lerp(13, 10.5, e), lerp(33, 28, e)]);
      addWorld(_v3, op, [lerp(-4, -1.6, e), 0.9, 0]);
      setDesired(_v2.x, _v2.y, _v2.z, _v3.x, _v3.y, _v3.z, 44, 0.000024, 0.0032); app.camLambda = 2.7;
    } else {
      const e = easeInOutCubic(u);
      addWorld(_v2, op, [12, 14, 30]);
      _v3.set(-150.0, 8.2, 1.0);
      _v4.set(-131, 28, 64);
      const px = lerp(_v2.x, _v4.x, e), py = lerp(_v2.y, _v4.y, e), pz = lerp(_v2.z, _v4.z, e);
      const lx = lerp(op.x, _v3.x, e), ly = lerp(op.y + 0.6, _v3.y, e), lz = lerp(op.z, _v3.z, e);
      setDesired(px, py, pz, lx, ly, lz, lerp(43, 41, e), 0.00002, 0.0028); app.camLambda = 2.1;
    }
  }

  function updateCh3(loc, dt, worldDt) {
    const bi = loc.bi, u = loc.u;
    loopIsland.group.visible = true; linearIsland.group.visible = true; linearIsland.group.position.copy(LINEAR_CENTER);
    stage.group.visible = false;
    linear.setOrbVisible(true);
    const Rlin = linear.route.length;
    if (bi === 0) {
      const rev = easeInOutCubic(clamp((u - 0.24) / 0.76, 0, 1));
      loopIsland.group.position.y = lerp(-90, -16, rev);
      linear.d = lerp(Rlin * 0.88, Rlin, u); linear.setShowAnswer(u < 0.45);
      loop.orbVisible = false; loop.orb.group.visible = false;
      const e = easeInOutCubic(u);
      _v.set(-178, 28, 70); _v2.set(-132, 150, 438); _v3.set(-172, 3, 0); _v4.set(-146, 4, 0);
      const p = _v.lerp(_v2, e); const l = _v3.lerp(_v4, e);
      setDesired(p.x, p.y + Math.sin(e * Math.PI) * 14, p.z, l.x, l.y, l.z, 42, 0.000016, 0.0024); app.camLambda = 2.0;
    } else if (bi === 1) {
      loopIsland.group.position.y = lerp(-16, 0, easeOutCubic(u));
      linear.d = Rlin; linear.setShowAnswer(false);
      loop.orbVisible = false; loop.orb.group.visible = false;
      const e = easeInOutSine(u);
      setDesired(lerp(-132, -119, e), lerp(150, 122, e), lerp(438, 382, e), lerp(-146, -112, e), lerp(4, 8, e), 0, 42, 0.000014, 0.0022); app.camLambda = 2.0;
    } else if (bi === 2) {
      loopIsland.group.position.y = 0; linear.d = Rlin; linear.setShowAnswer(false);
      loop.orbVisible = true;
      const m = loop._metrics();
      const d0 = 40, d1 = m.entryLen + m.ringLen + 34;
      loop.d = lerp(d0, d1, u);
      // the lever points to the exit at first, then swings back to the loop just before the sphere returns to the junction
      app.forcedSwitchExit = u < 0.78;
      const e = easeInOutCubic(u);
      setDesired(lerp(-102, 26, e), lerp(98, 43, e), lerp(272, 106, e), lerp(-94, 0, e), lerp(8, 7, e), lerp(0, 8, e), 42, 0.000022, 0.0028); app.camLambda = 2.0;
    } else {
      loopIsland.group.position.y = 0; linear.d = Rlin; linear.setShowAnswer(false);
      loop.orbVisible = true;
      const m = loop._metrics();
      const d0 = m.entryLen + m.ringLen + 34;
      loop.d = d0 + u * 68;
      app.forcedSwitchExit = false;
      orbitPos(0, 7, lerp(10, -7, easeInOutSine(u)), lerp(114, 104, u), lerp(47, 43, u), _v);
      setDesired(_v.x, _v.y, _v.z, 0, 7.2, 6, 40, 0.00002, 0.0028); app.camLambda = 1.9;
    }
  }

  function updateCh4(loc, dt, worldDt) {
    const bi = loc.bi, u = loc.u;
    loopIsland.group.visible = true; linearIsland.group.visible = false; stage.group.visible = false;
    loop.orbVisible = true;
    const m = loop._metrics();
    const R = loop.route.length;
    let d;
    if (bi === 0) d = lerp(0, m.entryLen, u);
    else if (bi === 1) d = m.entryLen + m.ringLen * u;
    else if (bi === 2) d = m.entryLen + m.ringLen + m.ringLen * u;
    else if (bi === 3) d = m.entryLen + 2 * m.ringLen + m.ringLen * u;
    else d = m.exitStart + (R - m.exitStart) * u;
    loop.d = d;
    app.forcedSwitchExit = bi === 4;
    loop.cluesOn = true;
    loop.observatoryBoost = 0.22 + 0.08 * Math.min(3, bi);
    loop.gatewayBoost = bi === 0 ? 0.25 + 0.35 * (1 - u) : 0.1;
    const op = loop._currentRoute().sample(d).pos;
    const center = _v3.set(0, 6, 3);
    const lerpToOrb = (k, yAdd = 1.0) => _v2.copy(center).lerp(op, k).add(_v4.set(0, yAdd, 0));
    const center2 = _v3.set(0, 0, RING_CZ);
    const sp = loop._currentRoute().sample(d);
    const outw = new THREE.Vector3(sp.pos.x, 0, sp.pos.z - RING_CZ).normalize();
    const tan = sp.tangent;
    if (bi === 0) {
      const e = easeInOutSine(u);
      _v.set(lerp(-66, -26, e), lerp(36, 30, e), lerp(96, 86, e));
      _v4.set(0, 1.4, 0); _v2.copy(op).add(_v4); _v2.x += lerp(7, 3, e);
      setDesired(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 40, 0.00003, 0.0032); app.camLambda = 2.3;
    } else if (bi === 1) {
      const e = easeInOutSine(u);
      const back = lerp(16, 13.5, u), out = lerp(21, 17, e), h = lerp(13, 11, u);
      _v.copy(sp.pos).addScaledVector(outw, out).addScaledVector(tan, -back); _v.y += h;
      _v2.copy(sp.pos).addScaledVector(tan, 3.5); _v2.y += 0.8;
      setDesired(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 43, 0.000024, 0.0032); app.camLambda = 2.8;
    } else if (bi === 2) {
      const e = easeInOutSine(u);
      const back = lerp(16, 13, u), out = lerp(16, 20, e), h = lerp(11, 12.5, u);
      _v.copy(sp.pos).addScaledVector(outw, out).addScaledVector(tan, -back); _v.y += h;
      _v2.copy(sp.pos).addScaledVector(tan, 3.0); _v2.y += 0.7;
      setDesired(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 42, 0.000034, 0.0034); app.camLambda = 2.8;
    } else if (bi === 3) {
      const e = easeInOutSine(u);
      const out = lerp(20, 16.5, e), ahead = lerp(6, 9, u), h = lerp(11.5, 13, u);
      _v.copy(sp.pos).addScaledVector(outw, out).addScaledVector(tan, ahead); _v.y += h;
      _v2.copy(sp.pos).addScaledVector(tan, -2.2); _v2.y += 0.7;
      setDesired(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 43, 0.000024, 0.0032); app.camLambda = 2.8;
    } else {
      const e = easeInOutSine(u);
      _v.set(lerp(3, 54, e), lerp(32, 34, e), lerp(88, 97, e));
      _v4.set(lerp(5, 2, e), 1.3, 0); _v2.copy(op).add(_v4);
      setDesired(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, lerp(41, 40, e), 0.000022, 0.003); app.camLambda = 2.3;
    }
    if (bi >= 1 && bi <= 3) {
      const names = ['First journey', 'Second journey', 'Third journey'];
      const cols = ['#7fdcff', '#c3a2ff', '#ffd48a'];
      app.overlay.journey = { show: true, text: names[bi - 1], color: cols[bi - 1], anchor: _v.set(op.x, op.y + 3.0, op.z), paused: !app.playing && app.gateFocus < 0 };
    } else app.overlay.journey.show = false;
  }

  function updateCh5(loc, dt, worldDt) {
    const bi = loc.bi, u = loc.u;
    loopIsland.group.visible = true; linearIsland.group.visible = false; stage.group.visible = false;
    loop.orbVisible = false; loop.orb.group.visible = false;
    loop.deckBoost = 1.1; loop.cluesOn = true; loop.observatoryBoost = 0.2;
    loop.deck.gates.forEach(g => { g.targetOpen = g.baseOpen; });
    if (app.gateFocus >= 0) {
      const g = loop.deck.gates[app.gateFocus];
      const gx = g.x;
      setDesired(gx + (gx < 0 ? -1.3 : (gx > 0 ? 1.3 : 0)), 12.9, 85.2, gx, 9.85, 59.85, 34, 0.00004, 0.0036);
      app.camLambda = 3.0;
      app.overlay.journey.show = false;
      return;
    }
    if (bi === 0) {
      const e = easeInOutSine(u);
      setDesired(0, lerp(25, 22.2, e), lerp(113, 106, e), 0, 11.4, 58.6, 38, 0.000028, 0.0034); app.camLambda = 2.0;
    } else if (bi === 1) {
      const e = easeInOutSine(u);
      setDesired(0, lerp(21.6, 19.3, e), lerp(104, 99, e), 0, 11.0, 58.8, 38, 0.00003, 0.0034); app.camLambda = 1.8;
    } else {
      const e = easeInOutSine(u);
      setDesired(lerp(2.2, 1.2, e), lerp(19.9, 18.4, e), lerp(98, 93.5, e), lerp(1.5, 1.0, e), 11.0, 59.2, 37.5, 0.00003, 0.0034); app.camLambda = 1.7;
    }
    app.overlay.journey.show = false;
  }

  function updateCh6(loc, dt, worldDt) {
    const bi = loc.bi, u = loc.u, chT = loc.chTime;
    loopIsland.group.visible = true; linearIsland.group.visible = true; linearIsland.group.position.copy(LINEAR_CENTER);
    stage.group.visible = false;
    loop.orbVisible = true; loop.cluesOn = true; loop.deckBoost = 0.15; loop.observatoryBoost = 0.2;
    linear.setOrbVisible(true); linear.setShowAnswer(false);
    const runDur = STORY[5].beats[0].dur + STORY[5].beats[1].dur + STORY[5].beats[2].dur;
    const p = clamp(chT / runDur, 0, 1);
    loop.d = p * loop.route.length;
    linear.d = p * linear.route.length;
    app.forcedSwitchExit = undefined;
    W.compareLabels.forEach(l => { l.material.opacity = smoothstep(0.15, 1.4, chT) * smoothstep(0, 0.7, STORY[5].dur - chT + 0.7); });
    app.overlay.compare = true;
    const e = smoothstep(0, 13.5, chT);
    setDesired(lerp(-129, -146, e), lerp(172, 122, e), lerp(472, 402, e), lerp(-146, -145, e), lerp(17, 10, e), 0, 42, 0.000012, 0.0023); app.camLambda = 1.5;
    app.overlay.journey.show = false;
  }

  function updateCh7(loc, dt, worldDt) {
    const bi = loc.bi, u = loc.u, bt = loc.beatT;
    loopIsland.group.visible = true; linearIsland.group.visible = false;
    loop.cluesOn = true; loop.observatoryBoost = 0.22;
    app.forceOrbVisible = false;
    app.overlay.stageKey = 'bat';
    const chAbs = loc.chTime + (app.ended ? app.afterEndT : 0);
    const flightT = chAbs - HERO_LAUNCH_ABS;
    if (flightT > 0) updateHeroBat(flightT); else { app.heroPos.copy(HERO_INTRO.getPointAt(0)); app.heroTan.copy(HERO_INTRO.getTangentAt(0.02)); }

    if (bi === 0) {
      stage.group.visible = true; stage.setWoodOpacity(1);
      loop.orbVisible = false; loop.decoderBoost = 0.3; loop.deckBoost = 0.25;
      app.overlay.skyQ = true; app.overlay.skyQKey = 'bat'; app.overlay.answer = false;
      app.stageOpts = { batPose: 0, batInverted: 1, batFlap: false, batFlapSpeed: 2.2 };
      W.heroBat.group.visible = false; app.heroActive = false;
      const e = easeInOutSine(u);
      setDesired(0, 33.8 - e * 0.25, 102 - e * 3, 0, 30.6, 46, 40, 0.000026, 0.003); app.camLambda = 1.9;
    } else if (bi === 1) {
      stage.group.visible = true; stage.setWoodOpacity(1);
      app.stageOpts = { batPose: 0, batInverted: 1, batFlap: false, batFlapSpeed: 2.2 };
      W.heroBat.group.visible = false; app.heroActive = false;
      const enter = easeInOutCubic(clamp(u / 0.45, 0, 1));
      const endPos = _v.set(90.5, 7.55, 25.5), center = _v2.set(DECODER_X, 8.35, 25.5);
      loop.orb.group.position.copy(endPos).lerp(center, enter);
      loop.orb.setFirstPerson(false);
      loop.orb.setPalette(0x9fe8ff, 0xffd27a, 1.15 + 0.25 * Math.sin(u * Math.PI));
      loop.orb.setPattern(3); loop.orb.setClueHelix(0);
      loop.orbVisible = false; app.forceOrbVisible = true;
      loop.decoderBoost = 0.45 + 0.8 * smoothstep(0.05, 0.6, u) + 0.2 * Math.sin(u * Math.PI);
      loop.observatoryBoost = 0.4 + 0.4 * smoothstep(0.0, 0.5, u);
      app.overlay.skyQ = u < 0.36; app.overlay.answer = bt > 2.35 && bt < STORY[6].beats[1].dur; app.overlay.answerText = 'A flying animal.';
      const e = easeInOutCubic(clamp(u / 0.42, 0, 1));
      _v.set(0, 33.5, 99); _v2.set(68, 23.5, 83); _v3.set(0, 30.6, 46); _v4.set(DECODER_X, 12.0, 25.5);
      _v.lerp(_v2, e); _v3.lerp(_v4, e);
      setDesired(_v.x, _v.y, _v.z, _v3.x, _v3.y, _v3.z, lerp(40, 36, e), 0.00003, 0.0032); app.camLambda = 2.3;
    } else if (bi === 2) {
      loop.orbVisible = false; loop.orb.group.visible = false;
      loop.decoderBoost = 0.45; loop.deckBoost = 0.18;
      const launchU = CH7.launchLead;
      const pose = smoothstep(0.015, 0.33, u);
      const woodO = 1 - smoothstep(0.17, 0.6, u);
      stage.setWoodOpacity(woodO);
      app.stageOpts = { batPose: pose, batInverted: 1, batFlap: u > 0.08, batFlapSpeed: 2.2, woodTilt: 0 };
      app.overlay.skyQ = false;
      app.overlay.answer = u < 0.23; app.overlay.answerText = 'A flying animal.';
      const launched = u >= launchU;
      W.heroBat.group.visible = launched; app.heroActive = launched;
      stage.group.visible = true;
      app.forceOrbVisible = false;
      const e1 = easeInOutCubic(clamp(u / 0.36, 0, 1));
      _v.set(68, 23.5, 83); _v2.set(0, 33.4, 99.5); _v3.set(DECODER_X, 12.0, 25.5); _v4.set(0, 30.6, 46.2);
      _v.lerp(_v2, e1); _v3.lerp(_v4, e1);
      const k = smoothstep(0.5, 0.98, u);
      if (k > 0) {
        _v2.copy(app.heroPos).add(_v4.set(-5.2, 2.0, 14.0));
        _v.lerp(_v2, k);
        _v3.lerp(app.heroPos, k);
      }
      setDesired(_v.x, _v.y + Math.sin(e1 * Math.PI) * 2.4, _v.z, _v3.x, _v3.y, _v3.z, lerp(36, 42, e1), 0.000026, 0.003); app.camLambda = 2.5;
    } else if (bi === 3) {
      loop.orbVisible = false; loop.orb.group.visible = false;
      loop.decoderBoost = 0.4; loop.deckBoost = 0.18;
      app.overlay.skyQ = false; app.overlay.answer = false;
      stage.group.visible = false;
      W.heroBat.group.visible = true; app.heroActive = true;
      heroChasePose(_v, _v2, _v3);
      setDesired(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 50, 0.000022, 0.003); app.camLambda = 3.0;
    } else {
      loop.orbVisible = false; loop.orb.group.visible = false;
      loop.decoderBoost = 0.36; loop.deckBoost = 0.18; loop.observatoryBoost = 0.42;
      app.overlay.skyQ = false; app.overlay.answer = false;
      stage.group.visible = false;
      W.heroBat.group.visible = true; app.heroActive = true;
      heroChasePose(_v, _v2, _v3);
      _v3.set(8, 56, 144); _v4.set(0, 10.5, 2);
      const e = easeInOutCubic(clamp(u / 0.72, 0, 1));
      _v.lerp(_v3, e); _v2.lerp(_v4, e);
      setDesired(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, lerp(50, 40, e), lerp(0.000022, 0.000018, e), 0.0028); app.camLambda = 2.4;
    }
  }

  function updateGuidedScene(loc, dt, worldDt) {
    const ci = loc.ci, bi = loc.bi;
    app.overlay.answer = false; app.overlay.compare = false; app.overlay.skyQ = false; app.overlay.journey.show = false;
    app.forceOrbVisible = null; app.forcedSwitchExit = undefined;
    app.heroActive = false;
    loop.cluesOn = true; loop.observatoryBoost = 0.2; loop.decoderBoost = 0; loop.deckBoost = 0; loop.gatewayBoost = 0.12;
    if (ci === 0) updateCh1(loc, dt, worldDt);
    else if (ci === 1) updateCh2(loc, dt, worldDt);
    else if (ci === 2) updateCh3(loc, dt, worldDt);
    else if (ci === 3) updateCh4(loc, dt, worldDt);
    else if (ci === 4) updateCh5(loc, dt, worldDt);
    else if (ci === 5) updateCh6(loc, dt, worldDt);
    else updateCh7(loc, dt, worldDt);
    app.hideStationLabels = (ci === 6 && bi >= 3);
    app.lastLoc = loc;
  }

  // -------------------------------------------------------------------------
  // World update (called after scene state has been set)
  // -------------------------------------------------------------------------
  function updateWorld(worldDt, cameraForTrails) {
    loop.update(worldDt, app.simTime, { camera: cameraForTrails, cluesOn: app.cluesOn, switchExit: app.forcedSwitchExit, hideLabels: !!app.hideStationLabels });
    if (app.forceOrbVisible !== null) loop.orb.group.visible = app.forceOrbVisible;
    if (linearIsland.group.visible) linear.update(worldDt, app.simTime, { camera: cameraForTrails });
    if (stage.group.visible) stage.update(worldDt, app.simTime, app.stageOpts || {});
    if (W.heroBat.group.visible && app.heroActive) {
      loop.orb.setFirstPerson(false);
      W.heroBat.update(worldDt, app.simTime, { pose: 1, inverted: 0, flap: true, flapSpeed: 2.6, glide: 0.15 });
      if (W.heroBat.glow) { W.heroBat.glow.material.opacity = 0.24 + 0.08 * Math.sin(app.simTime * 3.0); W.heroBat.glow.position.set(0, 0.1, 0.3); }
      heroTrail.append(_v.set(app.heroPos.x, app.heroPos.y + 0.1, app.heroPos.z));
      heroTrail.setAlphaTarget(0.72);
    } else heroTrail.setAlphaTarget(0);
    heroTrail.update(worldDt, cameraForTrails);
    W.update(worldDt, app.simTime, cameraForTrails);
  }

  // -------------------------------------------------------------------------
  // Guided camera
  // -------------------------------------------------------------------------
  function applyGuidedCamera(dt) {
    const des = app.desired;
    fitPos(des.pos, des.look, camera.aspect, _fitTmp);
    if (app.snapCamera) {
      app.camPos.copy(_fitTmp); app.camLook.copy(des.look); app.camFov = des.fov; app.camAp = des.ap; app.camMb = des.mb; app.snapCamera = false;
    } else {
      const k = 1 - Math.exp(-app.camLambda * dt);
      app.camPos.lerp(_fitTmp, k); app.camLook.lerp(des.look, k); app.camFov = lerp(app.camFov, des.fov, k); app.camAp = lerp(app.camAp, des.ap, k); app.camMb = lerp(app.camMb, des.mb, k);
    }
    camera.position.copy(app.camPos); camera.lookAt(app.camLook); camera.fov = app.camFov; camera.updateProjectionMatrix();
    camera.getWorldDirection(_fwd);
    app.effectiveFocus = Math.max(4, _v2.subVectors(app.camLook, app.camPos).dot(_fwd));
    post.setAperture(app.camAp, app.camMb);
  }

  // -------------------------------------------------------------------------
  // Explore mode
  // -------------------------------------------------------------------------
  // The exploration panel occupies the right edge; presets frame the world in the open left area.
  const EXPLORE_PRESETS = {
    1: { pos: [25, 54, 148], look: [13, 8, 4], fov: 40, ap: 0.000024 },
    2: { pos: [30, 52, 146], look: [15, 8, 4], fov: 40, ap: 0.000024 },
    3: { pos: [21, 58, 142], look: [10, 8, 10], fov: 40, ap: 0.000016 },
    4: { pos: [7.1, 21.8, 104], look: [7.1, 11.0, 58.8], fov: 38, ap: 0.00003 },
    5: { pos: [9.6, 33.4, 104], look: [9.6, 30.4, 46], fov: 40, ap: 0.00003 },
    6: { pos: [25, 54, 148], look: [13, 8, 4], fov: 40, ap: 0.000024 },
    7: { pos: [34, 44, 120], look: [14, 8, 8], fov: 40, ap: 0.00003 },
  };
  const EXPLORE_SPEED = 24;

  function stopFollow(returnCamera = true) {
    if (!app.followActive) return;
    app.followActive = false;
    loop.orb.setFirstPerson(false);
    document.body.classList.remove('following');
    el.followToggleText.textContent = 'Start the ride';
    el.followToggle.classList.add('primary');
    if (app.mode === 'explore' && returnCamera) {
      const p = explorePresetFor(app.selectedExp);
      flyTo(p.pos, p.look, { dur: 1.4, fov: p.fov, ap: p.ap });
    }
  }
  function startFollow() {
    if (app.mode !== 'explore' || loop.morph.active) return;
    if (app.exploreD >= loop._currentRoute().length - 1.5 || app.exploreLinger > 0) resetExploreOrb();
    if (app.explorePaused) setExplorePaused(false);
    app.followActive = true; controls.enabled = false; app.camTween.active = false;
    app.followBlend = 0; app.followBlendDur = 1.05;
    app.followFromPos.copy(camera.position); app.followFromLook.copy(app.camLook); app.followFromFov = camera.fov;
    el.followToggleText.textContent = 'Stop the ride';
    el.followToggle.classList.remove('primary');
    document.body.classList.add('following');
  }
  function resetExploreOrb() {
    loop.resetOrb(0); app.exploreD = 0; app.exploreLinger = 0; app.stepTween = null;
  }
  function explorePresetFor(exp) {
    const p = EXPLORE_PRESETS[exp] || EXPLORE_PRESETS[1];
    return { ...p, pos: new THREE.Vector3(...p.pos), look: new THREE.Vector3(...p.look) };
  }
  function flyTo(pos, look, { dur = 1.5, fov = 40, ap = 0.00003, raw = false } = {}) {
    const t = app.camTween;
    t.active = true; t.t = 0; t.dur = dur;
    t.fromPos.copy(camera.position); t.fromLook.copy(app.camLook); t.fov0 = camera.fov;
    if (raw) { t.toPos.copy(pos); t.toLook.copy(look); } else fitExploreTargets(pos, look, camera.aspect, fov, t.toPos, t.toLook);
    t.fov1 = fov; t.ap = ap;
    controls.enabled = false; app.camLambda = 2.4;
  }
  function arriveAtOrbitTarget() {
    controls.target.copy(app.camLook); controls.enabled = true; controls.update();
    document.body.dataset.cursor = 'grab';
  }
  function setExploreTab(n) {
    n = clamp(n, 1, 7);
    if (app.followActive) stopFollow(false);
    if (app.gateFocus >= 0) closeGateFocus(false);
    app.selectedExp = n; app.exploreView = n === 4 ? 'deck' : (n === 5 ? 'stage' : 'factory');
    // if leaving the courier deck / stage, restore stage visibility & question overlays
    el.expTabs.forEach(b => b.classList.toggle('active', +b.dataset.exp === n));
    el.expPanes.forEach(p => p.classList.toggle('active', +p.dataset.pane === n));
    el.expBody.scrollTop = 0;
    stage.group.visible = n === 5;
    if (n === 5) {
      stage.show(app.questionType); app.overlay.skyQ = true; app.overlay.skyQKey = app.questionType; app.overlay.stageKey = app.questionType;
      if (app.xrayOn) { app.xrayOn = false; loop.setXray(false); updateXrayUI(); }
    } else {
      stage.setWoodOpacity(1);
    }
    // gates targets are automatic; cue deck particle system
    const p = explorePresetFor(n);
    app.explorePresetPos.copy(p.pos); app.explorePresetLook.copy(p.look); app.explorePresetFov = p.fov; app.explorePresetAp = p.ap;
    if (n !== 5) app.overlay.skyQ = false;
    flyTo(p.pos, p.look, { dur: 1.5, fov: p.fov, ap: p.ap });
    updateExploreUI();
  }
  function viewDeck() {
    if (app.selectedExp !== 4) setExploreTab(4); else {
      const p = explorePresetFor(4); app.exploreView = 'deck'; app.explorePresetPos.copy(p.pos); app.explorePresetLook.copy(p.look);
      flyTo(p.pos, p.look, { dur: 1.3, fov: p.fov, ap: p.ap });
    }
  }
  function viewFactory() {
    app.exploreView = 'factory';
    const pos = new THREE.Vector3(25, 54, 146), look = new THREE.Vector3(13, 8, 4);
    app.explorePresetPos.copy(pos); app.explorePresetLook.copy(look); app.explorePresetFov = 40; app.explorePresetAp = 0.00003;
    flyTo(pos, look, { dur: 1.4, fov: 40, ap: 0.00003 });
  }
  function enterExplore() {
    if (app.mode === 'explore') return;
    app.savedGuided = { time: app.guidedTime, wasEnded: app.ended, wasPlaying: app.playing };
    if (app.curiousOpen) closeCurious(true);
    closeGateFocus(false);
    app.mode = 'explore';
    document.body.classList.remove('mode-guided', 'gate-focus', 'ended', 'following');
    document.body.classList.add('mode-explore');
    el.exploreBtn.querySelector('.lbl').textContent = 'Guided story';
    el.exploreBtn.title = 'Return to the guided story';
    el.exploreBtn.classList.remove('unlocked');
    // clear guided overlays
    app.overlay.skyQ = false; app.overlay.answer = false; app.overlay.compare = false; app.overlay.journey.show = false;
    W.compareLabels.forEach(l => { l.visible = false; l.material.opacity = 0; });
    W.wordFlux.update(0, 0, 0, false);
    W.heroBat.group.visible = false; app.heroActive = false;
    loop.orb.setFirstPerson(false);
    resetCommonExploreWorld();
    // initial experiment state
    app.selectedExp = 1; app.exploreView = 'factory'; app.loopCount = 3; app.loopLooped = true; app.cluesOn = true; app.xrayOn = false;
    app.explorePaused = false; app.speed = 1; app.followActive = false; app.followMode = 'cinematic'; app.morphBusy = false; app.stepTween = null;
    app.gateFocus = -1; app.gatePrevView = null; app.exploreRuns = 0;
    loop.loopCount = 3; loop.route = loop._currentRoute();
    loop.setLoopCount(3); loop.resetJourney(3, 0); loop.orbVisible = true; loop.orb.group.visible = true;
    loop.cluesOn = true; loop.deck.gates.forEach(g => { g.targetOpen = g.baseOpen; g.hoverTarget = 0; });
    app.exploreD = 0; app.exploreLinger = 0;
    el.expTabs.forEach(b => b.classList.toggle('active', +b.dataset.exp === 1));
    el.expPanes.forEach(p => p.classList.toggle('active', +p.dataset.pane === 1));
    const p = explorePresetFor(1);
    app.explorePresetPos.copy(p.pos); app.explorePresetLook.copy(p.look); app.explorePresetFov = p.fov; app.explorePresetAp = p.ap;
    camTweenFromCurrentTo(p.pos, p.look, p.fov, p.ap, 1.6);
    app.overlay.journey.show = false;
    updateExploreUI(); updateExploreStats(); updateFollowUI(); updateCluesUI(); updateXrayUI(); updateSpeedUI(); updateMorphUI(); updateQuestionUI();
    document.body.dataset.cursor = '';
  }
  function resetCommonExploreWorld() {
    loop.orb.setFirstPerson(false);
    loop.morph.active = false; loop.morphLambda = 1; loop._applyStationMorph(1, 0); loop.track.setLoopness(1, true);
    if (loop.xrayApplied) loop.setXray(false);
    loop.xrayOn = false; loop.xrayTarget = 0;
    loopIsland.group.visible = true; loopIsland.group.position.set(0, 0, 0);
    linearIsland.group.visible = false;
    stage.group.visible = false; stage.show('bat'); stage.setWoodOpacity(1);
    loop.root.visible = true;
    app.forceOrbVisible = null; app.forcedSwitchExit = undefined;
  }
  function camTweenFromCurrentTo(pos, look, fov = 40, ap = 0.00003, dur = 1.6) {
    const t = app.camTween;
    t.active = true; t.t = 0; t.dur = dur;
    t.fromPos.copy(camera.position); t.fromLook.copy(app.camLook); t.fov0 = camera.fov;
    fitExploreTargets(pos, look, camera.aspect, fov, t.toPos, t.toLook); t.fov1 = fov; t.ap = ap;
    controls.enabled = false;
    app.explorePresetPos.copy(t.toPos); app.explorePresetLook.copy(t.toLook); app.explorePresetFov = fov; app.explorePresetAp = ap;
  }
  function exitExplore() {
    if (app.mode !== 'explore') return;
    if (app.curiousOpen) closeCurious(true);
    closeGateFocus(false);
    stopFollow(false);
    app.mode = 'guided';
    controls.enabled = false; app.camTween.active = false; app.stepTween = null; app.followActive = false;
    document.body.classList.remove('mode-explore', 'following', 'gate-focus');
    document.body.dataset.cursor = '';
    el.exploreBtn.querySelector('.lbl').textContent = 'Explore freely';
    el.exploreBtn.title = 'Explore the factory freely at any time';
    // restore guided world
    stage.group.visible = false; stage.setWoodOpacity(1);
    loop.orb.setFirstPerson(false);
    const saved = app.savedGuided || { time: 0, wasEnded: false, wasPlaying: true };
    if (saved.wasEnded) {
      seekToTime(TOTAL, { playing: false, snap: true });
      app.ended = true; app.playing = false; document.body.classList.add('ended'); app.afterEndT = 0; updatePlayIcon();
    } else {
      const loc = locateTime(saved.time);
      const startT = Math.max(STORY[loc.ci].start, saved.time - 0.02);
      prepareChapter(loc.ci);
      app.guidedTime = startT; app.playing = saved.wasPlaying;
      // snap the camera to the chapter's current pose after preparing
    }
    updateRail(); updatePlayIcon(); app.captionShownKey = '';
    if (app.exploreUnlocked) el.exploreBtn.classList.add('unlocked');
  }

  function updateExplorePaused(p) {
    if (app.stepTween) { app.stepTween = null; }
    app.explorePaused = p;
    el.slowPauseBtn.textContent = p ? 'Resume' : 'Pause';
    updatePlayIcon();
  }
  function setExplorePaused(p) { updateExplorePaused(p); }
  function toggleExplorePause() { updateExplorePaused(!app.explorePaused); }

  function stepNextStation() {
    if (app.mode !== 'explore' || loop.morph.active) return;
    if (app.stepTween) return;
    const route = loop._currentRoute();
    if (app.exploreLinger > 0 || app.exploreD >= route.length - 0.05) {
      resetExploreOrb();
    }
    const ev = route.nextEvent(app.exploreD + 0.03);
    if (!ev) return;
    app.explorePaused = true; el.slowPauseBtn.textContent = 'Resume';
    const dur = 0.82;
    app.stepTween = { from: app.exploreD, to: ev.s, t: 0, dur, event: ev };
    el.slowPauseBtn.textContent = 'Resume';
    updatePlayIcon();
  }

  function updateExploreStats() {
    const looped = app.loopLooped;
    const n = app.loopCount;
    const midVisits = looped ? 12 * n : 12;
    const totalVisits = looped ? 12 + 12 * n : 24;
    el.loopMidVisits.textContent = String(midVisits);
    el.loopTotalVisits.textContent = String(totalVisits);
    el.loopFormula.textContent = looped ? `6 entrances + (12 × ${n}) + 6 exits = ${totalVisits}` : '6 entrances + 12 middle + 6 exits = 24';
    el.statusLoops.textContent = looped ? String(n) : '1 (straight)';
    el.statusReuse.textContent = looped ? 'Yes · 12 × ' + n : 'No';
    const std = looped && n === 3;
    el.loopBadge.classList.toggle('standard', std);
    if (std) el.loopBadgeText.textContent = 'Standard Inkling 2 Mini · 3 journeys';
    else if (!looped) el.loopBadgeText.textContent = 'Loop removed · middle workshops used once';
    else el.loopBadgeText.textContent = `Illustrative experiment · ${n} journey${n === 1 ? '' : 's'} (not measured accuracy)`;
    el.loopNote.innerHTML = std
      ? '<b>Three journeys is the standard Inkling 2 Mini configuration.</b> Other counts are illustrative experiments. More journeys mean more processing — not a guaranteed better answer, and no accuracy numbers are implied.'
      : (!looped
        ? '<b>The loop is currently removed.</b> The same 12 middle workshops are used once each, so total station visits drop from 36 (or 48) to 24. Restore the loop to experiment with 1–5 journeys.'
        : `<b>This is an illustrative experiment, not a measured result.</b> ${n} journey${n === 1 ? '' : 's'} reuses the same 12 middle workshops ${n} time${n === 1 ? '' : 's'}. More processing does not guarantee a better answer, and no accuracy claim is implied.`);
    el.loopBtns.forEach(b => { const v = +b.dataset.loops; b.classList.toggle('active', v === n); b.disabled = !looped; b.style.opacity = looped ? '' : '.45'; });
  }
  function updateMorphUI() {
    const looped = loop.morphLambda > 0.5;
    el.morphBtn.disabled = app.morphBusy;
    el.morphBtnText.textContent = app.morphBusy ? 'Rearranging the railway…' : (looped ? 'Remove the loop' : 'Restore the loop');
    if (app.morphBusy) {
      el.morphBtnText.textContent = looped ? 'Folding the railway back…' : 'Unfolding the loop…';
    }
    el.morphReadout.innerHTML = looped
      ? '<b class="hl">Looped:</b> 12 middle workshops × ' + app.loopCount + ' journeys = <b>' + (12 * app.loopCount) + '</b> middle visits.<br><span style="opacity:.75">Total: 6 + ' + (12 * app.loopCount) + ' + 6 = ' + (12 + 12 * app.loopCount) + ' station visits.</span>'
      : '<b class="hl">Straightened:</b> 12 middle workshops × 1 visit = <b>12</b> middle visits.<br><span style="opacity:.75">Total: 6 + 12 + 6 = 24 station visits.</span>';
    el.morphNote.innerHTML = looped
      ? 'Removing the loop leaves <b>24 distinct workshops</b>, but they are visited only <b>24 times</b> in total. The machinery is the same size — the route is just shorter.'
      : 'The circular railway has physically unfolded into a straight line. The same workshops now run once each — restore the loop to see the difference.';
    // loop controls disabled in straight mode
    el.loopBtns.forEach(b => { b.disabled = !looped; b.style.opacity = looped ? '' : '.45'; });
  }
  function updateFollowUI() {
    el.followBtns.forEach(b => b.classList.toggle('active', b.dataset.follow === app.followMode));
    const m = app.followMode;
    const txt = m === 'cinematic'
      ? '<b>Cinematic</b> — a smooth chase camera just behind and beside the sphere, like a theme-park ride.'
      : m === 'first'
        ? '<b>First-person</b> — ride inside the sphere, racing through the station arches and around the circle.'
        : '<b>Overhead</b> — rise above the island and watch the sphere trace its route through the workshops.';
    el.followDesc.innerHTML = txt;
    el.followToggleText.textContent = app.followActive ? 'Stop the ride' : 'Start the ride';
    el.followToggle.classList.toggle('primary', !app.followActive);
  }
  function updateCluesUI() {
    el.cluesToggle.checked = app.cluesOn;
    el.cluesStateText.textContent = app.cluesOn ? 'On — clues flow between journeys' : 'Off — no golden clues between journeys';
    el.cluesDesc.innerHTML = app.cluesOn
      ? '<b>On:</b> invisible helpful patterns — shown as golden light — pass from each journey into the next. Each gate lets a different share through.'
      : '<b>Off:</b> nothing flows between journeys. Each pass works only with what the sphere brings in: no golden helix, no purple-gold clues, and the courier gates stay shut.';
  }
  function updateXrayUI() {
    el.xrayToggle.checked = app.xrayOn;
    el.xrayStateText.textContent = app.xrayOn ? 'On — shells transparent, flows revealed' : 'Off — solid clockwork';
    el.xrayDesc.innerHTML = app.xrayOn
      ? '<b>X-ray on:</b> outer shells are glass. Follow the glowing spokes from the observatory to each middle workshop, the three journey halos (blue, violet, gold), and the trails each journey leaves behind.'
      : '<b>Hidden in plain sight:</b> the brass shells hide the inner machinery. Switch X-ray on to reveal the glowing spokes from the observatory to all twelve middle workshops, plus three coloured halos tracing the journeys.';
  }
  function updateSpeedUI() {
    el.speedBtns.forEach(b => b.classList.toggle('active', Math.abs(+b.dataset.speed - app.speed) < 0.01));
    el.slowPauseBtn.textContent = app.explorePaused ? 'Resume' : 'Pause';
  }
  function updateQuestionUI() {
    const q = QUESTIONS[app.questionType];
    el.qChips.forEach(b => b.classList.toggle('active', b.dataset.q === app.questionType));
    el.expQuestionText.textContent = q.q; el.expQuestionExplain.textContent = q.explain;
  }
  function updateExploreUI() {
    updateExploreStats(); updateFollowUI(); updateCluesUI(); updateXrayUI(); updateSpeedUI(); updateMorphUI(); updateQuestionUI();
    el.loopBtns.forEach(b => b.classList.toggle('active', +b.dataset.loops === app.loopCount));
    el.speedBtns.forEach(b => b.classList.toggle('active', Math.abs(+b.dataset.speed - app.speed) < 0.01));
  }
  function updateExploreDOM() {
    // lightweight per-frame readouts
    const r = loop._currentRoute();
    const ev = r.nextEvent(app.exploreD + 0.04);
    const total = r.events.filter(e => e.kind !== 'exit').length + 0; // not used
    const passed = r.countBefore(app.exploreD);
    const totalEvents = r.events.length;
    const info = loop._passInfo(app.exploreD);
    const passName = ['First journey', 'Second journey', 'Third journey', 'Fourth journey', 'Fifth journey'][Math.min(4, (info.pass || 1) - 1)];
    const stationNo = Math.min(totalEvents, passed + (ev && ev.kind !== 'exit' ? 0 : 0));
    let stText = '';
    if (app.morphBusy) stText = 'Railway rearranging…';
    else if (app.exploreLinger > 0) stText = `${passed} / ${totalEvents} · arriving at the decoder`;
    else if (info.isStraight) stText = `${passed} / ${totalEvents} · straight route`;
    else if (info.isExit) stText = `${passed} / ${totalEvents} · exit stations`;
    else stText = `${passed} / ${totalEvents} · ${passName.toLowerCase()}`;
    el.statusStation.textContent = stText;
    // slow-mo readout
    let nextText;
    if (app.stepTween) nextText = `Moving to <span class="hl">${eventLabel(app.stepTween.event)}</span>…`;
    else if (app.exploreLinger > 0) nextText = '<span class="hl">Decoder reached</span> · the sphere will return to the gateway';
    else if (!ev) nextText = '<span class="hl">Decoder reached</span>';
    else nextText = `<span class="hl">${eventLabel(ev)}</span> · stop ${r.events.indexOf(ev) + 1} of ${r.events.length}`;
    if (el.slowReadout.dataset.v !== nextText) { el.slowReadout.dataset.v = nextText; el.slowReadout.innerHTML = '<b>Next stop:</b> ' + nextText; }
    // play/pause button label
    const pp = app.explorePaused ? 'Resume' : 'Pause';
    if (el.slowPauseBtn.textContent !== pp) el.slowPauseBtn.textContent = pp;
    // journey overlay
    if (app.selectedExp === 5 || app.gateFocus >= 0 || app.followActive && app.followMode === 'first') {
      app.overlay.journey.show = false;
    } else if (!app.morphBusy && loop.orb.group.visible) {
      if (info.isStraight) {
        if (info.inPass) { app.overlay.journey = { show: true, text: 'Straight route', color: '#8fe6ff', anchor: _v.copy(loop.orb.group.position).add(_v2.set(0, 2.9, 0)), paused: app.explorePaused }; }
        else app.overlay.journey.show = false;
      } else if (info.inPass && !info.isExit) {
        const cols = ['#7fdcff', '#c3a2ff', '#ffd48a', '#8ef0d5', '#ffa7c4'];
        app.overlay.journey = { show: true, text: passName, color: cols[Math.min(4, (info.pass || 1) - 1)], anchor: _v.copy(loop.orb.group.position).add(_v2.set(0, 2.9, 0)), paused: app.explorePaused || !!app.stepTween };
      } else app.overlay.journey.show = false;
    } else app.overlay.journey.show = false;
  }
  function eventLabel(ev) {
    if (!ev) return '';
    if (ev.kind === 'entry') return `Entrance ${ev.stationId.slice(1)}`;
    if (ev.kind === 'exit') return `Exit ${ev.stationId.slice(1)}`;
    if (ev.kind === 'linear') return `Workshop ${ev.index + 1}`;
    return `${ev.stationId} · ${['First', 'Second', 'Third', 'Fourth', 'Fifth'][ev.pass - 1]} journey`;
  }

  function updateExploreFrame(locUnused, dt, worldDt) {
    // locUnused unused; works on explore state
    // (worldDt has been computed by caller; step tween is handled here to update exploreD)
    const looped = app.loopLooped;
    if (app.stepTween) {
      const st = app.stepTween;
      st.t += dt / st.dur;
      const e = easeInOutCubic(clamp(st.t, 0, 1));
      app.exploreD = lerp(st.from, st.to, e);
      if (st.t >= 1) { app.exploreD = st.to; app.stepTween = null; updatePlayIcon(); }
    } else if (!app.explorePaused && !loop.morph.active) {
      const route = loop._currentRoute();
      if (app.exploreLinger > 0) {
        app.exploreLinger -= worldDt;
        if (app.exploreLinger <= 0) { resetExploreOrb(); app.exploreRuns++; if (app.followActive) app.exploreSnapCam = true; }
      } else if (app.exploreD < route.length) {
        app.exploreD += EXPLORE_SPEED * worldDt;
        if (app.exploreD >= route.length) { app.exploreD = route.length; app.exploreLinger = 1.6; }
      }
    }
    const route = loop._currentRoute();
    loop.d = clamp(app.exploreD, 0, route.length);
    loop.orbVisible = !loop.morph.active;
    loop.orb.group.visible = loop.orbVisible;
    app.forcedSwitchExit = undefined;
    app.forceOrbVisible = null;
    loop.cluesOn = app.cluesOn;
    loop.observatoryBoost = 0.25; loop.deckBoost = app.selectedExp === 4 ? 0.8 : 0.2; loop.decoderBoost = app.exploreLinger > 0 ? 0.9 : 0.15;
    loop.gatewayBoost = loop.orbVisible ? 0.6 * (1 - smoothstep(0, 28, app.exploreD)) : 0.25;
    loop.deck.gates.forEach(g => { g.targetOpen = app.cluesOn ? g.baseOpen : 0; });
    // stage / overlays
    app.hideStationLabels = app.followActive || app.selectedExp === 4 || app.selectedExp === 5 || app.morphBusy || app.xrayOn;
    if (app.selectedExp === 5) {
      stage.group.visible = true; app.overlay.skyQ = true; app.overlay.skyQKey = app.questionType; app.overlay.stageKey = app.questionType;
    } else { stage.group.visible = false; app.overlay.skyQ = false; }
    app.overlay.answer = false; app.overlay.compare = false;
    // camera
    if (!loop.morph.active) {
      if (app.followActive) {
        const s = route.sample(app.exploreD);
        const pos = s.pos, T = s.tangent;
        const right = _v3.set(T.z, 0, -T.x); // right = T x up, pointing to island interior when heading +x at z=25.5
        const rl = Math.hypot(right.x, right.z) || 1; right.multiplyScalar(1 / rl);
        const outward = _v2.copy(right).multiplyScalar(-1);
        const fwdRight = _v4.set(T.z, 0, -T.x); const frl = Math.hypot(fwdRight.x, fwdRight.z) || 1; fwdRight.multiplyScalar(1 / frl);
        const nk = camera.aspect < 1.25 ? (camera.aspect < 0.8 ? 1.35 : 1.15) : 1.0;
        if (app.followMode === 'first') {
          app.desired.pos.set(pos.x - T.x * 0.15, pos.y + 0.12, pos.z - T.z * 0.15);
          app.desired.look.set(pos.x + T.x * 20 + fwdRight.x * 6.4, pos.y - 0.1, pos.z + T.z * 20 + fwdRight.z * 6.4);
          app.desired.fov = 72; app.desired.ap = 0.00003; app.desired.mb = 0.0032;
          const s2 = route.sample(Math.min(route.length, app.exploreD + 2.6));
          const curve = T.x * s2.tangent.z - T.z * s2.tangent.x;
          app.followRoll = clamp(-curve * 1.05, -0.2, 0.2);
          loop.orb.setFirstPerson(true);
        } else if (app.followMode === 'overhead') {
          app.desired.pos.set(pos.x + (-T.x * 21 + outward.x * 7 + fwdRight.x * 11.2) * nk, pos.y + 62 * nk, pos.z + (-T.z * 21 + outward.z * 7 + fwdRight.z * 11.2) * nk);
          app.desired.look.set(pos.x + T.x * 3 + fwdRight.x * 11.2, pos.y, pos.z + T.z * 3 + fwdRight.z * 11.2);
          app.desired.fov = 42; app.desired.ap = 0.00002; app.desired.mb = 0.0028;
          app.followRoll = 0; loop.orb.setFirstPerson(false);
        } else {
          app.desired.pos.set(pos.x + (-T.x * 10.2 + outward.x * 1.2 + fwdRight.x * 3.4) * nk, pos.y + 10.9 * nk, pos.z + (-T.z * 10.2 + outward.z * 1.2 + fwdRight.z * 3.4) * nk);
          app.desired.look.set(pos.x + T.x * 7.5 + fwdRight.x * 3.4, pos.y + 0.2, pos.z + T.z * 7.5 + fwdRight.z * 3.4);
          app.desired.fov = 54; app.desired.ap = 0.000026; app.desired.mb = 0.0032;
          app.followRoll = 0; loop.orb.setFirstPerson(false);
        }
      }
    }
    if (app.mode === 'explore') updateExploreDOM();
  }

  // -------------------------------------------------------------------------
  // Explore controls
  // -------------------------------------------------------------------------
  function setLoops(n) {
    if (app.mode !== 'explore') return;
    n = clamp(Math.round(n), 1, 5);
    if (n === app.loopCount || app.morphBusy || loop.morph.active) return;
    app.loopCount = n;
    if (app.loopLooped && !loop.morph.active) {
      loop.setLoopCount(n);
      resetExploreOrb();
      app.exploreRuns = 0;
      if (app.followActive) app.exploreSnapCam = true;
    }
    updateExploreStats(); updateMorphUI();
    el.loopBtns.forEach(b => b.classList.toggle('active', +b.dataset.loops === n));
    toast(n === 3 ? 'Standard Inkling 2 Mini · 3 journeys' : `Illustrative experiment · ${n} journey${n === 1 ? '' : 's'} — not a measured accuracy result`);
  }
  function setClues(on) {
    if (app.mode !== 'explore') return;
    app.cluesOn = !!on; loop.setClues(app.cluesOn);
    updateCluesUI();
    toast(app.cluesOn ? 'Golden clues on — journeys now share information' : 'Golden clues off — each journey works alone');
  }
  function setXrayExplore(on) {
    if (app.mode !== 'explore') return;
    app.xrayOn = !!on; loop.setXray(app.xrayOn);
    updateXrayUI();
  }
  function setFollowMode(mode) {
    if (!['cinematic', 'first', 'overhead'].includes(mode)) return;
    if (app.followActive && mode !== app.followMode) {
      app.followBlend = 0; app.followBlendDur = 0.85;
      app.followFromPos.copy(app.camPos); app.followFromLook.copy(app.camLook); app.followFromFov = app.camFov;
    }
    app.followMode = mode;
    if (!app.followActive) startFollow();
    updateFollowUI();
    if (app.followMode !== 'first') loop.orb.setFirstPerson(false);
  }
  function toggleMorph() {
    if (app.mode !== 'explore' || app.morphBusy || loop.morph.active) return;
    if (app.followActive) stopFollow(false);
    if (app.gateFocus >= 0) closeGateFocus(false);
    if (app.stepTween) app.stepTween = null;
    const target = loop.morphLambda > 0.5 ? 0 : 1;
    app.morphBusy = true;
    app.explorePaused = false; updatePlayIcon();
    app.xrayOn = false; updateXrayUI();
    loop.setXray(false);
    el.morphBtn.disabled = true;
    app.overlay.journey.show = false;
    const p = target < 0.5 ? { pos: new THREE.Vector3(2, 60, 150), look: new THREE.Vector3(0, 8, 2), fov: 40, ap: 0.000016 } : { pos: new THREE.Vector3(10, 54, 136), look: new THREE.Vector3(0, 8, 4), fov: 40, ap: 0.000024 };
    app.explorePresetPos.copy(p.pos); app.explorePresetLook.copy(p.look); app.explorePresetFov = p.fov; app.explorePresetAp = p.ap;
    flyTo(p.pos, p.look, { dur: 2.6, fov: p.fov, ap: p.ap });
    app.morphBusy = true;
    loop.startMorph(target, () => {
      app.morphBusy = false;
      app.loopLooped = target > 0.5;
      app.exploreD = 0; app.exploreLinger = 0; app.exploreRuns = 0;
      updateExploreStats(); updateMorphUI(); updateExploreUI();
      toast(app.loopLooped ? 'Loop restored — 12 middle workshops, reused' : 'Loop removed — the same 12 workshops now form a straight line');
    }, 2.8);
    updateMorphUI();
    toast(target < 0.5 ? 'Unfolding the circular railway…' : 'Folding the railway back into a loop…');
  }
  function setSpeed(s) {
    if (app.mode !== 'explore') return;
    app.speed = s;
    if (app.explorePaused && s > 0) { /* keep paused */ }
    updateSpeedUI();
  }
  function setQuestion(type) {
    if (!QUESTIONS[type]) return;
    app.questionType = type; stage.show(type);
    updateQuestionUI();
    if (app.mode === 'explore' && app.selectedExp !== 5) setExploreTab(5);
    else if (app.mode === 'explore') { app.overlay.skyQ = true; app.overlay.skyQKey = type; }
  }
  function resetStageBat() {
    stage.setWoodOpacity(1); stage.pairs.bat.wood.group.visible = true;
  }
  // return to choose stage bat state cleanly
  const _origShow = stage.show.bind(stage);
  stage.show = (type) => { _origShow(type); if (type === 'bat') resetStageBat(); };

  // -------------------------------------------------------------------------
  // Gate focus / hover
  // -------------------------------------------------------------------------
  const GATE_FOCUS_NOTES = {
    0: { title: 'Gate 1 — wide open', text: "Most of the notebook's golden clues flow through this gate into the next journey." },
    1: { title: 'Gate 2 — open', text: 'A generous share of the clues from the previous journey passes through.' },
    2: { title: 'Gate 3 — open a little', text: 'Only a small trickle of the golden clues gets through this gate.' },
    3: { title: 'Gate 4 — closed', text: 'This gate stays shut. No clues from the previous journey enter here.' },
    4: { title: 'Gate 5 — mostly open', text: 'A large share of the golden clues flows in, with a narrow gap still shut.' },
    5: { title: 'Gate 6 — half open', text: 'Roughly half the opening lets clues through; the rest stays shut.' },
  };
  function focusGate(i) {
    if (i < 0 || i >= 6) return;
    const g = loop.deck.gates[i];
    if (app.mode === 'guided' && app.chapterIndex !== 4) return;
    if (app.mode === 'explore' && app.selectedExp !== 4) return;
    app.gateFocus = i;
    app.gatePrevPaused = app.playing;
    const info = GATE_FOCUS_NOTES[i] || GATE_FOCUS_NOTES[0];
    el.gateInfoTitle.textContent = info.title; el.gateInfoText.textContent = info.text;
    el.gateInfoEyebrow.textContent = app.mode === 'guided' ? 'Looking closer · the story is paused' : 'Looking closer · slow motion';
    document.body.classList.add('gate-focus');
    app.overlay.journey.show = false;
    setHoverGate(-1);
    if (app.mode === 'explore') {
      app.gatePrevView = { pos: camera.position.clone(), look: app.camLook.clone(), fov: camera.fov };
      app.camTween.active = false;
      const gx = g.x, gz = 57.5 + 2.4;
      const pos = new THREE.Vector3(gx + 3.45 + (gx < 0 ? -1.1 : (gx > 0 ? 1.1 : 0)), 12.9, 85.2);
      const look = new THREE.Vector3(gx + 3.45, 9.85, gz);
      flyTo(pos, look, { dur: 1.25, fov: 34, ap: 0.000036 });
    }
  }
  function closeGateFocus(restore = true) {
    if (app.gateFocus < 0) {
      document.body.classList.remove('gate-focus'); return;
    }
    const wasExplore = app.mode === 'explore';
    const prev = app.gatePrevView;
    app.gateFocus = -1; app.gatePrevView = null;
    document.body.classList.remove('gate-focus');
    loop.deck.gates.forEach(g => { g.hoverTarget = 0; });
    if (wasExplore && restore) {
      if (prev) flyTo(prev.pos, prev.look, { dur: 1.15, fov: prev.fov, ap: app.explorePresetAp, raw: true });
      else { const p = explorePresetFor(4); flyTo(p.pos, p.look, { dur: 1.15, fov: p.fov, ap: p.ap }); }
    }
  }
  function setHoverGate(i) {
    if (app.hoverGate === i) return;
    app.hoverGate = i;
    for (const g of loop.deck.gates) g.hoverTarget = g.index === i ? 1 : 0;
    if (i >= 0) {
      const def = GATE_DEFS[i];
      el.gateHover.innerHTML = `<b>Gate ${i + 1}</b> · ${def.note} — click to look closer`;
      document.body.dataset.cursor = 'pointer';
    } else {
      el.gateHover.classList.remove('show');
      if (app.mode === 'explore' && !app.followActive && controls.enabled) document.body.dataset.cursor = 'grab';
      else document.body.dataset.cursor = '';
    }
  }

  // -------------------------------------------------------------------------
  // Guided playback controls
  // -------------------------------------------------------------------------
  function updatePlayIcon() {
    if (app.mode === 'explore') {
      el.playIcon.innerHTML = app.explorePaused ? ICON_PLAY : ICON_PAUSE;
      el.playBtn.setAttribute('aria-label', app.explorePaused ? 'Play' : 'Pause');
      el.playBtn.title = app.explorePaused ? 'Resume (Space)' : 'Pause (Space)';
    } else if (app.ended) {
      el.playIcon.innerHTML = ICON_REPLAY; el.playBtn.setAttribute('aria-label', 'Watch again'); el.playBtn.title = 'Watch again (Space)';
    } else {
      el.playIcon.innerHTML = app.playing ? ICON_PAUSE : ICON_PLAY;
      el.playBtn.setAttribute('aria-label', app.playing ? 'Pause' : 'Play'); el.playBtn.title = app.playing ? 'Pause (Space)' : 'Play (Space)';
    }
  }
  function togglePlayPause() {
    if (app.mode === 'explore') { toggleExplorePause(); return; }
    if (app.ended) { replayAll(); return; }
    if (app.gateFocus >= 0) { closeGateFocus(); }
    app.playing = !app.playing; updatePlayIcon();
    if (app.curiousOpen) { /* drawer stays open; closing resumes only if pausedByCurious */ }
  }
  function replayAll() {
    if (app.mode === 'explore') { exitExplore(); }
    document.body.classList.remove('ended');
    app.ended = false; app.afterEndT = 0; app.playing = true; app.gateFocus = -1;
    seekToChapter(0, { snap: true });
    toast('The story begins again');
  }
  function replayChapter() {
    if (app.mode !== 'guided') return;
    if (app.ended) { app.ended = false; document.body.classList.remove('ended'); }
    seekToChapter(app.chapterIndex, { snap: true, keepPlaying: true });
  }
  function prevChapter() {
    if (app.mode !== 'guided') return;
    if (app.chapterIndex <= 0) { seekToChapter(0, { snap: true, keepPlaying: true }); return; }
    seekToChapter(app.chapterIndex - 1, { snap: true, keepPlaying: true, atEnd: false });
  }
  function nextChapter() {
    if (app.mode !== 'guided') return;
    if (app.ended) return;
    if (app.chapterIndex >= STORY.length - 1) { app.guidedTime = TOTAL - 0.001; return; }
    seekToChapter(app.chapterIndex + 1, { snap: true, keepPlaying: true });
  }
  function seekToChapter(ci, { snap = true, keepPlaying = true, playing = null } = {}) {
    if (app.mode !== 'guided') return;
    ci = clamp(ci, 0, STORY.length - 1);
    document.body.classList.remove('ended', 'gate-focus');
    app.ended = false; app.afterEndT = 0; app.gateFocus = -1;
    app.guidedTime = STORY[ci].start + 0.0001;
    prepareChapter(ci);
    if (playing !== null) app.playing = playing; else if (keepPlaying) app.playing = true;
    app.captionShownKey = '';
    syncCaption(true);
    updatePlayIcon(); updateRail();
  }
  function seekToTime(t, { playing = null, snap = true } = {}) {
    t = clamp(t, 0, TOTAL);
    if (app.mode !== 'guided') return;
    const loc = locateTime(t);
    // deterministic rebuild: prepare chapter, simulate from chapter start at 1/30 s
    document.body.classList.remove('ended', 'gate-focus');
    app.ended = false; app.afterEndT = 0; app.gateFocus = -1;
    const chStart = STORY[loc.ci].start;
    prepareChapter(loc.ci);
    app.guidedTime = chStart;
    const step = 1 / 30;
    const elapsed = t - chStart;
    const n = Math.floor(elapsed / step);
    app.playing = false;
    for (let i = 0; i < n; i++) {
      app.guidedTime = chStart + (i + 1) * step;
      const l = locateTime(app.guidedTime);
      updateGuidedScene(l, step, step);
      app.simTime += step;
      updateWorld(step, camera);
    }
    app.guidedTime = t;
    const l = locateTime(t);
    updateGuidedScene(l, 1 / 60, 0);
    updateWorld(0, camera);
    if (t >= TOTAL - 1e-4) { app.ended = true; app.guidedTime = TOTAL; document.body.classList.add('ended'); }
    app.playing = playing === null ? false : playing;
    if (snap) app.snapCamera = true;
    app.captionShownKey = '';
    syncCaption(true); updatePlayIcon(); updateRail(); applyOverlayDOM(); applyGuidedCamera(0.016);
  }

  // -------------------------------------------------------------------------
  // Overlay / UI syncing
  // -------------------------------------------------------------------------
  let _skyQCurrent = null, _answerCurrent = null;
  function applyOverlayDOM() {
    // sky question
    const wantSky = app.overlay.skyQ;
    if (wantSky) {
      const html = QUESTIONS[app.overlay.skyQKey || 'bat'].sky;
      if (_skyQCurrent !== html) { _skyQCurrent = html; el.skyQuestionText.innerHTML = html; }
    }
    el.skyQuestion.classList.toggle('show', wantSky);
    // answer
    const wantAns = app.overlay.answer && app.mode === 'guided';
    el.answerBig.classList.toggle('show', wantAns);
    if (app.overlay.answerText !== _answerCurrent) { _answerCurrent = app.overlay.answerText; el.answerBigText.textContent = app.overlay.answerText; }
    // compare
    el.compareCard.classList.toggle('show', app.mode === 'guided' && app.overlay.compare);
    // journey
    const j = app.overlay.journey;
    const showJ = app.mode === 'explore' ? (j.show && app.selectedExp !== 5) : (j.show && app.chapterIndex === 3);
    el.journeyTag.classList.toggle('show', showJ);
    el.journeyTag.classList.toggle('paused', !!j.paused);
    if (showJ) {
      if (el.journeyTagText.textContent !== j.text) el.journeyTagText.textContent = j.text;
      el.journeyTag.style.setProperty('--tag-color', j.color);
      const ndc = _v.copy(j.anchor || _v.set(0, 0, 0)).project(camera);
      if (ndc.z > 1 || ndc.z < -1) { el.journeyTag.classList.remove('show'); }
      else {
        const x = (ndc.x * 0.5 + 0.5) * window.innerWidth, y = (-ndc.y * 0.5 + 0.5) * window.innerHeight;
        const inView = x > 30 && x < window.innerWidth - 30 && y > 60 && y < window.innerHeight - 120;
        if (!inView) el.journeyTag.classList.remove('show');
        el.journeyTag.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 12).toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }
    // stage labels (two meanings)
    const stageOn = stage.group.visible && ((app.mode === 'guided' && (app.chapterIndex === 0 || app.chapterIndex === 6)) || (app.mode === 'explore' && app.selectedExp === 5));
    const labels = (stage.pairLabels && stage.pairLabels[app.overlay.stageKey || 'bat']) || ['', ''];
    const placeStageLabel = (node, textNode, text, sx) => {
      if (!stageOn) { node.classList.remove('show'); return; }
      if (textNode.textContent !== text) textNode.textContent = text;
      _v.set(STAGE_POS.x + sx, STAGE_POS.y - 3.7, STAGE_POS.z + 5.7).project(camera);
      if (_v.z > 1 || _v.z < -1) { node.classList.remove('show'); return; }
      const rawX = (_v.x * 0.5 + 0.5) * window.innerWidth, y = (-_v.y * 0.5 + 0.5) * window.innerHeight;
      const W = window.innerWidth, H = window.innerHeight;
      const panelOpen = app.mode === 'explore' && W > 900;
      const avail = panelOpen ? Math.max(360, W - 438) : W;
      const half = (node.offsetWidth || 230) * 0.5;
      const x = clamp(rawX, half + 18, Math.max(half + 18, avail - half - 14));
      const inView = rawX > -120 && rawX < W + 100 && y > 110 && y < H - 84;
      node.classList.toggle('show', inView);
      node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    };
    placeStageLabel(el.stageLabelL, el.stageLabelLText, labels[0], -21.4);
    placeStageLabel(el.stageLabelR, el.stageLabelRText, labels[1], 21.4);
    // cursor
    if (app.uiHidden) document.body.dataset.cursor = '';
  }

  function syncCaption(immediate = false) {
    if (app.mode !== 'guided') return;
    const loc = locateTime(app.guidedTime);
    const key = `${loc.ci}-${loc.bi}`;
    el.capProgressBar.style.width = `${(loc.u * 100).toFixed(2)}%`;
    el.chapterCounter.textContent = `Chapter ${loc.ci + 1} of ${STORY.length}`;
    if (key === app.captionShownKey || key === app.captionPendingKey) { updateRail(); return; }
    const apply = () => {
      if (app.mode !== 'guided') return;
      const l = locateTime(app.guidedTime);
      if (`${l.ci}-${l.bi}` !== key) return;
      const ch = STORY[l.ci], b = ch.beats[l.bi];
      el.capChapter.textContent = `Chapter ${ch.id} of ${STORY.length}`;
      el.capTitle.textContent = ch.title;
      el.captionText.textContent = b.cap;
      app.captionShownKey = key; app.captionPendingKey = '';
      el.captionCard.classList.remove('switching');
      updateRail();
    };
    clearTimeout(app.captionTimer);
    if (immediate || !app.captionShownKey) {
      app.captionPendingKey = ''; app.captionShownKey = '';
      el.captionCard.classList.remove('switching');
      apply();
    } else {
      app.captionPendingKey = key;
      el.captionCard.classList.add('switching');
      app.captionTimer = setTimeout(apply, 170);
    }
    updateRail();
  }
  function updateRail() {
    el.railItems.forEach((b, i) => {
      b.classList.toggle('active', i === app.chapterIndex && app.mode === 'guided');
      b.classList.toggle('done', i < app.chapterIndex && app.mode === 'guided');
      const fill = b.querySelector('.rail-fill');
      if (i === app.chapterIndex && app.mode === 'guided') {
        const loc = locateTime(app.guidedTime); fill.style.transform = `scaleX(${loc.ci === i ? clamp(loc.chTime / STORY[i].dur, 0, 1) : 0})`;
      } else fill.style.transform = 'scaleX(0)';
    });
    el.prevBtn.disabled = app.mode !== 'guided' || app.chapterIndex === 0;
    el.nextBtn.disabled = app.mode !== 'guided' || app.ended || app.chapterIndex >= STORY.length - 1;
    el.replayBtn.disabled = app.mode !== 'guided';
  }
  function enterEnded() {
    if (app.ended) return;
    app.ended = true; app.playing = false; app.afterEndT = 0; app.guidedTime = TOTAL;
    document.body.classList.add('ended');
    app.exploreUnlocked = true;
    el.exploreBtn.classList.add('unlocked');
    updatePlayIcon(); updateRail();
  }
  // -------------------------------------------------------------------------
  // Background music — "Clockwork Skylark" (procedural Web Audio, no files)
  // -------------------------------------------------------------------------
  let music = null, musicStarted = false, musicMuted = false, musicMood = 'question', musicDuck = 1;
  const MOOD_BY_CHAPTER = ['question', 'straight', 'reveal', 'loops', 'clues', 'clever', 'answer'];
  function updateMusicUI() {
    const btn = el.musicBtn; if (!btn) return;
    const running = !!(musicStarted && music && !music.muted);
    const muted = !!(musicStarted && music && music.muted);
    btn.classList.toggle('playing', running);
    btn.classList.toggle('muted', muted);
    btn.classList.toggle('armed', !musicStarted);
    const label = running ? 'Music on — press M to mute' : (muted ? 'Music muted — press M to unmute' : 'Start background music (M)');
    btn.title = label; btn.setAttribute('aria-label', label); btn.setAttribute('aria-pressed', running ? 'true' : 'false');
  }
  function ensureMusic() {
    if (music) return music;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      music = new MusicEngine(new AC(), { offline: false, mood: musicMood });
      music.setMood(musicMood, true);
      music.setMuted(musicMuted);
      return music;
    } catch (e) { console.warn('Background music is not available in this browser.', e); return null; }
  }
  function startMusic() {
    if (musicStarted) return;
    const m = ensureMusic(); if (!m) return;
    musicStarted = true;
    m.setMuted(musicMuted);
    m.resume();
    m.start();
    syncMusicState(true);
    updateMusicUI();
  }
  function toggleMusic() {
    if (!musicStarted || !music) {
      musicMuted = false;
      startMusic();
      return;
    }
    musicMuted = !music.muted;
    music.setMuted(musicMuted);
    if (!musicMuted) music.resume();
    updateMusicUI();
  }
  function syncMusicState(force = false) {
    if (!music) return;
    const wantMood = app.mode === 'explore' ? 'explore' : (MOOD_BY_CHAPTER[app.chapterIndex] || 'question');
    if (wantMood !== musicMood || force) { musicMood = wantMood; if (musicStarted) music.setMood(musicMood, force && !musicStarted); }
    const ducked = app.curiousOpen || app.gateFocus >= 0 || (app.mode === 'guided' ? (!app.playing && !app.ended) : app.explorePaused);
    const wantDuck = ducked ? 0.62 : 1.0;
    if (Math.abs(wantDuck - musicDuck) > 0.01) { musicDuck = wantDuck; music.setDuck(wantDuck); }
  }
  // Any first user gesture unlocks the soundtrack (browser autoplay rules).
  window.addEventListener('pointerdown', (e) => {
    if (musicStarted || musicMuted) return;
    if (e.target && e.target.closest && e.target.closest('#musicBtn')) return;
    startMusic();
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (!music) return;
    if (document.hidden) music.suspend();
    else if (musicStarted && !music.muted) music.resume();
  });
  el.musicBtn.addEventListener('click', toggleMusic);

  let _toastTimer = 0;
  function toast(msg, dur = 2400) {
    el.toast.textContent = msg; el.toast.classList.add('show');
    clearTimeout(_toastTimer); _toastTimer = setTimeout(() => el.toast.classList.remove('show'), dur);
  }

  // curious drawer
  let curiousResume = null;
  function openCurious() {
    if (app.curiousOpen) return;
    app.curiousOpen = true;
    document.body.classList.add('curious-open');
    el.curiousBtn.setAttribute('aria-expanded', 'true');
    if (app.mode === 'guided') { curiousResume = { playing: app.playing }; if (app.playing && !app.ended) { app.playing = false; updatePlayIcon(); } }
    else { curiousResume = { paused: app.explorePaused }; if (!app.explorePaused) { app.explorePaused = true; updateExploreUI(); updatePlayIcon(); } }
  }
  function closeCurious(silent = false) {
    if (!app.curiousOpen) return;
    app.curiousOpen = false; document.body.classList.remove('curious-open');
    el.curiousBtn.setAttribute('aria-expanded', 'false');
    if (curiousResume) {
      if (app.mode === 'guided' && curiousResume.playing && !app.ended) { app.playing = true; updatePlayIcon(); }
      if (app.mode === 'explore' && !curiousResume.paused) { app.explorePaused = false; updateExploreUI(); updatePlayIcon(); }
      curiousResume = null;
    }
    if (!silent) { /* nothing */ }
  }
  function toggleCurious() { if (app.curiousOpen) closeCurious(); else openCurious(); }

  function toggleUi(force) {
    const hide = force === undefined ? !app.uiHidden : force;
    app.uiHidden = hide;
    document.body.classList.toggle('ui-hidden', hide);
    document.body.classList.remove('ui-peek');
    if (hide) {
      clearTimeout(toggleUi._t); toggleUi._t = setTimeout(() => { if (app.uiHidden) document.body.classList.add('ui-peek'); }, 120);
      toggleUi._p = setTimeout(() => document.body.classList.remove('ui-peek'), 2600);
    } else {
      clearTimeout(toggleUi._t); clearTimeout(toggleUi._p);
    }
  }
  function toggleFullscreen() {
    const root = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      (root.requestFullscreen || root.webkitRequestFullscreen || (() => {})).call(root).catch(() => {});
    } else {
      (document.exitFullscreen || document.webkitExitFullscreen || (() => {})).call(document);
    }
  }
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    el.fsBtn.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
    el.fsBtn.title = on ? 'Exit fullscreen (F)' : 'Fullscreen (F)';
  });

  // -------------------------------------------------------------------------
  // Pointer / raycasting for gates + orbit cursor
  // -------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const gateHits = loop.deck.gates.map(g => g.hit);
  function gateInteractionActive() {
    if (app.uiHidden || app.followActive || app.camTween.active) return false;
    if (app.mode === 'guided') return app.chapterIndex === 4 && app.gateFocus < 0;
    return app.mode === 'explore' && app.selectedExp === 4 && !loop.morph.active && app.gateFocus < 0;
  }
  function raycastGate(clientX, clientY) {
    if (!gateInteractionActive()) return -1;
    pointerNDC.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(gateHits, false);
    return hits.length ? hits[0].object.userData.gateIndex : -1;
  }
  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => {
    app.pointer.down = true; app.pointer.downX = e.clientX; app.pointer.downY = e.clientY; app.pointer.moved = 0;
    if (app.uiHidden) peekUiHint();
  });
  window.addEventListener('pointermove', (e) => {
    app.pointer.x = e.clientX; app.pointer.y = e.clientY;
    if (app.pointer.down) app.pointer.moved = Math.max(app.pointer.moved, Math.hypot(e.clientX - app.pointer.downX, e.clientY - app.pointer.downY));
    if (app.uiHidden) peekUiHint();
    const gi = raycastGate(e.clientX, e.clientY);
    setHoverGate(gi);
    if (gi >= 0) {
      el.gateHover.style.left = e.clientX + 'px'; el.gateHover.style.top = e.clientY + 'px'; el.gateHover.classList.add('show');
    } else el.gateHover.classList.remove('show');
    // journey tag must not be under cursor
    if (app.mode === 'explore' && !app.followActive && controls.enabled && !app.pointer.down && gi < 0) document.body.dataset.cursor = 'grab';
  });
  window.addEventListener('pointerup', (e) => {
    if (!app.pointer.down) return;
    app.pointer.down = false;
    const moved = app.pointer.moved;
    if (moved < 6 && e.target === dom) {
      const gi = raycastGate(e.clientX, e.clientY);
      if (gi >= 0) focusGate(gi);
    }
    if (app.mode === 'explore' && !app.followActive && controls.enabled) document.body.dataset.cursor = app.hoverGate >= 0 ? 'pointer' : 'grab';
  });
  dom.addEventListener('pointerleave', () => { el.gateHover.classList.remove('show'); setHoverGate(-1); });
  let _peekTimer = 0;
  function peekUiHint() {
    if (!app.uiHidden) return;
    document.body.classList.add('ui-peek');
    clearTimeout(_peekTimer); _peekTimer = setTimeout(() => { if (app.uiHidden) document.body.classList.remove('ui-peek'); }, 1800);
  }

  // -------------------------------------------------------------------------
  // UI events
  // -------------------------------------------------------------------------
  el.prevBtn.addEventListener('click', prevChapter);
  el.nextBtn.addEventListener('click', nextChapter);
  el.playBtn.addEventListener('click', togglePlayPause);
  el.replayBtn.addEventListener('click', replayChapter);
  el.fsBtn.addEventListener('click', toggleFullscreen);
  el.hideBtn.addEventListener('click', () => toggleUi(true));
  el.endExploreBtn.addEventListener('click', enterExplore);
  el.endReplayBtn.addEventListener('click', replayAll);
  el.exploreBtn.addEventListener('click', () => { if (app.mode === 'explore') exitExplore(); else enterExplore(); });
  el.curiousBtn.addEventListener('click', toggleCurious);
  el.curiousCloseBtn.addEventListener('click', () => closeCurious());
  el.gateCloseBtn.addEventListener('click', () => closeGateFocus(true));
  el.expCloseBtn.addEventListener('click', exitExplore);
  el.railItems.forEach((b, i) => b.addEventListener('click', () => { if (app.mode === 'guided') { seekToChapter(i, { snap: true, keepPlaying: true }); } }));
  el.expTabs.forEach(b => b.addEventListener('click', () => setExploreTab(+b.dataset.exp)));
  el.loopBtns.forEach(b => b.addEventListener('click', () => setLoops(+b.dataset.loops)));
  el.followBtns.forEach(b => b.addEventListener('click', () => setFollowMode(b.dataset.follow)));
  el.followToggle.addEventListener('click', () => { if (app.followActive) stopFollow(true); else startFollow(); updateFollowUI(); });
  el.morphBtn.addEventListener('click', toggleMorph);
  el.cluesToggle.addEventListener('change', () => setClues(el.cluesToggle.checked));
  el.viewDeckBtn.addEventListener('click', viewDeck);
  el.viewFactoryBtn.addEventListener('click', viewFactory);
  el.qChips.forEach(b => b.addEventListener('click', () => setQuestion(b.dataset.q)));
  el.questionFactoryBtn.addEventListener('click', () => setExploreTab(1));
  el.xrayToggle.addEventListener('change', () => setXrayExplore(el.xrayToggle.checked));
  el.speedBtns.forEach(b => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
  el.slowPauseBtn.addEventListener('click', toggleExplorePause);
  el.stepBtn.addEventListener('click', stepNextStation);

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    const inputType = e.target && e.target.type;
    const isText = tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !['checkbox', 'radio', 'range', 'button'].includes(inputType)) || (e.target && e.target.isContentEditable);
    if (isText) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // let Space activate a focused button, tab, link, summary or switch natively
    if (e.code === 'Space' && ['BUTTON', 'SUMMARY', 'INPUT', 'A', 'LABEL'].includes(tag)) return;
    if (!musicStarted && !musicMuted && e.code !== 'KeyM') startMusic();
    switch (e.code) {
      case 'KeyM': e.preventDefault(); toggleMusic(); break;
      case 'Space': e.preventDefault(); togglePlayPause(); break;
      case 'ArrowRight': if (app.mode === 'guided') { e.preventDefault(); nextChapter(); } else { e.preventDefault(); setExploreTab(Math.min(7, app.selectedExp + 1)); } break;
      case 'ArrowLeft': if (app.mode === 'guided') { e.preventDefault(); prevChapter(); } else { e.preventDefault(); setExploreTab(Math.max(1, app.selectedExp - 1)); } break;
      case 'KeyR': if (app.mode === 'guided') replayChapter(); break;
      case 'KeyH': toggleUi(); break;
      case 'KeyF': toggleFullscreen(); break;
      case 'KeyE': if (app.mode === 'explore') exitExplore(); else enterExplore(); break;
      case 'KeyI': toggleCurious(); break;
      case 'KeyX': if (app.mode === 'explore') { app.xrayOn = !app.xrayOn; setXrayExplore(app.xrayOn); if (app.selectedExp !== 6) setExploreTab(6); } break;
      case 'Escape':
        if (app.curiousOpen) { closeCurious(); }
        else if (app.gateFocus >= 0) closeGateFocus(true);
        else if (app.uiHidden) toggleUi(false);
        else if (app.mode === 'explore' && app.selectedExp === 5) setExploreTab(1);
        break;
      default: break;
    }
  });

  // resize
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    post.setSize(w, h);
  }
  window.addEventListener('resize', onResize);

  // -------------------------------------------------------------------------
  // Core frame stepping
  // -------------------------------------------------------------------------
  const _pendingOverlay = {};
  function stepGuided(dt, opts = {}) {
    const simulate = !!opts.simulate;
    // timeline advance
    const gateBlocked = app.gateFocus >= 0;
    if (app.playing && !app.ended && !gateBlocked) app.guidedTime = Math.min(TOTAL, app.guidedTime + dt);
    if (app.guidedTime >= TOTAL - 1e-4 && !app.ended) { enterEnded(); }
    if (app.ended) app.afterEndT += dt;
    const loc = locateTime(app.guidedTime);
    if (loc.ci !== app.chapterIndex) {
      prepareChapter(loc.ci, { lambda: 2.0 });
      app.captionShownKey = '';
    }
    app.chapterIndex = loc.ci; app.beatIndex = loc.bi; app.lastLoc = loc;
    let worldDt = 0;
    if (gateBlocked) worldDt = dt * 0.22;
    else if (app.ended) worldDt = dt;
    else if (app.playing) worldDt = dt;
    // Scene state
    updateGuidedScene(loc, dt, worldDt);
    app.simTime += worldDt;
    updateWorld(worldDt, camera);
    if (!simulate) applyGuidedCamera(dt);
    // DOM overlay
    app.overlay.skyQ = app.overlay.skyQ && !app.curiousOpen; // drawer pauses; overlay can remain
    if (!simulate) { syncCaption(false); updateRail(); }
    if (app.chapterIndex === 4) setHoverGate(raycastGate(app.pointer.x, app.pointer.y));
    // caption visible state etc handled by CSS
    return worldDt;
  }

  function stepExplore(dt, opts = {}) {
    const simulate = !!opts.simulate;
    let worldDt = 0;
    if (app.stepTween) {
      worldDt = dt; // real-time stepping even while paused / slowed
    } else if (loop.morph.active) {
      worldDt = dt; // the railway re-arrangement always runs in real time
    } else if (!app.explorePaused && !app.curiousOpen) {
      worldDt = dt * app.speed * (app.gateFocus >= 0 ? 0.22 : 1);
    }
    app.simTime += worldDt;
    // camera state before trajectories (trails use camera)
    applyExploreCamera(dt, simulate);
    updateExploreFrame(null, dt, worldDt);
    // stage opts for question tab
    app.stageOpts = { batPose: 0, batInverted: 1, batFlap: false, batFlapSpeed: 2.2 };
    // world update: trails store sampled points; camera applied next frame is fine
    loop.update(worldDt, app.simTime, { camera, cluesOn: app.cluesOn, switchExit: app.forcedSwitchExit, hideLabels: !!app.hideStationLabels });
    if (app.forceOrbVisible !== null) loop.orb.group.visible = app.forceOrbVisible;
    if (stage.group.visible) stage.update(worldDt, app.simTime, app.stageOpts);
    W.update(worldDt, app.simTime, camera);
    // re-evaluate overlays after exploreD update
    updateExploreDOM();
    if (!simulate) applyExploreCamera(0, true); // update look target/focus after orbit/tween? harmless
    return worldDt;
  }

  function applyExploreCamera(dt, simulate = false) {
    const t = app.camTween;
    if (app.followActive) {
      app.followBlend = Math.min(1, app.followBlend + dt / app.followBlendDur);
      const e = easeInOutCubic(app.followBlend);
      app.camPos.copy(app.followFromPos).lerp(app.desired.pos, e);
      app.camLook.copy(app.followFromLook).lerp(app.desired.look, e);
      app.camFov = lerp(app.followFromFov, app.desired.fov, e);
      app.camAp = app.desired.ap; app.camMb = app.desired.mb;
      camera.position.copy(app.camPos); camera.up.set(0, 1, 0); camera.lookAt(app.camLook);
      if (app.followMode === 'first' && e > 0.55 && Math.abs(app.followRoll) > 1e-4) camera.rotateZ(app.followRoll * smoothstep(0.55, 1.0, e));
      if (Math.abs(camera.fov - app.camFov) > 0.01) { camera.fov = app.camFov; camera.updateProjectionMatrix(); }
      camera.getWorldDirection(_fwd);
      app.effectiveFocus = Math.max(4, _v2.subVectors(app.camLook, app.camPos).dot(_fwd));
      post.setAperture(app.camAp, app.camMb);
      return;
    }
    if (t.active) {
      t.t += dt / t.dur;
      const e = easeInOutCubic(clamp(t.t, 0, 1));
      app.camPos.copy(t.fromPos).lerp(t.toPos, e); app.camLook.copy(t.fromLook).lerp(t.toLook, e);
      app.camFov = lerp(t.fov0, t.fov1, e); app.camAp = t.ap; app.camMb = 0.0032;
      camera.position.copy(app.camPos); camera.up.set(0, 1, 0); camera.lookAt(app.camLook); camera.fov = app.camFov; camera.updateProjectionMatrix();
      if (t.t >= 1) {
        t.active = false; controls.target.copy(app.camLook); controls.enabled = true; controls.update();
        document.body.dataset.cursor = 'grab';
      }
      app.effectiveFocus = Math.max(4, app.camPos.distanceTo(app.camLook));
      post.setAperture(app.camAp, app.camMb);
      return;
    }
    if (controls.enabled) {
      controls.update();
      app.camPos.copy(camera.position); app.camLook.copy(controls.target); app.camFov = camera.fov; app.camAp = app.explorePresetAp; app.camMb = 0.0032;
      app.effectiveFocus = Math.max(4, app.camPos.distanceTo(app.camLook));
      post.setAperture(app.camAp, app.camMb);
    }
  }

  function renderFrame() {
    camera.updateMatrixWorld();
    const first = app.followActive && app.followMode === 'first';
    post.bokehPass.enabled = post.dofEnabled && !first;
    post.gradePass.uniforms.uVignette.value = app.mode === 'explore' ? 0.30 : 0.34;
    post.render(app.realTime, app.effectiveFocus, 0);
  }

  const clock = new THREE.Clock();
  function loopFrame() {
    requestAnimationFrame(loopFrame);
    const dt = Math.min(0.05, Math.max(0.001, clock.getDelta()));
    app.realTime += dt;
    if (app.mode === 'guided') {
      stepGuided(dt);
      applyOverlayDOM();
      if (app.chapterIndex === 3 || app.ended) { /* journey anchor set in updateCh4 */ }
    } else {
      stepExplore(dt);
      applyOverlayDOM();
      applyExploreCamera(0, true);
    }
    syncMusicState();
    post.update(dt);
    renderFrame();
  }

  // -------------------------------------------------------------------------
  // Initialization, debug & start
  // -------------------------------------------------------------------------
  prepareChapter(0);
  app.guidedTime = 0.0001; app.playing = true; app.ended = false; app.simTime = 0;
  app.captionShownKey = ''; syncCaption(true); updatePlayIcon(); updateRail(); updateMusicUI();
  app.overlay.skyQ = true; app.overlay.skyQKey = 'bat';
  app.ready = true; debug.ready = true;

  // Debug / verification API
  const api = {
    getState() {
      const loc = locateTime(app.guidedTime);
      const visits = loop.getVisits();
      return {
        ready: app.ready, mode: app.mode, chapter: app.chapterIndex + 1, chapterTitle: STORY[app.chapterIndex].title, beat: app.mode === 'guided' ? loc.beat.id : null,
        chapterTime: app.mode === 'guided' ? +loc.chTime.toFixed(2) : null, guidedTime: +app.guidedTime.toFixed(2), totalTime: +TOTAL.toFixed(2),
        playing: app.playing, ended: app.ended, uiHidden: app.uiHidden, exploreOpen: app.mode === 'explore',
        loopCount: app.loopCount, cluesOn: app.cluesOn, xrayOn: app.xrayOn, followActive: app.followActive, followMode: app.followMode,
        exploreTab: app.selectedExp, question: app.questionType, morphLambda: +loop.morphLambda.toFixed(3), morphBusy: app.morphBusy,
        exploreD: +app.exploreD.toFixed(2), explorePaused: app.explorePaused, speed: app.speed, gateFocus: app.gateFocus, hoverGate: app.hoverGate, selectedExp: app.selectedExp,
        fps: +post.fps.toFixed(1), ms: +post.ms.toFixed(2), renderScale: +(post.renderScaleEffective || post.scale).toFixed(2),
        cameraPos: camera.position.toArray().map(v => +v.toFixed(2)), cameraFov: +camera.fov.toFixed(1),
        loopVisitsNow: visits.length, loopRouteLength: +loop._currentRoute().length.toFixed(2),
        loopOrbPos: loop.orb.group.position.toArray().map(v => +v.toFixed(2)), loopOrbVisible: loop.orb.group.visible,
        error: null,
      };
    },
    jumpToChapter(i) { if (app.mode !== 'guided') exitExplore(); seekToChapter(i, { snap: true, playing: true }); },
    seekToTime(t, opts) { if (app.mode !== 'guided') exitExplore(); seekToTime(t, opts); },
    jumpToBeat(ci, bi, frac = 0.6) { const b = STORY[ci].beats[bi]; seekToTime(b.start + b.dur * frac, { playing: false }); },
    simulateTo(t, opts = {}) { if (app.mode !== 'guided') exitExplore(); seekToTime(t, { playing: opts.playing ?? false }); },
    pause(p = true) { if (app.mode === 'guided') { app.playing = !p; updatePlayIcon(); } else { app.explorePaused = p; updatePlayIcon(); } },
    enterExplore, exitExplore, setExploreTab, setLoops, setClues, setXray: setXrayExplore, setFollowMode, startFollow, stopFollow, toggleMorph, setQuestion, focusGate, closeGate: closeGateFocus, stepNextStation, togglePause: togglePlayPause, replayAll, replayChapter, prevChapter, nextChapter,
    setSpeed, viewDeck, viewFactory, toggleExplorePause, hideUI(v) { toggleUi(v); }, openCurious, closeCurious, toggleCurious,
    startMusic, toggleMusic, MusicEngine,
    setMusicMuted(m) { if (!musicStarted) { musicMuted = false; startMusic(); } if (music) { music.setMuted(!!m); musicMuted = !!m; if (!m) music.resume(); updateMusicUI(); } },
    getMusicState() { const st = music ? music.getState() : { playing: false, muted: musicMuted, duck: musicDuck, mood: musicMood, ctxState: 'none', level: 0, barsScheduled: 0, sampleRate: 0 }; return { ...st, started: musicStarted, engine: !!music }; },
    snapCamera() { app.snapCamera = true; },
    getVisits(which = 'loop') {
      if (which === 'linear') return linear.getVisits();
      return loop.getVisits();
    },
    getVerification() {
      const all = loop.getVisits();
      const middle = all.filter(v => v.kind === 'middle');
      const byPass = {};
      for (const v of middle) { (byPass[v.pass] ||= []).push(v.stationId); }
      const distinctSt = [...new Set(all.map(v => v.stationId))];
      const uuids = new Set(all.map(v => v.stationUuid));
      return {
        totalVisits: all.length, distinctStations: distinctSt,
        middlePhysicalStations: loop.stationList.filter(s => s.kind === 'middle').length,
        middleVisitsByPass: Object.fromEntries(Object.entries(byPass).map(([k, v]) => [k, { count: v.length, stations: v }])),
        middleVisits: middle.length, middleDistinctUuidCount: new Set(middle.map(v => v.stationUuid)).size,
        countsPerMiddle: loop.stationList.filter(s => s.kind === 'middle').map(s => ({ id: s.id, uuid: s.group.uuid, visits: middle.filter(v => v.stationId === s.id).length })),
        linear: { distinctStations: linear.stations.length, events: linear.route.events.filter(e => e.kind === 'linear').length, visits: linear.getVisits().filter(v => v.kind === 'linear').length },
        loopCount: loop.loopCount, isLooped: loop.morphLambda > 0.5,
      };
    },
    world: W, loop, linear, stage, app, camera, renderer, post, controls, STORY, TOTAL,
    renderNow() { camera.updateMatrixWorld(); renderFrame(); },
    _internal: { updateGuidedScene, updateWorld, applyGuidedCamera, locateTime, prepareChapter, syncCaption, applyOverlayDOM, updateExploreDOM, heroFlightPose, updateHeroBat, QUESTIONS },
  };
  Object.assign(debug, api);

  // preloader fade, start automatically
  el.preloader.classList.add('done');
  app.ready = true; debug.ready = true;
  window.__loop = debug;
  setTimeout(() => { try { el.preloader.remove(); } catch (e) {} }, 1400);
  // Render the first complete frame synchronously before yielding, so the very
  // first paint is the finished world and the frozen-rAF CI smoke test sees it.
  applyOverlayDOM(); applyGuidedCamera(0.016); renderFrame();
  clock.getDelta();
  requestAnimationFrame(loopFrame);
}

init().catch((err) => {
  console.error(err);
  const pre = document.getElementById('preloader');
  if (pre) { pre.classList.remove('done'); const st = document.getElementById('preloadStatus'); if (st) st.textContent = 'Something went wrong: ' + (err && err.message ? err.message : err); }
  window.__loopError = String(err && err.stack || err);
});
