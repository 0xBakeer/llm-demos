// Main application controller: UI wiring, smooth damped orbit camera, raycasting tools & render loop

import {
  buildPickRay,
  clamp,
  damp,
  pointToSegmentDist2D,
  projectToScreen,
  rayToSegmentDist,
  segmentsIntersect2D,
} from './math.js';
import { PhysicsWorld } from './physics.js';
import { StrataRenderer } from './renderer.js';
import { createStructureById } from './structures.js';
import { RIVER_Y, sampleHeightWithPlates } from './terrain.js';

const TOOL_HINTS = {
  orbit: 'Drag to orbit · Scroll to zoom',
  laser: 'Drag or click across any cable, beam, or arch to slice it · Right-drag to orbit',
  pendulum: 'Click anywhere on the structure to swing the wrecking sphere · Right-drag to orbit',
  meteor: 'Click anywhere on the monument or canyon to call a meteor strike · Right-drag to orbit',
};

class StrataApp {
  constructor() {
    this.canvas = document.getElementById('gl-canvas');
    this.renderer = new StrataRenderer(this.canvas);
    this.world = new PhysicsWorld();

    this.currentPreset = 'suspension';
    this.activeTool = 'orbit';
    this.bulletTime = false;
    this.xray = false;
    this.uiHidden = false;

    // Smooth damped spherical orbit camera
    this.cam = {
      theta: 0.44, phi: 0.25, radius: 82,
      tTheta: 0.44, tPhi: 0.25, tRadius: 82,
      target: [0, 19.5, 0],
      tTarget: [0, 19.5, 0],
      eye: [0, 32, 76],
    };

    // Pointer interaction state
    this.dragging = false;
    this.dragMode = 'orbit'; // 'orbit' | 'laser'
    this.lastX = 0;
    this.lastY = 0;
    this.laserStart = { x: 0, y: 0 };
    this.laserCur = { x: 0, y: 0 };
    this.laserOverlay = this._createLaserOverlay();

    // Load default sunlit Canyon Suspension Bridge immediately
    this.loadPreset('suspension', false);
    this.bindUI();
    this.bindPointer();
    this.bindKeys();

    window.addEventListener('resize', () => this.renderer.resize());

    this.lastFrame = performance.now();
    this.realTime = 0;
    this.tick = this.tick.bind(this);
    requestAnimationFrame(this.tick);
  }

  _createLaserOverlay() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('style', 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:15;display:none;');
    const glow = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    glow.setAttribute('stroke', 'rgba(255,80,52,0.55)');
    glow.setAttribute('stroke-width', '8');
    glow.setAttribute('stroke-linecap', 'round');
    const core = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    core.setAttribute('stroke', '#FFF1E5');
    core.setAttribute('stroke-width', '2.2');
    core.setAttribute('stroke-linecap', 'round');
    svg.appendChild(glow);
    svg.appendChild(core);
    document.body.appendChild(svg);
    return { svg, glow, core };
  }

  _updateLaserSVG(show) {
    if (!show) {
      this.laserOverlay.svg.style.display = 'none';
      return;
    }
    this.laserOverlay.svg.style.display = 'block';
    const x1 = this.laserStart.x, y1 = this.laserStart.y;
    const x2 = this.laserCur.x, y2 = this.laserCur.y;
    for (const el of [this.laserOverlay.glow, this.laserOverlay.core]) {
      el.setAttribute('x1', x1);
      el.setAttribute('y1', y1);
      el.setAttribute('x2', x2);
      el.setAttribute('y2', y2);
    }
  }

