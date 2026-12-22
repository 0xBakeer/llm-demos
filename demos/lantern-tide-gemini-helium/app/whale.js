/**
 * Parametric humpback whale anatomy, breach kinematics, priority-ordered lantern
 * layout, translucent inner core mesh, and newborn lantern calf surprise.
 */

import { clamp, lerp, smoothstep, mulberry32, vec3NormalizeOut, vec3CrossOut } from './math.js';

export const WHALE_CYCLE_S = 14.0;
export const CALF_START_S = 33.0;
export const CALF_PERIOD_S = 68.0;
export const CALF_DURATION_S = 20.0;

/**
 * Humpback cross-section profile along s in [0 (rostrum tip), 1 (fluke notch)].
 * Units are world meters (~16.2 m total curved length).
 */
export function whaleProfile(s) {
  // Half-width (broad rounded rostrum, wide chest, narrow muscular peduncle)
  let w;
  if (s < 0.16) {
    w = 0.18 + 1.24 * Math.pow(smoothstep(0.0, 0.16, s), 0.72);
  } else if (s < 0.34) {
    w = lerp(1.42, 1.82, smoothstep(0.16, 0.34, s));
  } else if (s < 0.64) {
    w = lerp(1.82, 0.94, smoothstep(0.34, 0.64, s));
  } else {
    w = lerp(0.94, 0.22, Math.pow(smoothstep(0.64, 1.0, s), 0.88));
  }

  // Dorsal height (flattened rostrum with blowhole bump, arched back, dorsal hump)
  let hu;
  if (s < 0.12) {
    hu = 0.14 + 0.66 * Math.pow(smoothstep(0.0, 0.12, s), 0.66);
  } else if (s < 0.32) {
    hu = lerp(0.80, 1.28, smoothstep(0.12, 0.32, s));
  } else if (s < 0.62) {
    hu = lerp(1.28, 0.84, smoothstep(0.32, 0.62, s));
  } else {
    hu = lerp(0.84, 0.23, Math.pow(smoothstep(0.62, 1.0, s), 0.84));
  }
  // Subtle blowhole mound
  hu += 0.11 * Math.exp(-Math.pow((s - 0.145) / 0.036, 2));
  // Characteristic humpback dorsal hump / stubby falcate fin
  const dorsal = Math.exp(-Math.pow((s - 0.665) / 0.036, 2));
  hu += 0.56 * dorsal;
  // Upper peduncle keel
  hu += 0.18 * smoothstep(0.68, 0.82, s) * (1.0 - smoothstep(0.92, 1.0, s));

  // Ventral depth (deep bowed lower jaw & pleated throat pouch!)
  let hd;
  if (s < 0.06) {
    hd = 0.16 + 0.84 * Math.pow(smoothstep(0.0, 0.06, s), 0.58);
  } else if (s < 0.27) {
    hd = lerp(1.00, 1.98, Math.sin(smoothstep(0.06, 0.27, s) * Math.PI * 0.5));
  } else if (s < 0.52) {
    hd = lerp(1.98, 1.04, smoothstep(0.27, 0.52, s));
  } else {
    hd = lerp(1.04, 0.22, Math.pow(smoothstep(0.52, 1.0, s), 0.82));
  }
  // Lower peduncle keel
  hd += 0.14 * smoothstep(0.72, 0.84, s) * (1.0 - smoothstep(0.94, 1.0, s));

  return { w, hu, hd };
}

/**
 * Evaluates spine world position, tangent (tail -> head), rolled right (+R, viewer side),
 * and dorsal up (+U) at parameter s in [0, 1] and time t.
 * At t = 0, the whale holds an iconic mid-breach soaring three-quarter crest.
 */
export function evaluateWhaleSpine(t, s, out, opts = null) {
  const phase = (t / WHALE_CYCLE_S) * Math.PI * 2;
  const speedScale = opts?.speedScale ?? 1.0;
  const p = phase * speedScale;

  // Whole-whale slow soaring vertical breath & subtle forward-back surge
  const heave = Math.sin(p) * 0.62 + Math.sin(p * 2.0 + 0.4) * 0.10;
  const surge = Math.sin(p * 0.5) * 0.35;

  // Swimming wave travels from head (s=0) to flukes (s=1), strongest in tail
  const flexAmp = 0.28 + 1.48 * Math.pow(s, 1.72);
  const tailBeat = Math.sin(p - s * 3.1 + 0.35) * flexAmp;
  const lateralWave = Math.sin(p - s * 2.6 - 0.5) * (0.14 + 0.56 * Math.pow(s, 1.55));

  // Centerline breach arc: entire humpback (head, sweeping wing, AND crescent flukes!)
  // hovers cleanly above the canal water with graceful three-quarter roll.
  const xBase = lerp(6.15, -6.95, s) + surge;
  const archBase =
    3.65 * Math.pow(1 - s, 1.05) +
    1.55 * Math.sin(s * Math.PI) +
    2.45;
  // At t=0: archBase(0)=6.10, archBase(0.35)=6.24, archBase(0.65)=5.02, archBase(1)=2.45!
  const y = archBase + heave * (0.72 - 0.22 * s) + tailBeat * 0.72 - 0.55;
  const z = lerp(1.95, -0.65, s) + Math.sin(s * Math.PI) * -1.10 + lateralWave;

  // Slightly curve rostrum gently forward toward camera for intimate three-quarter legibility
  const snoutTurn = Math.pow(Math.max(0, 1 - s * 4.2), 2.0);
  const x = xBase - snoutTurn * 0.12;

  out.pos[0] = x;
  out.pos[1] = y;
  out.pos[2] = z + snoutTurn * 0.58;

  if (!opts?.skipBasis) {
    const eps = 0.004;
    const s0 = clamp(s - eps, 0, 1);
    const s1 = clamp(s + eps, 0, 1);
    const tmp0 = { pos: out.tmp0 || [0, 0, 0] };
    const tmp1 = { pos: out.tmp1 || [0, 0, 0] };
    evaluateWhaleSpine(t, s0, tmp0, { skipBasis: true, speedScale });
    evaluateWhaleSpine(t, s1, tmp1, { skipBasis: true, speedScale });

    // Tangent T points from tail (s=1) toward head (s=0)
    vec3NormalizeOut(
      out.T,
      tmp0.pos[0] - tmp1.pos[0],
      tmp0.pos[1] - tmp1.pos[1],
      tmp0.pos[2] - tmp1.pos[2]
    );

    // Right vector R = T x worldUp -> points toward viewer (+Z) on the whale's right side
    vec3CrossOut(out.R, out.T[0], out.T[1], out.T[2], 0, 1, 0);
    if (Math.hypot(out.R[0], out.R[1], out.R[2]) < 1e-4) {
      out.R[0] = 0; out.R[1] = 0; out.R[2] = 1;
    } else {
      vec3NormalizeOut(out.R, out.R[0], out.R[1], out.R[2]);
    }
    vec3CrossOut(out.U, out.R[0], out.R[1], out.R[2], out.T[0], out.T[1], out.T[2]);
    vec3NormalizeOut(out.U, out.U[0], out.U[1], out.U[2]);

    // Roll belly subtly toward the viewer so pleated throat & sweeping near pectoral shine!
    // Roll increases down spine slightly for dynamic sinuous twist.
    const rollAngle =
      0.38 +
      0.16 * Math.sin(p * 1.0 - s * 1.45 + 0.3) +
      0.14 * Math.sin(s * Math.PI);
    const cr = Math.cos(rollAngle);
    const sr = Math.sin(rollAngle);
    const rx = out.R[0] * cr + out.U[0] * sr;
    const ry = out.R[1] * cr + out.U[1] * sr;
    const rz = out.R[2] * cr + out.U[2] * sr;
    const ux = out.U[0] * cr - out.R[0] * sr;
    const uy = out.U[1] * cr - out.R[1] * sr;
    const uz = out.U[2] * cr - out.R[2] * sr;
    out.R[0] = rx; out.R[1] = ry; out.R[2] = rz;
    out.U[0] = ux; out.U[1] = uy; out.U[2] = uz;

    // Extra dynamic fluke pitch relative to peduncle (lagging flex!)
    out.tailBeatDeriv = Math.cos(p - s * 3.1 + 0.35);
    out.rollAngle = rollAngle;
  }
  return out;
}

