'use strict';
// Bootstrap, main loop, daylight presets, dynamic objects, UI, discovery, adaptive quality.

const World = buildWorld();
let gl = null;
let time = 0;
let lastTime = 0;
let lastFps = 0;
let qualityScale = 1;
let maxScale = 1;
let frameAcc = 0, frameCount = 0;

const DayPresets = [
  { name: 'Day', sunDir: vnorm([-0.72, 0.45, 0.52]), sunColor: [1.0, 0.9, 0.75], ambSky: [0.38, 0.45, 0.58], ambGround: [0.26, 0.24, 0.22], zenith: [0.29, 0.5, 0.83], horizon: [0.81, 0.89, 0.96], fogColor: [0.81, 0.89, 0.96], night: 0, emissive: 0.25 },
  { name: 'Golden hour', sunDir: vnorm([-0.85, 0.18, 0.5]), sunColor: [1.0, 0.55, 0.28], ambSky: [0.4, 0.38, 0.45], ambGround: [0.32, 0.24, 0.2], zenith: [0.23, 0.35, 0.6], horizon: [0.96, 0.69, 0.42], fogColor: [0.94, 0.71, 0.47], night: 0.15, emissive: 0.5 },
  { name: 'Dusk', sunDir: vnorm([-0.75, 0.06, 0.66]), sunColor: [1.0, 0.5, 0.32], ambSky: [0.22, 0.24, 0.4], ambGround: [0.18, 0.15, 0.18], zenith: [0.07, 0.11, 0.3], horizon: [0.42, 0.32, 0.48], fogColor: [0.4, 0.32, 0.45], night: 0.55, emissive: 0.9 },
  { name: 'Night', sunDir: vnorm([0.4, 0.6, -0.5]), sunColor: [0.45, 0.55, 0.85], ambSky: [0.12, 0.16, 0.28], ambGround: [0.08, 0.08, 0.12], zenith: [0.03, 0.05, 0.14], horizon: [0.1, 0.16, 0.3], fogColor: [0.09, 0.14, 0.26], night: 1, emissive: 1.4 },
];
const dayState = { from: 0, to: 0, t: 1 };

function cycleDay() {
  dayState.from = dayState.to;
  dayState.to = (dayState.to + 1) % DayPresets.length;
  dayState.t = 0;
  showToast('Daylight: ' + DayPresets[dayState.to].name);
}

function sampleDaylight(dt) {
  if (dayState.t < 1) dayState.t = Math.min(1, dayState.t + dt / 2.5);
  const u = easeInOut(dayState.t);
  const a = DayPresets[dayState.from], b = DayPresets[dayState.to];
  const out = {};
  for (const key of ['sunColor', 'ambSky', 'ambGround', 'zenith', 'horizon', 'fogColor']) out[key] = vlerp(a[key], b[key], u);
  out.sunDir = vnorm(vlerp(a.sunDir, b.sunDir, u));
  out.night = lerp(a.night, b.night, u);
  out.emissive = lerp(a.emissive, b.emissive, u);
  return out;
}

// ---------------- UI ----------------

let toastTimer = null;
function showToast(text, ms) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms || 3200);
}

function toggleUI() {
  document.body.classList.toggle('ui-hidden');
}

let hintTimer = null;
function updateHint() {
  const h = document.getElementById('hint');
  if (!h) return;
  h.textContent = Ride.active
    ? 'W/S speed \u00b7 A/D steer \u00b7 drag to pitch \u00b7 Space lift \u00b7 C dive \u00b7 Shift boost \u00b7 G dismount \u00b7 R courier run \u00b7 M atlas \u00b7 T tour'
    : 'Drag to steer \u00b7 WASD fly \u00b7 Space / C climb \u00b7 Shift boost \u00b7 T tour \u00b7 1-7 landmarks \u00b7 L daylight \u00b7 H hide UI \u00b7 G dragon ride \u00b7 R courier run \u00b7 M atlas';
  const rb = document.getElementById('ride-btn');
  if (rb) rb.textContent = Ride.active ? 'DISMOUNT' : 'RIDE';
  h.classList.remove('fade');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => h.classList.add('fade'), 6000);
}

Actions.tour = () => { resumeTour(); updateHint(); showToast('Aerial tour resumed'); };
Actions.day = () => cycleDay();
Actions.hide = () => toggleUI();
Actions.ride = () => {
  toggleRide();
  updateHint();
  showToast(Ride.active ? 'Dragon ride \u2014 G or DISMOUNT to exit \u00b7 R courier run' : 'Free flight \u2014 T for tour');
};
Actions.courier = () => { courierKey(); updateHint(); };
Actions.courierBtn = () => { toggleCourier(); updateHint(); };
Actions.atlas = () => { toggleAtlas(); };
Actions.atlasClose = () => { if (Atlas.open) closeAtlas(); };
Actions.landmark = (code) => {
  if (Courier.active) { showToast('Courier run active \u2014 press R to leave it first'); return; }
  const lm = World.landmarks.find((l) => l.key === code);
  if (lm) { startGlide(lm); updateHint(); showToast(lm.name); }
};