  loadPreset(id, animateBuild = false) {
    this.currentPreset = id;
    const s = createStructureById(id);
    this.world.loadStructure(s, animateBuild);

    // Sync camera smoothly to architectural showcase angle
    const cp = s.cameraPreset;
    this.cam.tTheta = cp.theta;
    this.cam.tPhi = cp.phi;
    this.cam.tRadius = cp.radius;
    this.cam.tTarget = [...cp.target];
    if (!animateBuild) {
      this.cam.theta = cp.theta;
      this.cam.phi = cp.phi;
      this.cam.radius = cp.radius;
      this.cam.target = [...cp.target];
    }

    const subtitleEl = document.getElementById('structure-subtitle');
    if (subtitleEl) subtitleEl.textContent = s.subtitle;

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.structure === id);
    });
  }

  setTool(tool) {
    this.activeTool = tool;
    this.canvas.className = `tool-${tool}`;
    document.querySelectorAll('.tool-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
    const hint = document.getElementById('tool-hint');
    if (hint) hint.textContent = TOOL_HINTS[tool] || TOOL_HINTS.orbit;
  }

  setXray(on) {
    this.xray = on;
    document.body.classList.toggle('xray-active', on);
    const btn = document.getElementById('btn-xray');
    if (btn) {
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  setBulletTime(on) {
    this.bulletTime = on;
    const btn = document.getElementById('btn-bullet');
    if (btn) {
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  setWind(on) {
    this.world.setWind(on);
    const btn = document.getElementById('btn-wind');
    if (btn) {
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  setUiHidden(hidden) {
    this.uiHidden = hidden;
    document.body.classList.toggle('ui-hidden', hidden);
    const restore = document.getElementById('restore-ui-btn');
    if (restore) restore.classList.toggle('hidden', !hidden);
  }

  bindUI() {
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.structure;
        if (id) this.loadPreset(id, true);
      });
    });

    document.querySelectorAll('.tool-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.tool) this.setTool(btn.dataset.tool);
      });
    });

    document.getElementById('btn-quake')?.addEventListener('click', () => {
      this.world.triggerQuake();
    });

    document.getElementById('btn-wind')?.addEventListener('click', () => {
      this.setWind(!this.world.windActive);
    });

    document.getElementById('btn-bullet')?.addEventListener('click', () => {
      this.setBulletTime(!this.bulletTime);
    });

    document.getElementById('btn-xray')?.addEventListener('click', () => {
      this.setXray(!this.xray);
    });

    document.getElementById('btn-rebuild')?.addEventListener('click', () => {
      this.loadPreset(this.currentPreset, true);
    });

    const dock = document.getElementById('control-dock');
    const collapseBtn = document.getElementById('collapse-dock-btn');
    collapseBtn?.addEventListener('click', () => {
      const collapsed = dock.classList.toggle('collapsed');
      collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    });

    document.getElementById('hide-ui-btn')?.addEventListener('click', () => this.setUiHidden(true));
    document.getElementById('restore-ui-btn')?.addEventListener('click', () => this.setUiHidden(false));

    // Parameter sliders with qualitative labels (no raw simulation telemetry!)
    const qSlider = document.getElementById('slider-quake');
    const qVal = document.getElementById('val-quake');
    const updateQLabel = (v) => {
      this.world.quakeIntensity = v;
      if (qVal) qVal.textContent = v < 0.7 ? 'Mild' : v < 1.1 ? 'Moderate' : v < 1.55 ? 'High' : 'Extreme';
    };
    qSlider?.addEventListener('input', (e) => updateQLabel(parseFloat(e.target.value)));
    if (qSlider) updateQLabel(parseFloat(qSlider.value));

    const sSlider = document.getElementById('slider-strength');
    const sVal = document.getElementById('val-strength');
    const updateSLabel = (v) => {
      this.world.materialStrength = v;
      if (sVal) sVal.textContent = v < 0.65 ? 'Fragile' : v < 0.9 ? 'Light' : v < 1.3 ? 'Standard' : v < 1.75 ? 'Reinforced' : 'Titanium';
    };
    sSlider?.addEventListener('input', (e) => updateSLabel(parseFloat(e.target.value)));
    if (sSlider) updateSLabel(parseFloat(sSlider.value));

    this.setTool('orbit');
  }

  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === '1') this.setTool('orbit');
      else if (k === '2') this.setTool('laser');
      else if (k === '3') this.setTool('pendulum');
      else if (k === '4') this.setTool('meteor');
      else if (k === 'e') this.world.triggerQuake();
      else if (k === 'w') this.setWind(!this.world.windActive);
      else if (k === 'b') this.setBulletTime(!this.bulletTime);
      else if (k === 'x') this.setXray(!this.xray);
      else if (k === 'r') this.loadPreset(this.currentPreset, true);
      else if (k === 'h') this.setUiHidden(!this.uiHidden);
    });
  }

  // Pick a 3D world point on either a structural member or terrain surface
  pickWorldPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const ro = new Float32Array(3);
    const rd = new Float32Array(3);
    buildPickRay(this.renderer.invVPMat, ndcX, ndcY, ro, rd);

    // 1) Check closest structural member along ray
    const s = this.world.structure;
    let bestT = Infinity;
    let hitPos = null;
    if (s) {
      for (let i = 0; i < s.members.length; i++) {
        const m = s.members[i];
        if (m.broken || m.invisible) continue;
        const na = s.nodes[m.a], nb = s.nodes[m.b];
        const res = rayToSegmentDist(ro, rd, na.x, na.y, na.z, nb.x, nb.y, nb.z);
        const tol = Math.max(1.3, m.width * 1.15);
        if (res.dist < tol && res.t < bestT) {
          bestT = res.t;
          hitPos = [
            na.x + (nb.x - na.x) * res.s,
            na.y + (nb.y - na.y) * res.s,
            na.z + (nb.z - na.z) * res.s,
          ];
        }
      }
    }
    if (hitPos) return hitPos;

    // 2) Ray-march terrain / river intersection fallback
    for (let t = 4; t < 200; t += 2.0) {
      const px = ro[0] + rd[0] * t;
      const py = ro[1] + rd[1] * t;
      const pz = ro[2] + rd[2] * t;
      const gy = Math.max(RIVER_Y, sampleHeightWithPlates(px, pz, this.world.plateL, this.world.plateR));
      if (py <= gy) {
        return [px, gy + 0.5, pz];
      }
    }
    return [this.cam.target[0], this.cam.target[1], this.cam.target[2]];
  }

  // Surgical laser cutter slice across screen-space segment (x0,y0)-(x1,y1)
  performLaserSlice(x0, y0, x1, y1) {
    const s = this.world.structure;
    if (!s) return;
    const rect = this.canvas.getBoundingClientRect();
    const u0 = (x0 - rect.left) / rect.width;
    const v0 = (y0 - rect.top) / rect.height;
    const u1 = (x1 - rect.left) / rect.width;
    const v1 = (y1 - rect.top) / rect.height;
    const isClick = Math.hypot(x1 - x0, y1 - y0) < 6;

    const pa = new Float32Array(4);
    const pb = new Float32Array(4);
    const vp = this.renderer.vpMat;

    let hitCount = 0;
    let firstHit = null;
    for (let i = 0; i < s.members.length; i++) {
      const m = s.members[i];
      if (m.broken || m.invisible) continue;
      const na = s.nodes[m.a], nb = s.nodes[m.b];
      if (!projectToScreen(vp, na.x, na.y, na.z, pa)) continue;
      if (!projectToScreen(vp, nb.x, nb.y, nb.z, pb)) continue;

      let hit = false;
      if (isClick) {
        const d = pointToSegmentDist2D(u0, v0, pa[0], pa[1], pb[0], pb[1]);
        hit = d < 0.022;
      } else {
        hit = segmentsIntersect2D(u0, v0, u1, v1, pa[0], pa[1], pb[0], pb[1]);
      }

      if (hit) {
        const mx = (na.x + nb.x) * 0.5;
        const my = (na.y + nb.y) * 0.5;
        const mz = (na.z + nb.z) * 0.5;
        if (!firstHit) firstHit = [mx, my, mz];
        m.absStress = Math.max(m.absStress, 1.5);
        this.world.breakMember(i, { laserCut: true });
        hitCount++;
        if (isClick && hitCount >= 2) break;
      }
    }

    // Visual plasma beam flare from near camera edge to cut point
    const target = firstHit || this.pickWorldPoint((x0 + x1) * 0.5, (y0 + y1) * 0.5);
    const lb = this.world.laserBeam;
    lb.active = true;
    lb.timer = 0.26;
    lb.x0 = this.cam.eye[0] + this.renderer.camUp[0] * -3.5 + this.renderer.camRight[0] * 3.5;
    lb.y0 = this.cam.eye[1] + this.renderer.camUp[1] * -3.5 + this.renderer.camRight[1] * 3.5;
    lb.z0 = this.cam.eye[2] + this.renderer.camUp[2] * -3.5 + this.renderer.camRight[2] * 3.5;
    lb.x1 = target[0]; lb.y1 = target[1]; lb.z1 = target[2];
    lb.hitX = target[0]; lb.hitY = target[1]; lb.hitZ = target[2];
    lb.hasHit = hitCount > 0;
  }

  bindPointer() {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      // Right-drag or middle-drag always orbits cleanly regardless of selected tool
      if (e.button === 2 || e.button === 1 || this.activeTool === 'orbit') {
        this.dragMode = 'orbit';
        return;
      }

      if (this.activeTool === 'laser') {
        this.dragMode = 'laser';
        this.laserStart.x = e.clientX;
        this.laserStart.y = e.clientY;
        this.laserCur.x = e.clientX;
        this.laserCur.y = e.clientY;
        this._updateLaserSVG(true);
      } else if (this.activeTool === 'pendulum') {
        this.dragMode = 'none';
        const pt = this.pickWorldPoint(e.clientX, e.clientY);
        this.world.launchPendulum(pt);
      } else if (this.activeTool === 'meteor') {
        this.dragMode = 'none';
        const pt = this.pickWorldPoint(e.clientX, e.clientY);
        this.world.spawnMeteor(pt);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      if (this.dragMode === 'orbit') {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.cam.tTheta -= dx * 0.0068;
        this.cam.tPhi = clamp(this.cam.tPhi + dy * 0.0056, -0.05, 1.32);
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      } else if (this.dragMode === 'laser') {
        this.laserCur.x = e.clientX;
        this.laserCur.y = e.clientY;
        this._updateLaserSVG(true);
      }
    });

    const endDrag = () => {
      if (!this.dragging) return;
      if (this.dragMode === 'laser') {
        this.performLaserSlice(this.laserStart.x, this.laserStart.y, this.laserCur.x, this.laserCur.y);
        this._updateLaserSVG(false);
      }
      this.dragging = false;
      this.dragMode = 'orbit';
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.cam.tRadius = clamp(this.cam.tRadius * (1 + e.deltaY * 0.00095), 24, 155);
    }, { passive: false });
  }

  updateCamera(realDt) {
    // Camera ALWAYS stays silky 60fps responsive even during Bullet-Time!
    this.cam.theta = damp(this.cam.theta, this.cam.tTheta, 9.5, realDt);
    this.cam.phi = damp(this.cam.phi, this.cam.tPhi, 9.5, realDt);
    this.cam.radius = damp(this.cam.radius, this.cam.tRadius, 9.5, realDt);
    for (let i = 0; i < 3; i++) {
      this.cam.target[i] = damp(this.cam.target[i], this.cam.tTarget[i], 7.5, realDt);
    }
    const r = this.cam.radius;
    const cp = Math.cos(this.cam.phi);
    this.cam.eye[0] = this.cam.target[0] + Math.sin(this.cam.theta) * cp * r;
    this.cam.eye[1] = this.cam.target[1] + Math.sin(this.cam.phi) * r;
    this.cam.eye[2] = this.cam.target[2] + Math.cos(this.cam.theta) * cp * r;
  }

  tick(now) {
    const rawDt = clamp((now - this.lastFrame) / 1000, 0.001, 0.05);
    this.lastFrame = now;
    this.realTime += rawDt;

    this.renderer.resize();
    this.updateCamera(rawDt);
    this.world.step(rawDt, this.bulletTime);
    this.renderer.render(this.world, this.cam, this.xray, this.realTime);

    requestAnimationFrame(this.tick);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    window.__strataApp = new StrataApp();
  } catch (err) {
    console.error(err);
    const hint = document.getElementById('tool-hint');
    if (hint) hint.textContent = `WebGL2 initialization failed: ${err.message}`;
  }
});