/**
 * Evaluates a point on the whale body surface given spine frame, polar angle theta
 * (0 = dorsal +U, PI/2 = right/viewer +R, PI = ventral belly -U, -PI/2 = far side -R),
 * and surface radial offset.
 */
function sampleBodyPoint(frame, s, theta, radialBias = 0, outPos = [0, 0, 0]) {
  const { w, hu, hd } = whaleProfile(s);
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  // Dorsal-ventral asymmetry
  let ry = cosT >= 0 ? hu * Math.pow(cosT, 0.88) : -hd * Math.pow(-cosT, 0.92);
  let rx = w * Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.90);

  // Slight horizontal flattening of upper rostrum beak
  if (s < 0.16 && cosT > 0.15) {
    ry *= lerp(0.76, 1.0, smoothstep(0.03, 0.16, s));
    rx *= lerp(1.08, 1.0, smoothstep(0.03, 0.16, s));
  }

  // Laterally narrow dorsal hump ridge
  if (s > 0.60 && s < 0.74 && cosT > 0.72) {
    const dorsalMask = Math.exp(-Math.pow((s - 0.665) / 0.036, 2));
    rx *= lerp(1.0, 0.24, dorsalMask * smoothstep(0.72, 1.0, cosT));
  }

  // Peduncle keel sharpening (top and bottom)
  if (s > 0.68 && Math.abs(cosT) > 0.68) {
    rx *= lerp(1.0, 0.42, smoothstep(0.68, 0.90, s) * smoothstep(0.68, 1.0, Math.abs(cosT)));
  }

  // Ventral throat pleats: 24 longitudinal deep grooves on lower jaw & belly
  let pleatWave = 0;
  const pleatMask = smoothstep(0.04, 0.09, s) * (1.0 - smoothstep(0.41, 0.50, s)) * smoothstep(0.32, 0.70, -cosT);
  if (pleatMask > 0.001) {
    const uPleat = (Math.PI - Math.abs(theta)) * 22.0 / Math.PI;
    pleatWave = Math.cos(uPleat * Math.PI);
    const grooveDisp = pleatWave * 0.088 * pleatMask;
    ry += cosT * grooveDisp;
    rx += sinT * grooveDisp * 0.85;
  }

  // Recessed curved mouth line along jaw margin
  let mouthCrease = 0;
  if (s > 0.015 && s < 0.225) {
    const jawCurve = 0.06 + 0.34 * smoothstep(0.015, 0.215, s) - 0.06 * Math.sin(s * Math.PI * 5.0);
    const targetTheta = Math.PI * 0.5 + jawCurve;
    const dTheta = Math.abs(Math.abs(theta) - targetTheta);
    mouthCrease = Math.exp(-Math.pow(dTheta / 0.075, 2)) * (1.0 - smoothstep(0.19, 0.225, s));
    ry -= 0.10 * mouthCrease * cosT;
    rx -= 0.13 * mouthCrease * sinT;
  }

  const lenN = Math.hypot(rx, ry) || 1;
  rx += (rx / lenN) * radialBias;
  ry += (ry / lenN) * radialBias;

  outPos[0] = frame.pos[0] + frame.R[0] * rx + frame.U[0] * ry;
  outPos[1] = frame.pos[1] + frame.R[1] * rx + frame.U[1] * ry;
  outPos[2] = frame.pos[2] + frame.R[2] * rx + frame.U[2] * ry;

  return { pleatWave, pleatMask, mouthCrease };
}

/**
 * Evaluates a point on the long scalloped humpback pectoral fin.
 * Uses world-up blended axes so rollAngle never flips the near fin upward across the back.
 * side = +1 (near viewer right fin), -1 (far left fin).
 * u in [0 (shoulder root), 1 (swept wing tip)], v in [-1 (leading edge), +1 (trailing edge)].
 */
function samplePectoralPoint(frame, side, u, v, t, thickSign = 0, outPos = [0, 0, 0]) {
  const phase = (t / WHALE_CYCLE_S) * Math.PI * 2;
  const wingLen = side > 0 ? 5.15 : 4.25;

  // Shoulder socket sits low on the lateral flank
  const rootR = side * 1.38;
  const rootU = -0.82;
  const rootT = 0.06;
  const sX = frame.pos[0] + frame.R[0] * rootR + frame.U[0] * rootU + frame.T[0] * rootT;
  const sY = frame.pos[1] + frame.R[1] * rootR + frame.U[1] * rootU + frame.T[1] * rootT;
  const sZ = frame.pos[2] + frame.R[2] * rootR + frame.U[2] * rootU + frame.T[2] * rootT;

  // Express wing sweep directly in world space so silhouette is graceful from EVERY frame of the cycle!
  const span = u * wingLen;
  const breathe = Math.sin(phase + (side > 0 ? 0.2 : -0.8)) * 0.26 * u;
  let axX, axY, axZ;
  if (side > 0) {
    // Near wing: sweeps boldly DOWNWARD below the belly, gracefully BACK, AND TOWARD the viewer (+Z)!
    axX = sX - span * (0.34 + 0.14 * u);
    axY = sY - span * (0.72 - 0.12 * u) + Math.sin(u * Math.PI) * 0.10 + breathe;
    axZ = sZ + span * (0.68 + 0.08 * Math.sin(u * Math.PI * 0.8));
  } else {
    // Far wing: sweeps softly down, slightly forward & away into depth (-Z) beneath the chin
    axX = sX + span * (0.14 - 0.22 * u);
    axY = sY - span * (0.58 - 0.10 * u) + breathe * 0.8;
    axZ = sZ - span * 0.72;
  }

  // Chord width: broad graceful airfoil tapering smoothly to delicate tip
  const baseChord = (side > 0 ? 0.84 : 0.70) * Math.sin(Math.pow(u, 0.54) * Math.PI * 0.94) + 0.11 * (1 - u);
  // Iconic humpback leading-edge scalloped tubercle bumps!
  const scallop = v < 0 ? Math.pow(Math.max(0, Math.sin(u * Math.PI * 10.5)), 2.0) * 0.14 * (1 - u * 0.35) * (-v) : 0;
  const trailScallop = v > 0 ? Math.sin(u * Math.PI * 8.0) * 0.032 * v : 0;
  const chordOffset = v * baseChord - scallop + trailScallop;

  // Chord axis runs predominantly backward-left along the wing (-X, slight +Y tilt)
  const cX = -0.92;
  const cY = 0.22;
  const cZ = side > 0 ? -0.30 : 0.24;

  // Airfoil thickness normal perpendicular to wing blade
  const nX = 0.12;
  const nY = 0.72;
  const nZ = side > 0 ? 0.68 : -0.68;
  const thickness = (1.0 - v * v) * (0.14 * (1 - u * 0.72) + 0.02) * thickSign;

  outPos[0] = axX + chordOffset * cX + nX * thickness;
  outPos[1] = axY + chordOffset * cY + nY * thickness;
  outPos[2] = axZ + chordOffset * cZ + nZ * thickness;

  return { scallop };
}