function initUI() {
  setTimeout(() => { const h = document.getElementById('hint'); if (h) h.classList.add('fade'); }, 9000);
  const rideBtn = document.getElementById('ride-btn');
  if (rideBtn) rideBtn.addEventListener('click', () => { if (Actions.ride) Actions.ride(); });
  const courierBtn = document.getElementById('courier-btn');
  if (courierBtn) courierBtn.addEventListener('click', () => { if (Actions.courierBtn) Actions.courierBtn(); });
  const atlasCloseBtn = document.getElementById('atlas-close');
  if (atlasCloseBtn) atlasCloseBtn.addEventListener('click', () => closeAtlas());
  const atlasEl = document.getElementById('atlas');
  if (atlasEl) atlasEl.addEventListener('click', (e) => { if (e.target === atlasEl) closeAtlas(); });
  document.querySelectorAll('#touch-buttons .tbtn').forEach((btn) => {
    const code = btn.dataset.key;
    const act = btn.dataset.action;
    btn.addEventListener('touchstart', (e) => {
      if (e.cancelable) e.preventDefault();
      if (act && Actions[act]) Actions[act]();
      else if (code) Input.keys[code] = true;
    });
    const release = (e) => { if (e.cancelable) e.preventDefault(); if (code) Input.keys[code] = false; };
    btn.addEventListener('touchend', release);
    btn.addEventListener('touchcancel', release);
  });
  if ('ontouchstart' in window || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) {
    document.body.classList.add('touch');
  }
}

// ---------------- courier run logic ----------------

function fmtTime(s) {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return m + ':' + String(ss).padStart(2, '0');
}

function updateCourierHud() {
  const el = document.getElementById('courier-hud');
  if (!el) return;
  if (!Courier.active) { el.classList.remove('show'); return; }
  el.classList.add('show');
  if (Courier.done) {
    el.textContent = 'Courier complete \u00b7 ' + fmtTime(Courier.elapsed) + ' \u00b7 R to replay';
  } else {
    el.textContent = 'Courier \u00b7 gate ' + Math.min(Courier.next + 1, Courier.hoops.length) + '/' + Courier.hoops.length + ' \u00b7 ' + fmtTime(time - Courier.startTime);
  }
}

function spawnStreamers(pos, count) {
  const palette = [
    [1.0, 0.82, 0.35], [0.35, 0.9, 0.6], [0.95, 0.55, 0.3],
    [0.45, 0.7, 1.0], [1.0, 1.0, 1.0], [1.0, 0.45, 0.55],
  ];
  for (let i = 0; i < count && Courier.streamers.length < 60; i++) {
    const c = palette[i % palette.length];
    const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - Math.PI / 2;
    const sp = 8 + Math.random() * 14;
    Courier.streamers.push({
      x: pos[0], y: pos[1], z: pos[2],
      vx: Math.cos(a) * Math.cos(e) * sp,
      vy: Math.sin(e) * sp + 6,
      vz: Math.sin(a) * Math.cos(e) * sp,
      life: 1, size: 1.2 + Math.random() * 1.2,
      r: c[0], g: c[1], b: c[2],
    });
  }
}

function completeCourier() {
  Courier.done = true;
  Courier.elapsed = time - Courier.startTime;
  spawnStreamers(Courier.hoops[Courier.hoops.length - 1].pos, 36);
  spawnStreamers(Ride.pos, 12);
  showToast('Courier run complete \u2014 ' + fmtTime(Courier.elapsed) + ' \u2014 R to replay', 6000);
  updateCourierHud();
}