/**
 * Evaluates a point on the scalloped crescent humpback tail flukes.
 * side = +1 / -1, u in [0 (median notch), 1 (fluke wingtip)], v in [-1 (leading edge), +1 (trailing edge)].
 */
function sampleFlukePoint(frame, side, u, v, t, thickSign = 0, outPos = [0, 0, 0]) {
  const phase = (t / WHALE_CYCLE_S) * Math.PI * 2;
  const halfSpan = 2.95;

  // Fluke planes flex flexibly behind the peduncle wave
  const pitchLag = Math.sin(phase - 3.6) * 0.36;
  const cP = Math.cos(pitchLag);
  const sP = Math.sin(pitchLag);

  // Subtle tilt so both crescent fluke wings read dramatically in three-quarter view!
  const flukeTwist = 0.42;
  const cF = Math.cos(flukeTwist);
  const sF = Math.sin(flukeTwist);

  const localR = side * u * halfSpan;
  const localTBase = -0.15 - Math.pow(u, 1.38) * 1.48;
  const chord = lerp(0.95, 0.14, Math.pow(u, 0.85));
  const trailSerrate = v > 0.3 ? Math.sin(u * Math.PI * 11.0) * 0.055 * smoothstep(0.3, 1.0, v) : 0;
  // Deep graceful median notch at u=0, v=+1
  const notch = v > 0 ? Math.exp(-Math.pow(u / 0.10, 2)) * 0.36 * v : 0;
  const localT = localTBase - (v * chord * 0.55) + notch + trailSerrate;
  const localU = (1 - v * v) * 0.09 * (1 - u * 0.72) * thickSign + Math.sin(u * Math.PI) * 0.14;

  // Apply pitch lag around R axis, then twist around T axis
  const t1 = localT * cP - localU * sP;
  const u1 = localT * sP + localU * cP;
  const r2 = localR * cF - u1 * sF;
  const u2 = localR * sF + u1 * cF;

  outPos[0] = frame.pos[0] + frame.R[0] * r2 + frame.U[0] * u2 + frame.T[0] * t1;
  outPos[1] = frame.pos[1] + frame.R[1] * r2 + frame.U[1] * u2 + frame.T[1] * t1;
  outPos[2] = frame.pos[2] + frame.R[2] * r2 + frame.U[2] * u2 + frame.T[2] * t1;
}

/**
 * Generates a rich deterministic color palette based on anatomical role.
 * Values are in linear-ish HDR-friendly warm range so bloom & ACES glow poetically.
 */
function roleColor(role, rand) {
  const j = (rand() - 0.5) * 0.08;
  switch (role) {
    case 'eye_iris':     // Radiant pale ice-amber jewel eye contrasting inside dark socket!
      return [1.85, 1.45, 0.78];
    case 'eye_rim':      // Delicate gold almond rim
      return [1.15 + j, 0.68 + j * 0.4, 0.20];
    case 'pleat_ridge':  // Warm honey-ivory throat pleats
      return [1.22 + j, 0.74 + j * 0.45, 0.26 + j * 0.3];
    case 'pleat_groove': // Deep smoky ember shadow grooves for crisp accordion throat pleats!
      return [0.40 + j * 0.3, 0.11 + j * 0.15, 0.025];
    case 'mouth_rim':    // Crisp golden-amber mouth seam contour
      return [1.26 + j, 0.68 + j * 0.4, 0.18];
    case 'tubercle':     // Luminous pale honey-pearl barnacle/tubercle knots
      return [1.38 + j, 1.02 + j * 0.4, 0.52];
    case 'pec_edge':     // Crisp scalloped ivory-gold leading fin margin
      return [1.28 + j, 0.80 + j * 0.4, 0.32];
    case 'pec_blade':    // Deep glowing tangerine-amber fin membrane
      return [1.02 + j, 0.40 + j * 0.35, 0.09];
    case 'fluke_edge':   // Golden crescent margin
      return [1.24 + j, 0.74 + j * 0.4, 0.26];
    case 'fluke_blade':  // Glowing burnt-orange fluke membrane
      return [0.96 + j, 0.36 + j * 0.3, 0.08];
    case 'dorsal':       // Deep dusk copper / vermilion for dramatic blue-hour countershading!
      return rand() < 0.22
        ? [0.68, 0.22, 0.09]
        : [0.80 + j, 0.26 + j * 0.3, 0.07];
    case 'blowhole':     // Luminous warm amber nostrils ring
      return [1.24 + j, 0.78 + j * 0.4, 0.28];
    case 'calf':         // Tender pearl-rose-coral glow distinguishing newborn calf!
      return [1.28 + j, 0.62 + j * 0.35, 0.46];
    default: {           // Rich molten saffron / tangerine / deep amber flank lanterns
      const r = rand();
      if (r < 0.34) return [1.14 + j, 0.52 + j * 0.4, 0.12];
      if (r < 0.68) return [1.02 + j, 0.36 + j * 0.3, 0.07];
      if (r < 0.88) return [1.22 + j, 0.68 + j * 0.4, 0.22];
      return [0.88 + j, 0.24 + j * 0.25, 0.06];
    }
  }
}

/**
 * Generates priority-ordered lantern specifications for the colossal humpback whale.
 * Priority 0 = critical anatomy (eye, mouth, tubercles, pleats, fin margins, flukes)
 * Priority 1 = dense shell structure
 * Priority 2 = fine infill lanterns (trimmed cleanly first on Low tier)
 */
export function generateWhaleLanternSpecs(maxCount = 4200) {
  const rand = mulberry32(420771);
  const specs = [];

  const pushSpec = (item) => {
    specs.push({
      kind: item.kind,         // 'body' | 'pec' | 'fluke'
      s: item.s ?? 0,
      theta: item.theta ?? 0,
      radialBias: item.radialBias ?? 0,
      side: item.side ?? 1,
      u: item.u ?? 0,
      v: item.v ?? 0,
      thickSign: item.thickSign ?? 0,
      role: item.role || 'flank',
      radius: (item.radius ?? 0.14) * 0.68,
      shape: item.shape ?? 0,  // 0=chochin, 1=globe, 2=oval, 3=lotus, 4=teardrop
      ribs: item.ribs ?? 6,
      color: item.color || roleColor(item.role || 'flank', rand),
      intensity: item.intensity ?? 1.0,
      pendLen: item.pendLen ?? 0.08,
      seed: rand(),
      phase: rand() * Math.PI * 2,
      priority: item.priority ?? 1,
    });
  };

  // --- PRIORITY 0: Signature Humpback Anatomy (Eyes, Mouth, Blowholes, Tubercles, Fin/Fluke Edges) ---

  // 1. Both Eyes (dark empty socket exclusion zone + almond gold lid rim + bright jewel iris!)
  const eyeS = 0.175;
  const eyeThetaAbs = Math.PI * 0.56;
  for (const side of [-1, 1]) {
    const centerTheta = side * eyeThetaAbs;
    // Jewel pupil/iris lantern
    pushSpec({
      kind: 'body',
      s: eyeS,
      theta: centerTheta,
      radialBias: 0.08,
      role: 'eye_iris',
      radius: 0.21,
      shape: 1,
      ribs: 4,
      intensity: 1.95,
      pendLen: 0.02,
      priority: 0,
    });
    // Almond eyelid orbital ring (16 fine crisp lanterns)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const ds = Math.cos(a) * 0.021;
      const dt = Math.sin(a) * 0.16;
      pushSpec({
        kind: 'body',
        s: clamp(eyeS + ds, 0.02, 0.98),
        theta: centerTheta + dt,
        radialBias: 0.05,
        role: 'eye_rim',
        radius: 0.085,
        shape: 1,
        ribs: 4,
        intensity: 1.32,
        pendLen: 0.02,
        priority: 0,
      });
    }
  }

  // 2. Curved Mouth Line (upper & lower jaw crisp amber margins)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 28; i++) {
      const s = lerp(0.018, 0.22, i / 27);
      const jawCurve = 0.06 + 0.34 * smoothstep(0.015, 0.215, s) - 0.06 * Math.sin(s * Math.PI * 5.0);
      const thetaBase = side * (Math.PI * 0.5 + jawCurve);
      // Upper lip rim
      pushSpec({
        kind: 'body',
        s,
        theta: thetaBase - side * 0.085,
        radialBias: 0.05,
        role: 'mouth_rim',
        radius: 0.095 + (1 - s * 3.0) * 0.02,
        shape: 2,
        ribs: 5,
        intensity: 1.24,
        pendLen: 0.03,
        priority: 0,
      });
      // Lower jaw rim
      pushSpec({
        kind: 'body',
        s,
        theta: thetaBase + side * 0.095,
        radialBias: 0.05,
        role: 'mouth_rim',
        radius: 0.10,
        shape: 2,
        ribs: 5,
        intensity: 1.18,
        pendLen: 0.03,
        priority: 0,
      });
    }
  }

  // 3. Rostrum & Chin Tubercles (iconic sensory bumps along humpback snout)
  const tubercleRows = [
    { theta: 0.0, count: 10 },
    { theta: 0.42, count: 8 },
    { theta: -0.42, count: 8 },
    { theta: 0.85, count: 6 },
    { theta: -0.85, count: 6 },
  ];
  for (const row of tubercleRows) {
    for (let i = 0; i < row.count; i++) {
      const s = lerp(0.022, 0.145, (i + 0.2 * rand()) / row.count);
      pushSpec({
        kind: 'body',
        s,
        theta: row.theta + (rand() - 0.5) * 0.08,
        radialBias: 0.10,
        role: 'tubercle',
        radius: 0.095 + rand() * 0.035,
        shape: 1,
        ribs: 4,
        intensity: 1.48,
        pendLen: 0.025,
        priority: 0,
      });
    }
  }
  // Chin barnacle/tubercle cluster under snout tip
  for (let i = 0; i < 14; i++) {
    pushSpec({
      kind: 'body',
      s: 0.015 + rand() * 0.055,
      theta: Math.PI - (rand() - 0.5) * 1.1,
      radialBias: 0.10,
      role: 'tubercle',
      radius: 0.09 + rand() * 0.04,
      shape: 1,
      ribs: 4,
      intensity: 1.45,
      pendLen: 0.03,
      priority: 0,
    });
  }

  // 4. Twin Blowholes ring at s = 0.145
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pushSpec({
        kind: 'body',
        s: 0.145 + Math.cos(a) * 0.016,
        theta: side * 0.20 + Math.sin(a) * 0.09,
        radialBias: 0.08,
        role: 'blowhole',
        radius: 0.08,
        shape: 1,
        ribs: 4,
        intensity: 1.42,
        pendLen: 0.02,
        priority: 0,
      });
    }
  }

  // 5. Dorsal hump ridge line highlighting silhouette against twilight sky
  for (let i = 0; i < 36; i++) {
    const s = lerp(0.18, 0.96, i / 35);
    const onHump = Math.exp(-Math.pow((s - 0.665) / 0.04, 2));
    pushSpec({
      kind: 'body',
      s,
      theta: (rand() - 0.5) * 0.10,
      radialBias: 0.06,
      role: onHump > 0.35 ? 'tubercle' : 'mouth_rim',
      radius: 0.095 + onHump * 0.03,
      shape: 2,
      ribs: 5,
      intensity: 1.12 + onHump * 0.35,
      pendLen: 0.03,
      priority: 0,
    });
  }

  // 6. Ventral Throat Pleat Ridges (unmistakable glowing accordion grooves!)
  const numPleatLines = 13; // symmetric ridges across belly
  for (let pIdx = 0; pIdx < numPleatLines; pIdx++) {
    const f = (pIdx / (numPleatLines - 1)) * 2 - 1; // -1 .. +1 across ventral arc
    const theta = Math.PI + f * 0.98;
    const countAlong = Math.round(24 - Math.abs(f) * 6);
    for (let j = 0; j < countAlong; j++) {
      const s = lerp(0.055, 0.44, j / Math.max(1, countAlong - 1));
      pushSpec({
        kind: 'body',
        s,
        theta,
        radialBias: 0.055,
        role: 'pleat_ridge',
        radius: 0.108 + rand() * 0.028,
        shape: j % 2 === 0 ? 0 : 2,
        ribs: 6,
        intensity: 1.24 + (1 - Math.abs(f)) * 0.18,
        pendLen: 0.09,
        priority: 0,
      });
    }
  }

  // 7. Long Scalloped Pectoral Fins (near & far wings!)
  for (const side of [-1, 1]) {
    // Scalloped bright leading edge margin
    for (let i = 0; i < 48; i++) {
      const u = lerp(0.02, 0.99, i / 47);
      const bump = Math.pow(Math.max(0, Math.sin(u * Math.PI * 10.5)), 2.0);
      pushSpec({
        kind: 'pec',
        side,
        u,
        v: -0.98,
        thickSign: 0,
        role: bump > 0.62 ? 'tubercle' : 'pec_edge',
        radius: lerp(0.135, 0.075, u) + bump * 0.025,
        shape: bump > 0.62 ? 1 : 4,
        ribs: 5,
        intensity: 1.32 + bump * 0.32,
        pendLen: 0.08,
        priority: 0,
      });
    }
    // Delicate trailing edge margin
    for (let i = 0; i < 34; i++) {
      const u = lerp(0.05, 0.97, i / 33);
      pushSpec({
        kind: 'pec',
        side,
        u,
        v: 0.94,
        thickSign: 0,
        role: 'pec_edge',
        radius: lerp(0.11, 0.06, u),
        shape: 4,
        ribs: 4,
        intensity: 1.04,
        pendLen: 0.10,
        priority: 0,
      });
    }
    // Sculpted airfoil ribs across both fin surfaces (denser on near hero wing!)
    const pecCols = side > 0 ? 28 : 18;
    for (let i = 0; i < pecCols; i++) {
      const u = lerp(0.03, 0.95, i / (pecCols - 1));
      const vSteps = Math.max(3, Math.round(lerp(side > 0 ? 10 : 7, 3, u)));
      for (let j = 0; j < vSteps; j++) {
        const v = lerp(-0.78, 0.78, j / Math.max(1, vSteps - 1)) + (rand() - 0.5) * 0.08;
        const thickSign = (i + j) % 2 === 0 ? 1 : -1;
        pushSpec({
          kind: 'pec',
          side,
          u: clamp(u + (rand() - 0.5) * 0.03, 0.02, 0.98),
          v: clamp(v, -0.92, 0.92),
          thickSign,
          role: v < -0.25 ? 'pec_edge' : 'pec_blade',
          radius: lerp(0.135, 0.072, u) * (0.85 + rand() * 0.30),
          shape: v > 0.2 ? 4 : rand() < 0.5 ? 2 : 0,
          ribs: 6,
          intensity: 0.95 + (1 - Math.abs(v)) * 0.25,
          pendLen: 0.09 + 0.05 * u,
          priority: i % 2 === 0 ? 0 : 1,
        });
      }
    }
  }

  // 8. Scalloped Crescent Flukes (both wings!)
  for (const side of [-1, 1]) {
    // Leading margin
    for (let i = 0; i < 34; i++) {
      const u = lerp(0.02, 0.99, i / 33);
      pushSpec({
        kind: 'fluke',
        side,
        u,
        v: -0.96,
        thickSign: 0,
        role: u > 0.85 ? 'tubercle' : 'fluke_edge',
        radius: lerp(0.13, 0.075, u),
        shape: 4,
        ribs: 5,
        intensity: 1.32,
        pendLen: 0.09,
        priority: 0,
      });
    }
    // Trailing scalloped margin
    for (let i = 0; i < 28; i++) {
      const u = lerp(0.03, 0.96, i / 27);
      pushSpec({
        kind: 'fluke',
        side,
        u,
        v: 0.96,
        thickSign: 0,
        role: 'fluke_edge',
        radius: lerp(0.105, 0.062, u),
        shape: 4,
        ribs: 4,
        intensity: 1.02,
        pendLen: 0.11,
        priority: 0,
      });
    }
    // Fluke internal radiating ribs
    for (let i = 0; i < 16; i++) {
      const u = lerp(0.05, 0.92, i / 15);
      const vCount = Math.max(2, Math.round(lerp(6, 2, u)));
      for (let j = 0; j < vCount; j++) {
        const v = lerp(-0.74, 0.74, j / Math.max(1, vCount - 1));
        pushSpec({
          kind: 'fluke',
          side,
          u: clamp(u + (rand() - 0.5) * 0.03, 0.02, 0.98),
          v: clamp(v + (rand() - 0.5) * 0.12, -0.88, 0.88),
          thickSign: (i + j) % 2 === 0 ? 1 : -1,
          role: 'fluke_blade',
          radius: lerp(0.125, 0.068, u) * (0.86 + rand() * 0.28),
          shape: rand() < 0.5 ? 0 : 2,
          ribs: 5,
          intensity: 0.96 + (1 - u) * 0.22,
          pendLen: 0.10,
          priority: i % 2 === 0 ? 0 : 1,
        });
      }
    }
  }

  // --- PRIORITY 1 & 2: Full Sculpted Whale Body Lantern Skin ---
  // Skip eye socket exclusion zones so the jewel eye reads razor crisp!
  const remaining = Math.max(0, maxCount - specs.length);
  const rings = 56;
  const allocated = [];

  for (let rIdx = 0; rIdx < rings; rIdx++) {
    const s = lerp(0.015, 0.975, rIdx / (rings - 1));
    const { w, hu, hd } = whaleProfile(s);
    const circ = Math.PI * (w + (hu + hd) * 0.5) * 2.0;
    allocated.push(Math.max(12, Math.round(circ * 6.5)));
  }
  const totalAlloc = allocated.reduce((a, b) => a + b, 0);
  const scaleAlloc = remaining / Math.max(1, totalAlloc);

  for (let rIdx = 0; rIdx < rings; rIdx++) {
    const s = lerp(0.015, 0.975, rIdx / (rings - 1));
    const ringCount = Math.max(10, Math.round(allocated[rIdx] * scaleAlloc));
    const { w, hu, hd } = whaleProfile(s);
    const avgRad = (w + (hu + hd) * 0.5) * 0.5;

    for (let j = 0; j < ringCount; j++) {
      const jitterTheta = (rand() - 0.5) * ((Math.PI * 2) / ringCount) * 0.72;
      const theta = -Math.PI + ((j + 0.5 * (rIdx % 2)) / ringCount) * Math.PI * 2 + jitterTheta;
      const sj = clamp(s + (rand() - 0.5) * 0.013, 0.01, 0.985);

      // Eye hollow exclusion zone (wider so dark eye socket reads unmistakably crisp!)
      const dsEye = Math.abs(sj - eyeS);
      const dtEye = Math.abs(Math.abs(theta) - eyeThetaAbs);
      if (dsEye < 0.036 && dtEye < 0.25) {
        continue;
      }
      // Subtle mouth crease gap for dark carved smile silhouette
      if (sj > 0.018 && sj < 0.22) {
        const jawCurve = 0.06 + 0.34 * smoothstep(0.015, 0.215, sj) - 0.06 * Math.sin(sj * Math.PI * 5.0);
        if (Math.abs(Math.abs(theta) - (Math.PI * 0.5 + jawCurve)) < 0.075) {
          continue;
        }
      }

      const cosT = Math.cos(theta);
      const inPleatZone = sj > 0.045 && sj < 0.44 && cosT < -0.35;
      let role = 'flank';
      let radBias = 0;
      let radius = clamp(0.11 + avgRad * 0.042 + (rand() - 0.5) * 0.045, 0.095, 0.22);
      let intensity = 0.96 + rand() * 0.24;

      if (cosT > 0.48) {
        role = 'dorsal';
        intensity *= 0.80;
        radius *= 0.94;
      } else if (inPleatZone) {
        const uPleat = (Math.PI - Math.abs(theta)) * 22.0 / Math.PI;
        const crest = Math.cos(uPleat * Math.PI);
        if (crest < -0.25) {
          // Sparse dim ember lanterns inside throat grooves for rich 3D contrast!
          if (rand() < 0.45) continue;
          role = 'pleat_groove';
          radBias = -0.02;
          radius *= 0.72;
          intensity *= 0.62;
        } else {
          role = 'pleat_ridge';
          intensity *= 1.15;
        }
      } else if (cosT < -0.35) {
        role = 'pleat_ridge';
        intensity *= 1.06;
      }

      const shapePick = rand();
      const shape = shapePick < 0.40 ? 0 : shapePick < 0.68 ? 2 : shapePick < 0.86 ? 1 : 3;
      const ribs = shape === 0 ? 7 : shape === 2 ? 6 : 5;
      const priority = (rIdx + j) % 3 === 0 ? 1 : 2;

      pushSpec({
        kind: 'body',
        s: sj,
        theta,
        radialBias: radBias + (rand() - 0.5) * 0.055,
        role,
        radius,
        shape,
        ribs,
        intensity,
        pendLen: 0.08 + rand() * 0.14,
        priority,
      });
    }
  }

  // Sort deterministically by priority so trimming keeps critical anatomy 100% intact
  specs.sort((a, b) => a.priority - b.priority);
  return specs.slice(0, maxCount);
}