function updateCourier(dt) {
  if (!Courier.active) { updateCourierHud(); return; }
  for (const h of Courier.hoops) if (h.flash > 0) h.flash = Math.max(0, h.flash - dt * 1.5);
  if (!Courier.done) {
    const h = Courier.hoops[Courier.next];
    const d = vsub(Ride.pos, h.pos);
    const side = d[0] * h.dir[0] + d[1] * h.dir[1] + d[2] * h.dir[2];
    let advanced = false;
    if (Courier.prevSide !== null && Courier.prevSide < 0 && side >= 0 && Courier.prevPos) {
      const t = Courier.prevSide / (Courier.prevSide - side);
      const cross = vlerp(Courier.prevPos, Ride.pos, t);
      const off = vsub(cross, h.pos);
      const along = off[0] * h.dir[0] + off[1] * h.dir[1] + off[2] * h.dir[2];
      const inPlane = vlen([off[0] - h.dir[0] * along, off[1] - h.dir[1] * along, off[2] - h.dir[2] * along]);
      if (inPlane < 26 * 0.9) {
        h.flash = 1;
        h.passed = true;
        Courier.next++;
        advanced = true;
        if (Courier.next >= Courier.hoops.length) completeCourier();
        else { showToast('Gate ' + Courier.next + '/' + Courier.hoops.length); updateCourierHud(); }
      }
    }
    Courier.prevSide = advanced ? null : side;
    Courier.prevPos = Ride.pos.slice();
  }
  for (let i = Courier.streamers.length - 1; i >= 0; i--) {
    const p = Courier.streamers[i];
    p.life -= dt * 0.45;
    if (p.life <= 0) { Courier.streamers.splice(i, 1); continue; }
    p.vy -= 9 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
  updateCourierHud();
}

// ---------------- atlas sky chart ----------------

function atlasDestinations() {
  const dests = World.landmarks.filter((l) => l.key !== '6' || World.discovery.triggered);
  dests.push({ key: 'citadel', name: 'Alpine Citadel', pos: [132, 118, 96], look: [54, 100, 30] });
  return dests;
}

function drawAtlasMap() {
  const cv = document.getElementById('atlas-map');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#16233c');
  bg.addColorStop(1, '#0e1728');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const discovered = World.discovery.triggered;
  const isles = World.islands.filter((isl) => discovered || (isl.name !== 'skyheart' && isl.name !== 'under2'));
  // compact bounds from the core islands (far islets and spires stay off the chart)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const isl of isles) {
    if (isl.name === 'islet' || isl.name === 'spire') continue;
    minX = Math.min(minX, isl.offset[0]); maxX = Math.max(maxX, isl.offset[0] + isl.grid.w);
    minZ = Math.min(minZ, isl.offset[2]); maxZ = Math.max(maxZ, isl.offset[2] + isl.grid.d);
  }
  const m = 70;
  minX -= m; maxX += m; minZ -= m; maxZ += m;
  const scale = Math.min((W - 30) / (maxX - minX), (H - 30) / (maxZ - minZ));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxZ - minZ) * scale) / 2;
  const px = (x) => ox + (x - minX) * scale;
  const py = (z) => oy + (z - minZ) * scale;

  const colors = {
    main: '#e8dcc0', alpine: '#b5543c', port: '#4a8f6a', viaduct: '#8a8f9c',
    ropebridge: '#8a8f9c', observatory: '#6a5a8a', orchard: '#7a9a5a', mill: '#7a9a5a',
    satellite: '#5a6a85', watchtower: '#5a6a85', kingdom: '#8a6a4a',
  };
  const labels = { main: 'Capital', port: 'Copper Port', alpine: 'Alpine', observatory: 'Observatory' };

  for (const isl of isles) {
    const x0 = px(isl.offset[0]), y0 = py(isl.offset[2]);
    const w = isl.grid.w * scale, d = isl.grid.d * scale;
    if (x0 + w < 0 || y0 + d < 0 || x0 > W || y0 > H) continue;
    ctx.fillStyle = colors[isl.name] || '#4a5a75';
    ctx.globalAlpha = (isl.name === 'islet' || isl.name === 'spire') ? 0.5 : 0.9;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x0, y0, w, d, 3); else ctx.rect(x0, y0, w, d);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (labels[isl.name]) {
      ctx.fillStyle = 'rgba(245,239,226,0.85)';
      ctx.font = '10px Georgia, serif';
      ctx.fillText(labels[isl.name], x0 + w / 2 - 14, y0 - 4);
    }
  }

  // destination dots
  ctx.fillStyle = '#ffd97a';
  for (const d of atlasDestinations()) {
    ctx.beginPath();
    ctx.arc(px(d.pos[0]), py(d.pos[2]), 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // player position + heading (north = -Z = up on the chart)
  const ppx = px(Cam.pos[0]), ppy = py(Cam.pos[2]);
  const hx = -Math.sin(Cam.yaw), hy = -Math.cos(Cam.yaw);
  ctx.strokeStyle = '#ffd97a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ppx, ppy);
  ctx.lineTo(ppx + hx * 12, ppy + hy * 12);
  ctx.stroke();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath();
  ctx.moveTo(ppx + hx * 17, ppy + hy * 17);
  ctx.lineTo(ppx + hx * 9 - hy * 4, ppy + hy * 9 + hx * 4);
  ctx.lineTo(ppx + hx * 9 + hy * 4, ppy + hy * 9 - hx * 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ppx, ppy, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // elegant compass rose
  const cx = W - 44, cy = 44, r = 24;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#f5efe2';
  ctx.font = '10px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - r + 12);
  ctx.fillText('S', cx, cy + r - 3);
  ctx.fillText('E', cx + r - 6, cy + 3);
  ctx.fillText('W', cx - r + 6, cy + 3);
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r + 8); ctx.lineTo(cx - 4, cy); ctx.lineTo(cx + 4, cy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8a94a8';
  ctx.beginPath();
  ctx.moveTo(cx, cy + r - 8); ctx.lineTo(cx - 4, cy); ctx.lineTo(cx + 4, cy);
  ctx.closePath(); ctx.fill();
  ctx.textAlign = 'left';
}

function buildAtlasDestinations() {
  const wrap = document.getElementById('atlas-dest');
  wrap.innerHTML = '';
  for (const d of atlasDestinations()) {
    const btn = document.createElement('button');
    btn.className = 'atlas-dest-btn';
    btn.textContent = d.name;
    btn.disabled = Courier.active;
    btn.addEventListener('click', () => { closeAtlas(); travelTo(d); });
    wrap.appendChild(btn);
  }
  document.getElementById('atlas-note').textContent = Courier.active
    ? 'Courier run active \u2014 press R to leave it before travelling.'
    : 'Select a named destination. M, Escape or CLOSE dismisses the chart.';
}

function openAtlas() {
  Atlas.open = true;
  document.getElementById('atlas').classList.add('show');
  drawAtlasMap();
  buildAtlasDestinations();
}

function closeAtlas() {
  Atlas.open = false;
  document.getElementById('atlas').classList.remove('show');
}

function toggleAtlas() { if (Atlas.open) closeAtlas(); else openAtlas(); }

function travelTo(d) {
  if (Courier.active) { showToast('Courier run active \u2014 press R to leave it first'); return; }
  startGlide(d);
  showToast(d.name);
}

// ---------------- dynamic objects ----------------

let routeCurves = [];
let airshipStates = [];
let cloudPuffs = [];
let mistPuffs = [];
let fireflies = [];
let flagsStatic = [];
let millsStatic = [];
let wakePuffs = [];
let bankPuffs = [];
let distantIslets = [];
let auroraCurtains = [];
let shootingStars = [];
let starTrails = [];
let starTimer = 4;
const DRAGON_SCALE = 1.0;

function dist2(a, b) { const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]; return dx * dx + dy * dy + dz * dz; }

function initDynamics() {
  // airship routes
  routeCurves = World.airshipRoutes.map((r) => {
    const pts = r.points, n = pts.length, samples = 256, curve = [];
    for (let i = 0; i < samples; i++) {
      const t = (i / samples) * n;
      const seg = Math.floor(t) % n;
      const u = t - Math.floor(t);
      curve.push(catmullRomVec(pts[(seg - 1 + n) % n], pts[seg], pts[(seg + 1) % n], pts[(seg + 2) % n], u));
    }
    return { curve, samples, count: r.count, speed: r.speed };
  });
  airshipStates = [];
  routeCurves.forEach((rc, ri) => {
    for (let j = 0; j < rc.count; j++) {
      airshipStates.push({ route: ri, offset: j / rc.count, variant: (ri + j) % 2, phase: j * 2.1 + ri });
    }
  });

  // cloud puffs (half in the general slab, half in the lower band below the islands)
  const rng = mulberry32(31337);
  cloudPuffs = [];
  for (let i = 0; i < 200; i++) {
    const lower = i % 2 === 0;
    cloudPuffs.push({
      x: -1900 + rng() * 3800,
      y: lower ? (-180 + rng() * 170) : (-160 + rng() * 480),
      z: -1900 + rng() * 3800,
      size: 25 + rng() * 75,
      alpha: 0.35 + rng() * 0.45,
      tr: 0.92 + rng() * 0.08, tg: 0.94 + rng() * 0.06, tb: 0.98,
    });
  }

  // fireflies drifting around the hanging gardens under the main island
  fireflies = [];
  for (let i = 0; i < 56; i++) {
    fireflies.push({
      bx: 24 + rng() * 42, by: 2 + rng() * 50, bz: 58 + rng() * 48,
      phase: rng() * Math.PI * 2,
      size: 1.5 + rng() * 2,
      warm: rng() < 0.6,
    });
  }

  // mist at waterfall bottoms and along the falls
  mistPuffs = [];
  for (const wf of World.waterfalls) {
    for (let i = 0; i < 10; i++) {
      mistPuffs.push({
        x: wf.x + (rng() - 0.5) * wf.width * 1.4,
        y: wf.y - wf.height + rng() * 40,
        z: wf.z + (rng() - 0.5) * 18,
        size: 30 + rng() * 36,
        alpha: 0.2 + rng() * 0.2,
      });
    }
    for (let i = 0; i < 6; i++) {
      mistPuffs.push({
        x: wf.x + (rng() - 0.5) * wf.width,
        y: wf.y - wf.height * (0.25 + rng() * 0.5),
        z: wf.z + (rng() - 0.5) * 8,
        size: 14 + rng() * 16,
        alpha: 0.08 + rng() * 0.1,
      });
    }
  }

  // flags (static transforms, per-flag mesh at real size)
  flagsStatic = World.flags.map((f, i) => {
    const fm = makeFlagMesh(f.len, f.h);
    const mesh = uploadRawMesh(R.gl, fm.positions, fm.indices, [{ data: fm.flags, size: 1 }]);
    let m = m4translate(f.pos[0], f.pos[1], f.pos[2]);
    m = m4mul(m, m4rotY(f.rotY));
    const c = PAL[f.color].c;
    return { model: m, phase: i * 1.7, color: [c[0] / 255, c[1] / 255, c[2] / 255], mesh };
  });

  // mills
  millsStatic = World.mills.map((m) => ({ pos: m.pos }));

  // sculpted drifting cloud banks at the cloud sea
  const brng = mulberry32(90210);
  bankPuffs = [];
  for (let i = 0; i < 36; i++) {
    bankPuffs.push({
      x: -1700 + brng() * 3400,
      y: World.cloudSeaY - 30 + brng() * 70,
      z: -1700 + brng() * 3400,
      size: 90 + brng() * 130,
      alpha: 0.6 + brng() * 0.3,
      drift: 2 + brng() * 3,
    });
  }

  // distant tiny craggy islets for vast skyline scale (small silhouettes near the cloud-sea horizon)
  distantIslets = [];
  const irng = mulberry32(555);
  for (let i = 0; i < 8; i++) {
    const a = irng() * Math.PI * 2;
    const r = 1400 + irng() * 1200;
    const band = i % 3;
    const pos = [Math.cos(a) * r, -250 + band * 45 + irng() * 20, Math.sin(a) * r];
    const s = 0.5 + irng() * 0.5;
    let m = m4translate(pos[0], pos[1], pos[2]);
    m = m4mul(m, m4rotY(irng() * Math.PI * 2));
    m = m4mul(m, m4scale(s, s, s));
    distantIslets.push({ model: m });
  }

  // aurora curtains far behind the silhouettes (blue hour)
  auroraCurtains = [];
  const arng = mulberry32(31415);
  for (let i = 0; i < 5; i++) {
    const a = arng() * Math.PI * 2;
    const r = 1800 + arng() * 800;
    auroraCurtains.push({
      center: [Math.cos(a) * r, 300 + arng() * 240, Math.sin(a) * r],
      size: [200 + arng() * 160, 180 + arng() * 160],
    });
  }

  // shooting star state
  starTimer = 4;
  shootingStars = [];
  starTrails = [];
}

function updateDynamics(dt) {
  // airships
  const airships = [];
  for (const a of airshipStates) {
    const rc = routeCurves[a.route];
    const t = ((time * rc.speed + a.offset) % 1 + 1) % 1;
    const idx = Math.floor(t * rc.samples) % rc.samples;
    const pos = rc.curve[idx];
    const nxt = rc.curve[(idx + 1) % rc.samples];
    const tx = nxt[0] - pos[0], tz = nxt[2] - pos[2];
    const yaw = Math.atan2(-tz, tx);
    const bob = Math.sin(time * 0.7 + a.phase) * 2.5;
    const pitch = Math.sin(time * 0.5 + a.phase) * 0.06;
    const scale = 0.55;
    let m = m4translate(pos[0], pos[1] + bob, pos[2]);
    m = m4mul(m, m4rotY(yaw));
    m = m4mul(m, m4rotZ(pitch));
    m = m4mul(m, m4scale(scale, scale, scale));
    m = m4mul(m, m4translate(-22, -14, -12));
    let pm = m4mul(m, m4translate(24, 0, 0));
    pm = m4mul(pm, m4rotX(time * 16 + a.phase * 3));
    pm = m4mul(pm, m4translate(-1, -5, -5));
    airships.push({ model: m, propModel: pm, variant: a.variant });
  }

  // docked airship at the copper port
  if (World.port) {
    const dp = World.port.docked;
    const bob = Math.sin(time * 0.6) * 1.5;
    let m = m4translate(dp[0], dp[1] + bob, dp[2]);
    m = m4mul(m, m4rotY(-Math.PI / 2));
    m = m4mul(m, m4scale(0.55, 0.55, 0.55));
    m = m4mul(m, m4translate(-22, -14, -12));
    let pm = m4mul(m, m4translate(24, 0, 0));
    pm = m4mul(pm, m4rotX(time * 3));
    pm = m4mul(pm, m4translate(-1, -5, -5));
    airships.push({ model: m, propModel: pm, variant: 1 });
  }

  // mills
  const mills = millsStatic.map((m, i) => {
    let mm = m4translate(m.pos[0], m.pos[1], m.pos[2]);
    mm = m4mul(mm, m4rotZ(time * 0.9 + i));
    mm = m4mul(mm, m4translate(-8, -8, -1));
    return { model: mm };
  });

  // birds
  let birdCount = 0;
  const birdData = R.birdBuf.data;
  for (const f of World.birdFlocks) {
    for (let i = 0; i < f.count && birdCount < R.birdBuf.max; i++) {
      const a = time * f.speed + (i / f.count) * Math.PI * 2;
      const r = f.radius * (0.8 + 0.4 * noise2(i * 3.7, time * 0.1, 5));
      const px = f.center[0] + Math.cos(a) * r;
      const py = f.center[1] + Math.sin(a * 2 + i) * 4;
      const pz = f.center[2] + Math.sin(a) * r;
      const o = birdCount * 6;
      birdData[o] = px; birdData[o + 1] = py; birdData[o + 2] = pz;
      birdData[o + 3] = -a;
      birdData[o + 4] = i * 1.3;
      birdData[o + 5] = 1.6 + (i % 3) * 0.4;
      birdCount++;
    }
  }

  // cloud puffs drift + wrap around camera + sort back-to-front
  const cam = Cam.pos;
  const R0 = 1900, wind = 5;
  for (const p of cloudPuffs) {
    p.x += wind * dt;
    if (p.x - cam[0] > R0) p.x -= 2 * R0;
    if (p.x - cam[0] < -R0) p.x += 2 * R0;
    if (p.z - cam[2] > R0) p.z -= 2 * R0;
    if (p.z - cam[2] < -R0) p.z += 2 * R0;
  }
  cloudPuffs.sort((a, b) => dist2([b.x, b.y, b.z], cam) - dist2([a.x, a.y, a.z], cam));
  const cloudData = R.cloudBuf.data;
  const night = sampleDaylight(0).night;
  const tintK = 1 - night * 0.55;
  let cloudCount = 0;
  for (const p of cloudPuffs) {
    const o = cloudCount * 8;
    cloudData[o] = p.x; cloudData[o + 1] = p.y; cloudData[o + 2] = p.z;
    cloudData[o + 3] = p.size; cloudData[o + 4] = p.alpha;
    cloudData[o + 5] = p.tr * tintK; cloudData[o + 6] = p.tg * tintK; cloudData[o + 7] = p.tb * tintK;
    cloudCount++;
  }

  // mist (static positions, slight pulse)
  const mistData = R.mistBuf.data;
  let mistCount = 0;
  for (const p of mistPuffs) {
    const o = mistCount * 8;
    mistData[o] = p.x; mistData[o + 1] = p.y + Math.sin(time * 0.6 + p.x) * 2; mistData[o + 2] = p.z;
    mistData[o + 3] = p.size; mistData[o + 4] = p.alpha * (0.8 + 0.2 * Math.sin(time + p.z));
    mistData[o + 5] = 1; mistData[o + 6] = 1; mistData[o + 7] = 1;
    mistCount++;
  }

  // sculpted cloud banks drift and wrap around the camera
  const bankData = R.bankBuf.data;
  let bankCount = 0;
  for (const p of bankPuffs) {
    p.x += p.drift * dt;
    if (p.x - cam[0] > 1900) p.x -= 3800;
    if (p.x - cam[0] < -1900) p.x += 3800;
    if (p.z - cam[2] > 1900) p.z -= 3800;
    if (p.z - cam[2] < -1900) p.z += 3800;
    const o = bankCount * 8;
    bankData[o] = p.x; bankData[o + 1] = p.y; bankData[o + 2] = p.z;
    bankData[o + 3] = p.size; bankData[o + 4] = p.alpha;
    bankData[o + 5] = 1.0 * tintK; bankData[o + 6] = 0.93 * tintK; bankData[o + 7] = 0.8 * tintK;
    bankCount++;
  }

  // shooting stars at night, far behind the silhouettes
  let starCount = 0;
  const starData = R.starBuf.data;
  if (night > 0.45) {
    starTimer -= dt;
    if (starTimer <= 0 && shootingStars.length === 0) {
      starTimer = 6 + Math.random() * 8;
      const a = Math.random() * Math.PI * 2;
      const el = 0.25 + Math.random() * 0.4;
      const dir = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
      const sp = 700 + Math.random() * 400;
      const side = [dir[2], 0, -dir[0]];
      shootingStars.push({
        x: cam[0] + dir[0] * 2600, y: cam[1] + dir[1] * 2600, z: cam[2] + dir[2] * 2600,
        vx: side[0] * sp, vy: -sp * 0.25, vz: side[2] * sp, life: 1,
      });
    }
    for (let i = shootingStars.length - 1; i >= 0; i--) {
      const s = shootingStars[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.life -= dt * 0.8;
      if (s.life <= 0) { shootingStars.splice(i, 1); continue; }
      starTrails.push({ x: s.x, y: s.y, z: s.z, life: 1 });
    }
  }
  for (let i = starTrails.length - 1; i >= 0; i--) {
    starTrails[i].life -= dt * 1.6;
    if (starTrails[i].life <= 0) starTrails.splice(i, 1);
  }
  for (const t of starTrails) {
    if (starCount >= 24) break;
    const o = starCount * 8;
    starData[o] = t.x; starData[o + 1] = t.y; starData[o + 2] = t.z;
    starData[o + 3] = 2.5; starData[o + 4] = t.life * 0.8;
    starData[o + 5] = 0.9; starData[o + 6] = 0.95; starData[o + 7] = 1.0;
    starCount++;
  }

  // fireflies drift and pulse around the hanging gardens
  const ffData = R.fireflyBuf.data;
  let fireflyCount = 0;
  for (const f of fireflies) {
    const o = fireflyCount * 8;
    ffData[o] = f.bx + Math.sin(time * 0.5 + f.phase) * 4;
    ffData[o + 1] = f.by + Math.sin(time * 0.8 + f.phase * 1.3) * 3;
    ffData[o + 2] = f.bz + Math.cos(time * 0.4 + f.phase) * 4;
    ffData[o + 3] = f.size;
    ffData[o + 4] = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(time * 2 + f.phase), 2);
    if (f.warm) { ffData[o + 5] = 1.0; ffData[o + 6] = 0.9; ffData[o + 7] = 0.55; }
    else { ffData[o + 5] = 0.55; ffData[o + 6] = 1.0; ffData[o + 7] = 0.8; }
    fireflyCount++;
  }

  // discovery light shafts
  const shaftData = R.shaftBuf.data;
  let shaftCount = 0;
  if (World.discovery.active) {
    const pulse = 0.5 + 0.5 * Math.sin(World.discovery.t * 2.2);
    const dp = World.discovery.pos;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + time * 0.2;
      const o = shaftCount * 8;
      shaftData[o] = dp[0] + Math.cos(a) * 26;
      shaftData[o + 1] = dp[1] + 6 + Math.sin(time * 1.3 + i) * 8;
      shaftData[o + 2] = dp[2] + Math.sin(a) * 26;
      shaftData[o + 3] = 46 + pulse * 26;
      shaftData[o + 4] = 0.16 + pulse * 0.22;
      shaftData[o + 5] = 0.45; shaftData[o + 6] = 0.85; shaftData[o + 7] = 1.0;
      shaftCount++;
    }
  }

  // ---- sky dragon (ride mode): body, articulated tail chain, jointed wings ----
  let dragon = null;
  if (Ride.active && R.dragonMeshes) {
    let bodyM = m4translate(Ride.pos[0], Ride.pos[1], Ride.pos[2]);
    bodyM = m4mul(bodyM, m4rotY(Ride.yaw));
    bodyM = m4mul(bodyM, m4rotX(Ride.pitch));
    bodyM = m4mul(bodyM, m4rotZ(Ride.roll));
    bodyM = m4mul(bodyM, m4scale(DRAGON_SCALE, DRAGON_SCALE, DRAGON_SCALE));
    bodyM = m4mul(bodyM, m4translate(-12, -11, -16));
    const parts = [{ model: bodyM, mesh: 'body' }];
    // tail: chained segments centered on the chain axis, with swish and upward curve
    let tm = m4mul(bodyM, m4translate(0, -1, 10));
    for (let i = 0; i < 5; i++) {
      tm = m4mul(tm, m4rotX(-0.09 + Math.sin(time * 2.5 - i * 0.6) * 0.05));
      tm = m4mul(tm, m4rotY(Math.sin(time * 1.7 - i * 0.5) * 0.08));
      tm = m4mul(tm, m4translate(0, 0, 5));
      parts.push({ model: m4mul(tm, m4translate(-4, -4, 0)), mesh: 'tail' });
    }
    // spade tail fin at the tip of the last segment
    parts.push({ model: m4mul(tm, m4translate(0, -6, 8)), mesh: 'tailFin' });
    // wings: continuous scalloped membrane, shoulder beat + wrist fold, mirrored left
    const flapAmp = 0.55 * (1 - Ride.fold * 0.7);
    const flap = Math.sin(Ride.flapPhase) * flapAmp;
    const foldA = Ride.fold * 1.1;
    for (const side of [1, -1]) {
      let wm = m4mul(bodyM, m4translate(12 + side * 3, 12, 12));
      wm = m4mul(wm, m4rotZ(flap * side));
      if (side < 0) wm = m4mul(wm, m4scale(-1, 1, 1));
      parts.push({ model: wm, mesh: 'wingIn' });
      let om = m4mul(wm, m4translate(13, 0, 0));
      om = m4mul(om, m4rotY(-foldA));
      om = m4mul(om, m4translate(-3, 0, 0));
      parts.push({ model: om, mesh: 'wingOut' });
    }
    dragon = { parts };
    // boost wake: spawn warm puffs behind the tail
    if (Ride.boosting && wakePuffs.length < 36) {
      const f = rideForward();
      wakePuffs.push({
        x: Ride.pos[0] - f[0] * 20 + (Math.random() - 0.5) * 6,
        y: Ride.pos[1] - f[1] * 20 - 2 + (Math.random() - 0.5) * 6,
        z: Ride.pos[2] - f[2] * 20 + (Math.random() - 0.5) * 6,
        vx: -f[0] * 6, vy: 1.5, vz: -f[2] * 6,
        life: 1, size: 1.2 + Math.random() * 1.2,
      });
    }
  }

  // wake particles drift, grow and fade
  let wakeCount = 0;
  const wakeData = R.wakeBuf.data;
  for (let i = wakePuffs.length - 1; i >= 0; i--) {
    const p = wakePuffs[i];
    p.life -= dt * 0.9;
    if (p.life <= 0) { wakePuffs.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.size = Math.min(7, p.size + dt * 3);
  }
  for (const p of wakePuffs) {
    if (wakeCount >= 48) break;
    const o = wakeCount * 8;
    wakeData[o] = p.x; wakeData[o + 1] = p.y; wakeData[o + 2] = p.z;
    wakeData[o + 3] = p.size; wakeData[o + 4] = p.life * 0.28;
    wakeData[o + 5] = 1.0; wakeData[o + 6] = 0.9; wakeData[o + 7] = 0.7;
    wakeCount++;
  }

  // ---- courier run visuals: hoops, glow cues, streamers ----
  let courier = null;
  if (Courier.active) {
    const hoops = [];
    const cueData = R.cueBuf.data;
    let cueCount = 0;
    for (let i = 0; i < Courier.hoops.length; i++) {
      const h = Courier.hoops[i];
      if (h.passed && h.flash <= 0) continue;
      const yaw = Math.atan2(h.dir[0], h.dir[2]);
      const pitch = -Math.asin(clamp(h.dir[1], -1, 1));
      let m = m4translate(h.pos[0], h.pos[1], h.pos[2]);
      m = m4mul(m, m4rotY(yaw));
      m = m4mul(m, m4rotX(pitch));
      const s = 1 + 0.18 * h.flash + 0.02 * Math.sin(time * 3 + i);
      m = m4mul(m, m4scale(s, s, s));
      hoops.push({ model: m });
      const isNext = i === Courier.next && !Courier.done;
      const pulse = 0.5 + 0.5 * Math.sin(time * 4);
      const o = cueCount * 8;
      cueData[o] = h.pos[0]; cueData[o + 1] = h.pos[1]; cueData[o + 2] = h.pos[2];
      cueData[o + 3] = 30 + (isNext ? 8 * pulse : 0);
      cueData[o + 4] = (isNext ? 0.3 + 0.25 * pulse : 0.12) + h.flash * 0.5;
      cueData[o + 5] = 1.0; cueData[o + 6] = 0.85; cueData[o + 7] = 0.4;
      cueCount++;
    }
    // subtle directional cue dots from the dragon toward the next gate
    if (!Courier.done && Courier.next < Courier.hoops.length) {
      const h = Courier.hoops[Courier.next];
      for (let k = 1; k <= 5; k++) {
        const t = k / 6;
        const o = cueCount * 8;
        cueData[o] = lerp(Ride.pos[0], h.pos[0], t);
        cueData[o + 1] = lerp(Ride.pos[1], h.pos[1], t);
        cueData[o + 2] = lerp(Ride.pos[2], h.pos[2], t);
        cueData[o + 3] = 2.2;
        cueData[o + 4] = 0.55 * (1 - t);
        cueData[o + 5] = 1.0; cueData[o + 6] = 0.9; cueData[o + 7] = 0.5;
        cueCount++;
      }
    }
    const streamData = R.streamerBuf.data;
    let streamerCount = 0;
    for (const p of Courier.streamers) {
      if (streamerCount >= 64) break;
      const o = streamerCount * 8;
      streamData[o] = p.x; streamData[o + 1] = p.y; streamData[o + 2] = p.z;
      streamData[o + 3] = p.size; streamData[o + 4] = Math.min(1, p.life * 1.5);
      streamData[o + 5] = p.r; streamData[o + 6] = p.g; streamData[o + 7] = p.b;
      streamerCount++;
    }
    courier = { hoops, cueCount, streamerCount };
  }

  return { airships, mills, birdCount, cloudCount, mistCount, shaftCount, fireflyCount, dragon, wakeCount, courier, bankCount, starCount };
}

// ---------------- discovery ----------------

function updateDiscovery(dt) {
  const d = World.discovery;
  if (!d.triggered) {
    if (vlen(vsub(Cam.pos, d.pos)) < d.radius) {
      d.triggered = true;
      d.active = true;
      d.t = 0;
      showToast('The Skyheart awakens - a hidden kingdom stirs below', 5200);
    }
  } else if (d.active) {
    d.t += dt;
  }
}

// ---------------- scene state ----------------

function buildSceneState(dyn, day) {
  const fwd = camForward();
  const right0 = camRight();
  const up0 = vnorm(vadd(vscale([0, 1, 0], Math.cos(Cam.roll)), vscale(right0, Math.sin(Cam.roll))));
  const right = vnorm(vcross(fwd, up0));
  const up = vnorm(vcross(right, fwd));
  const view = m4lookAt(Cam.pos, vadd(Cam.pos, fwd), up);
  const aspect = R.canvas.width / Math.max(1, R.canvas.height);
  const proj = m4perspective(Cam.fov, aspect, 0.5, 9000);
  const vp = m4mul(proj, view);
  const dayOut = Object.assign({}, day);
  if (World.discovery.active) {
    const pulse = 0.5 + 0.5 * Math.sin(World.discovery.t * 2.2);
    dayOut.emissive += pulse * 0.5;
  }
  // layered cloud sea: golden sunlit tops, cool shadow pockets, parallax by height
  const night = day.night;
  const lit = vlerp([0.45, 0.5, 0.68], [1.0, 0.92, 0.75], 1 - night);
  const shadow = vlerp([0.18, 0.22, 0.34], [0.55, 0.62, 0.76], 1 - night);
  const cloudLayers = [
    { y: World.cloudSeaY, scale: 0.0005, scroll: [0.003, 0.001], opacity: 0.95, lit, shadow },
    { y: World.cloudSeaY - 65, scale: 0.0008, scroll: [0.004, -0.0015], opacity: 0.8, lit, shadow },
    { y: World.cloudSeaY - 135, scale: 0.0012, scroll: [0.005, 0.002], opacity: 0.65, lit, shadow },
  ];
  return {
    camPos: Cam.pos.slice(),
    camFwd: fwd, camRight: right, camUp: up,
    tanHalf: Math.tan(Cam.fov / 2),
    aspect,
    view, proj, vp,
    day: dayOut,
    fogNear: 420, fogFar: 5200,
    time,
    cloudSeaY: World.cloudSeaY,
    cloudLayers,
    airships: dyn.airships,
    mills: dyn.mills,
    flags: flagsStatic,
    birdCount: dyn.birdCount,
    cloudCount: dyn.cloudCount,
    mistCount: dyn.mistCount,
    shaftCount: dyn.shaftCount,
    fireflyCount: dyn.fireflyCount,
    dragon: dyn.dragon,
    wakeCount: dyn.wakeCount,
    courier: dyn.courier,
    bankCount: dyn.bankCount,
    starCount: dyn.starCount,
    distantIslets: distantIslets,
    aurora: auroraCurtains,
  };
}

// ---------------- adaptive quality ----------------

function resizeCanvas() {
  const c = R.canvas;
  const w = Math.max(1, Math.round(c.clientWidth * qualityScale));
  const h = Math.max(1, Math.round(c.clientHeight * qualityScale));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
}

function updateAdaptive(dt) {
  frameAcc += dt; frameCount++;
  if (frameCount >= 40) {
    const avg = frameAcc / frameCount;
    if (avg > 0.026 && qualityScale > 0.55) qualityScale = Math.max(0.55, qualityScale - 0.1);
    else if (avg < 0.017 && qualityScale < maxScale) qualityScale = Math.min(maxScale, qualityScale + 0.05);
    frameAcc = 0; frameCount = 0;
    resizeCanvas();
  }
}

// ---------------- main loop ----------------

function frame(now) {
  const dt = Math.min(0.1, lastTime ? (now - lastTime) / 1000 : 0.016);
  lastTime = now;
  time += dt;
  lastFps = dt > 0 ? 1 / dt : 0;

  updateCamera(dt);
  updateCourier(dt);
  const dyn = updateDynamics(dt);
  const day = sampleDaylight(dt);
  updateDiscovery(dt);
  updateAdaptive(dt);

  renderFrame(buildSceneState(dyn, day));
  requestAnimationFrame(frame);
}

function boot() {
  const canvas = document.getElementById('gl');
  gl = initGL(canvas);
  uploadWorldMeshes(gl, World);
  initTour();
  initDynamics();
  initCourier();
  initInput(canvas);
  initUI();
  updateHint();
  maxScale = Math.min(window.devicePixelRatio || 1, 1.5);
  qualityScale = Math.min(maxScale, 1);
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  // debug / test API
  window.__skyward = {
    ready: true,
    world: World,
    setShot(i) { Cam.mode = 'tour'; Tour.time = Tour.starts[i] + 0.001; applyTourCamera(); },
    setTime(t) { Cam.mode = 'tour'; Tour.time = t; applyTourCamera(); },
    setCamera(pos, look) { Cam.mode = 'free'; setCameraLook(pos, look); },
    setFree(pos, yaw, pitch) { Cam.mode = 'free'; Cam.pos = pos.slice(); Cam.yaw = yaw; Cam.pitch = pitch; Cam.vel = [0, 0, 0]; },
    state() { return { mode: Cam.mode, pos: Cam.pos.slice(), fps: lastFps, tris: R.stats.triangles, calls: R.stats.drawCalls, quality: qualityScale, islands: R.islands.length }; },
    hideUI(v) { document.body.classList.toggle('ui-hidden', !!v); },
    triggerDiscovery() { World.discovery.triggered = true; World.discovery.active = true; World.discovery.t = 0; },
    day(i) { dayState.from = i; dayState.to = i; dayState.t = 1; },
    ride() { Actions.ride(); },
    rideState() { return { active: Ride.active, pos: Ride.pos.slice(), yaw: Ride.yaw, pitch: Ride.pitch, roll: Ride.roll, camRoll: Cam.roll, speed: Ride.speed, fold: Ride.fold, boosting: Ride.boosting, camMode: Cam.mode }; },
    courier() { Actions.courier(); },
    atlasState() { return { open: Atlas.open, mode: Cam.mode, pos: Cam.pos.slice(), cloud: Cam.glideCloud }; },
    atlasOpen() { openAtlas(); },
    atlasClose() { closeAtlas(); },
    courierState() { return { active: Courier.active, done: Courier.done, next: Courier.next, total: Courier.hoops.length, elapsed: Courier.done ? Courier.elapsed : (Courier.active ? time - Courier.startTime : 0), streamers: Courier.streamers.length, ride: Ride.active, hud: (document.getElementById('courier-hud') || {}).textContent || '' }; },
    aimAtHoop(i) {
      const h = Courier.hoops[i];
      if (!h) return;
      Ride.pos = [h.pos[0] - h.dir[0] * 30, h.pos[1] - h.dir[1] * 30, h.pos[2] - h.dir[2] * 30];
      Ride.yaw = Math.atan2(-h.dir[0], -h.dir[2]);
      Ride.pitch = Math.asin(clamp(h.dir[1], -1, 1));
      Ride.speed = 55; Ride.roll = 0;
      Courier.prevSide = null;
    },
  };

  const loading = document.getElementById('loading');
  if (loading) loading.remove();
  requestAnimationFrame(frame);
}

boot();