/**
 * Evaluates all whale lantern anchor positions at simulation time t into target arrays.
 * Reusable frame cache avoids per-lantern GC allocations.
 */
export function buildSpineFrameCache(steps = 96) {
  const frames = [];
  for (let i = 0; i <= steps; i++) {
    frames.push({
      pos: [0, 0, 0],
      T: [1, 0, 0],
      R: [0, 0, 1],
      U: [0, 1, 0],
      tmp0: [0, 0, 0],
      tmp1: [0, 0, 0],
      tailBeatDeriv: 0,
      rollAngle: 0,
    });
  }
  return frames;
}

export function updateSpineFrameCache(frames, t) {
  const steps = frames.length - 1;
  for (let i = 0; i <= steps; i++) {
    evaluateWhaleSpine(t, i / steps, frames[i]);
  }
}

export function sampleCachedFrame(frames, s, outFrame) {
  const steps = frames.length - 1;
  const f = clamp(s, 0, 1) * steps;
  const i0 = Math.floor(f);
  const i1 = Math.min(steps, i0 + 1);
  const k = f - i0;
  const a = frames[i0];
  const b = frames[i1];
  for (let c = 0; c < 3; c++) {
    outFrame.pos[c] = lerp(a.pos[c], b.pos[c], k);
    outFrame.T[c] = lerp(a.T[c], b.T[c], k);
    outFrame.R[c] = lerp(a.R[c], b.R[c], k);
    outFrame.U[c] = lerp(a.U[c], b.U[c], k);
  }
  vec3NormalizeOut(outFrame.T, outFrame.T[0], outFrame.T[1], outFrame.T[2]);
  vec3NormalizeOut(outFrame.R, outFrame.R[0], outFrame.R[1], outFrame.R[2]);
  vec3NormalizeOut(outFrame.U, outFrame.U[0], outFrame.U[1], outFrame.U[2]);
  outFrame.tailBeatDeriv = lerp(a.tailBeatDeriv, b.tailBeatDeriv, k);
  outFrame.rollAngle = lerp(a.rollAngle, b.rollAngle, k);
  return outFrame;
}

const _tmpFrame = { pos: [0, 0, 0], T: [1, 0, 0], R: [0, 0, 1], U: [0, 1, 0], tailBeatDeriv: 0, rollAngle: 0 };

export function evaluateSpecWorldPos(spec, frames, t, outPos) {
  if (spec.kind === 'body') {
    sampleCachedFrame(frames, spec.s, _tmpFrame);
    sampleBodyPoint(_tmpFrame, spec.s, spec.theta, spec.radialBias, outPos);
  } else if (spec.kind === 'pec') {
    sampleCachedFrame(frames, 0.275, _tmpFrame);
    samplePectoralPoint(_tmpFrame, spec.side, spec.u, spec.v, t, spec.thickSign, outPos);
  } else {
    sampleCachedFrame(frames, 0.965, _tmpFrame);
    sampleFlukePoint(_tmpFrame, spec.side, spec.u, spec.v, t, spec.thickSign, outPos);
  }
}

/**
 * Returns blowhole twin nozzle world coordinates and upward spray direction for exhale fountain.
 */
export function getBlowholePositions(frames, outLeft, outRight, outUp) {
  sampleCachedFrame(frames, 0.145, _tmpFrame);
  const { hu } = whaleProfile(0.145);
  for (let c = 0; c < 3; c++) {
    outUp[c] = _tmpFrame.U[c] * 0.95 + _tmpFrame.T[c] * 0.15;
    outLeft[c] = _tmpFrame.pos[c] + _tmpFrame.U[c] * (hu + 0.12) - _tmpFrame.R[c] * 0.22;
    outRight[c] = _tmpFrame.pos[c] + _tmpFrame.U[c] * (hu + 0.12) + _tmpFrame.R[c] * 0.22;
  }
  vec3NormalizeOut(outUp, outUp[0], outUp[1], outUp[2]);
}

/**
 * Computes key dynamic light cluster positions from current whale pose for:
 *   1) Broken amber water reflection glitter ribbons
 *   2) Warm amber bounce lighting on the stone arch & wet quay walls
 */
export function getWhaleLightClusters(frames, t, outArray) {
  // 8 primary light anchors across the whale body, fins, and flukes
  const specs = [
    { s: 0.08, uBias: -0.2, rBias: 0.4, color: [1.0, 0.72, 0.34], power: 1.05 },  // snout/jaw
    { s: 0.22, uBias: -0.9, rBias: 0.7, color: [1.0, 0.78, 0.42], power: 1.45 },  // glowing throat pleats
    { s: 0.34, uBias: -0.7, rBias: 0.6, color: [1.0, 0.66, 0.28], power: 1.35 },  // mid belly
    { s: 0.50, uBias: -0.4, rBias: 0.4, color: [1.0, 0.58, 0.22], power: 1.05 },  // rear torso
    { s: 0.74, uBias: -0.2, rBias: 0.2, color: [0.98, 0.52, 0.20], power: 0.85 }, // peduncle
    { s: 0.96, uBias: 0.0,  rBias: 0.0, color: [1.0, 0.62, 0.26], power: 0.95 },  // flukes
  ];

  let idx = 0;
  for (const sp of specs) {
    sampleCachedFrame(frames, sp.s, _tmpFrame);
    outArray[idx * 8 + 0] = _tmpFrame.pos[0] + _tmpFrame.U[0] * sp.uBias + _tmpFrame.R[0] * sp.rBias;
    outArray[idx * 8 + 1] = _tmpFrame.pos[1] + _tmpFrame.U[1] * sp.uBias + _tmpFrame.R[1] * sp.rBias;
    outArray[idx * 8 + 2] = _tmpFrame.pos[2] + _tmpFrame.U[2] * sp.uBias + _tmpFrame.R[2] * sp.rBias;
    outArray[idx * 8 + 3] = sp.power;
    outArray[idx * 8 + 4] = sp.color[0];
    outArray[idx * 8 + 5] = sp.color[1];
    outArray[idx * 8 + 6] = sp.color[2];
    outArray[idx * 8 + 7] = 1.0;
    idx++;
  }

  // Cluster 6: sweeping near pectoral wing center
  const pecPos = [0, 0, 0];
  sampleCachedFrame(frames, 0.275, _tmpFrame);
  samplePectoralPoint(_tmpFrame, 1, 0.55, -0.2, t, 0, pecPos);
  outArray[idx * 8 + 0] = pecPos[0];
  outArray[idx * 8 + 1] = pecPos[1];
  outArray[idx * 8 + 2] = pecPos[2];
  outArray[idx * 8 + 3] = 1.2;
  outArray[idx * 8 + 4] = 1.0;
  outArray[idx * 8 + 5] = 0.72;
  outArray[idx * 8 + 6] = 0.36;
  outArray[idx * 8 + 7] = 1.0;
  idx++;

  // Cluster 7: near pectoral tip
  samplePectoralPoint(_tmpFrame, 1, 0.90, -0.1, t, 0, pecPos);
  outArray[idx * 8 + 0] = pecPos[0];
  outArray[idx * 8 + 1] = pecPos[1];
  outArray[idx * 8 + 2] = pecPos[2];
  outArray[idx * 8 + 3] = 0.72;
  outArray[idx * 8 + 4] = 1.0;
  outArray[idx * 8 + 5] = 0.78;
  outArray[idx * 8 + 6] = 0.44;
  outArray[idx * 8 + 7] = 1.0;
}

/**
 * Translucent inner whale veil mesh (very subtle dark-blue ghost volume + faint warm belly)
 * inset slightly behind the lantern shell so near-side throat pleats, eye, and fin pop in 3D!
 */
export function createWhaleCoreMesh() {
  const sSegs = 28;
  const tSegs = 18;
  const pecU = 8, pecV = 4;
  const flukeU = 6, flukeV = 3;

  const bodyVerts = (sSegs + 1) * (tSegs + 1);
  const pecVerts = 2 * (pecU + 1) * (pecV + 1);
  const flukeVerts = 2 * (flukeU + 1) * (flukeV + 1);
  const totalVerts = bodyVerts + pecVerts + flukeVerts;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const meta = new Float32Array(totalVerts * 2); // (s, ventralMask)
  const indices = [];

  // Body topology
  for (let i = 0; i < sSegs; i++) {
    for (let j = 0; j < tSegs; j++) {
      const a = i * (tSegs + 1) + j;
      const b = a + 1;
      const c = a + (tSegs + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  // Pectoral fins
  let base = bodyVerts;
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    for (let i = 0; i < pecU; i++) {
      for (let j = 0; j < pecV; j++) {
        const a = base + i * (pecV + 1) + j;
        const b = a + 1;
        const c = a + (pecV + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    base += (pecU + 1) * (pecV + 1);
  }
  // Flukes
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    for (let i = 0; i < flukeU; i++) {
      for (let j = 0; j < flukeV; j++) {
        const a = base + i * (flukeV + 1) + j;
        const b = a + 1;
        const c = a + (flukeV + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    base += (flukeU + 1) * (flukeV + 1);
  }

  return {
    positions,
    normals,
    meta,
    indices: new Uint32Array(indices),
    sSegs,
    tSegs,
    pecU,
    pecV,
    flukeU,
    flukeV,
  };
}

export function updateWhaleCoreMesh(core, frames, t) {
  const { positions, normals, meta, sSegs, tSegs, pecU, pecV, flukeU, flukeV } = core;
  const p = [0, 0, 0];
  let vIdx = 0;

  for (let i = 0; i <= sSegs; i++) {
    const s = lerp(0.015, 0.985, i / sSegs);
    sampleCachedFrame(frames, s, _tmpFrame);
    for (let j = 0; j <= tSegs; j++) {
      const theta = -Math.PI + (j / tSegs) * Math.PI * 2;
      // Slightly inset so lanterns hover cleanly outside the ghost volume
      sampleBodyPoint(_tmpFrame, s, theta, -0.10, p);
      positions[vIdx * 3 + 0] = p[0];
      positions[vIdx * 3 + 1] = p[1];
      positions[vIdx * 3 + 2] = p[2];

      const nx = p[0] - _tmpFrame.pos[0];
      const ny = p[1] - _tmpFrame.pos[1];
      const nz = p[2] - _tmpFrame.pos[2];
      const nl = Math.hypot(nx, ny, nz) || 1;
      normals[vIdx * 3 + 0] = nx / nl;
      normals[vIdx * 3 + 1] = ny / nl;
      normals[vIdx * 3 + 2] = nz / nl;

      meta[vIdx * 2 + 0] = s;
      meta[vIdx * 2 + 1] = clamp(-Math.cos(theta) * 0.5 + 0.5, 0, 1);
      vIdx++;
    }
  }

  // Pectoral thin translucent veils
  sampleCachedFrame(frames, 0.275, _tmpFrame);
  for (const side of [1, -1]) {
    for (let i = 0; i <= pecU; i++) {
      const u = i / pecU;
      for (let j = 0; j <= pecV; j++) {
        const v = lerp(-0.92, 0.92, j / pecV);
        samplePectoralPoint(_tmpFrame, side, u, v, t, 0, p);
        positions[vIdx * 3 + 0] = p[0];
        positions[vIdx * 3 + 1] = p[1];
        positions[vIdx * 3 + 2] = p[2];
        normals[vIdx * 3 + 0] = _tmpFrame.U[0];
        normals[vIdx * 3 + 1] = _tmpFrame.U[1];
        normals[vIdx * 3 + 2] = _tmpFrame.U[2];
        meta[vIdx * 2 + 0] = 0.28 + u * 0.14;
        meta[vIdx * 2 + 1] = 0.45;
        vIdx++;
      }
    }
  }

  // Fluke thin translucent veils
  sampleCachedFrame(frames, 0.965, _tmpFrame);
  for (const side of [1, -1]) {
    for (let i = 0; i <= flukeU; i++) {
      const u = i / flukeU;
      for (let j = 0; j <= flukeV; j++) {
        const v = lerp(-0.9, 0.9, j / flukeV);
        sampleFlukePoint(_tmpFrame, side, u, v, t, 0, p);
        positions[vIdx * 3 + 0] = p[0];
        positions[vIdx * 3 + 1] = p[1];
        positions[vIdx * 3 + 2] = p[2];
        normals[vIdx * 3 + 0] = _tmpFrame.U[0];
        normals[vIdx * 3 + 1] = _tmpFrame.U[1];
        normals[vIdx * 3 + 2] = _tmpFrame.U[2];
        meta[vIdx * 2 + 0] = 0.96;
        meta[vIdx * 2 + 1] = 0.35;
        vIdx++;
      }
    }
  }
}

/**
 * Generates a delicate miniature Lantern Calf (~200 pearl-peach-gold lanterns)
 * that surprises patient viewers after ~33s by emerging from beneath the stone arch,
 * gliding under its mother's pectoral fin, exhaling sparks, and returning to the canal.
 */
export function generateCalfLanternSpecs(count = 190) {
  const rand = mulberry32(991234);
  const specs = [];
  for (let i = 0; i < count; i++) {
    let kind = 'body';
    let s = rand();
    let theta = (rand() - 0.5) * Math.PI * 2;
    let side = 1;
    let u = 0;
    let v = 0;
    if (i < 24) {
      kind = 'pec';
      side = i < 12 ? 1 : -1;
      u = (i % 12) / 11;
      v = rand() < 0.5 ? -0.85 : 0.6;
    } else if (i < 42) {
      kind = 'fluke';
      side = i < 33 ? 1 : -1;
      u = ((i - 24) % 9) / 8;
      v = rand() < 0.5 ? -0.7 : 0.7;
    } else if (i === 42 || i === 43) {
      // Calf bright jewel eyes
      kind = 'body';
      s = 0.19;
      theta = (i === 42 ? 1 : -1) * Math.PI * 0.56;
    }
    const col = i === 42 || i === 43
      ? [1.8, 1.6, 1.2]
      : roleColor('calf', rand);
    specs.push({
      kind,
      s,
      theta,
      side,
      u,
      v,
      color: col,
      radius: i === 42 || i === 43 ? 0.11 : 0.068 + rand() * 0.042,
      shape: i % 3 === 0 ? 1 : 2,
      ribs: 4,
      seed: rand(),
      phase: rand() * Math.PI * 2,
    });
  }
  return specs;
}

/**
 * Evaluates calf swim path active window in [0..1], or null if resting underwater.
 */
export function getCalfProgress(t) {
  if (t < CALF_START_S) return -1;
  const local = (t - CALF_START_S) % CALF_PERIOD_S;
  if (local > CALF_DURATION_S) return -1;
  return local / CALF_DURATION_S;
}

export function evaluateCalfLanternWorldPos(spec, t, progress, motherFrames, outPos) {
  // Smooth arch emerge from under the stone arch (-Z), sweep playfully below mother's sweeping wing!
  const arc = smoothstep(0.0, 1.0, progress);
  const emergeY = Math.sin(progress * Math.PI);
  const cx = lerp(-4.2, 4.6, arc) + Math.sin(progress * Math.PI * 2.0) * 0.9;
  const cy = -0.35 + emergeY * 2.35 + Math.sin(t * 1.6) * 0.14;
  const cz = lerp(-16.5, 6.2, smoothstep(0.0, 0.68, progress)) + Math.sin(progress * Math.PI * 1.3) * 1.4;

  // Approximate forward tangent heading toward right-front while surfacing
  const dx = 8.0 + Math.cos(progress * Math.PI * 2.0) * 6.0;
  const dy = Math.cos(progress * Math.PI) * 4.5;
  const dz = 18.0 * (progress < 0.72 ? 1.0 : -0.3);
  const lenT = Math.hypot(dx, dy, dz) || 1;
  const Tx = dx / lenT, Ty = dy / lenT, Tz = dz / lenT;
  const Rx = -Tz, Ry = 0, Rz = Tx;
  const lenR = Math.hypot(Rx, Ry, Rz) || 1;
  const rnx = Rx / lenR, rny = Ry / lenR, rnz = Rz / lenR;
  const Ux = rny * Tz - rnz * Ty;
  const Uy = rnz * Tx - rnx * Tz;
  const Uz = rnx * Ty - rny * Tx;

  // Scale calf to ~28% of mother's length (~4.4m)
  const sc = 0.27;
  if (spec.kind === 'body') {
    const s = spec.s;
    const { w, hu, hd } = whaleProfile(s);
    const wave = Math.sin(t * 2.8 - s * 3.8) * 0.42 * s * s;
    const fwd = (0.5 - s) * 14.5 * sc;
    const cosT = Math.cos(spec.theta);
    const sinT = Math.sin(spec.theta);
    const ry = (cosT >= 0 ? hu * cosT : hd * cosT) * sc + wave;
    const rx = w * sinT * sc;
    outPos[0] = cx + Tx * fwd + rnx * rx + Ux * ry;
    outPos[1] = cy + Ty * fwd + rny * rx + Uy * ry;
    outPos[2] = cz + Tz * fwd + rnz * rx + Uz * ry;
  } else if (spec.kind === 'pec') {
    const span = spec.u * 1.45;
    const fwd = 0.65 - span * 0.35 - spec.v * 0.22;
    const rx = spec.side * (0.42 + span * 0.78);
    const ry = -0.18 - span * 0.38 + Math.sin(t * 2.6 + spec.u) * 0.14 * spec.u;
    outPos[0] = cx + Tx * fwd + rnx * rx + Ux * ry;
    outPos[1] = cy + Ty * fwd + rny * rx + Uy * ry;
    outPos[2] = cz + Tz * fwd + rnz * rx + Uz * ry;
  } else {
    const wave = Math.sin(t * 2.8 - 3.8) * 0.42;
    const fwd = -1.95 - spec.u * 0.42 - spec.v * 0.24;
    const rx = spec.side * spec.u * 0.82;
    const ry = wave + 0.05;
    outPos[0] = cx + Tx * fwd + rnx * rx + Ux * ry;
    outPos[1] = cy + Ty * fwd + rny * rx + Uy * ry;
    outPos[2] = cz + Tz * fwd + rnz * rx + Uz * ry;
  }

  return { cx, cy, cz, fade: smoothstep(0.0, 0.12, progress) * (1.0 - smoothstep(0.86, 1.0, progress)) };
}
