// input.js — pointer tools: orbit (drag / click-to-nudge), draw path (drag on
// the floor), launch sphere (click to fire), wheel zoom, pinch zoom.

export class InputController {
  constructor(canvas, camera, world, app) {
    this.canvas = canvas;
    this.camera = camera;
    this.world = world;
    this.app = app;
    this.pointers = new Map();
    this.drag = null;
    this.pinchDist = 0;
    this.lastDrawTime = 0;

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e));
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  ndc(e) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((e.clientY - rect.top) / rect.height) * 2;
    return [nx, ny];
  }

  onDown(e) {
    this.app.ensureAudio();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const pts = [...this.pointers.values()];
      this.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      this.drag = null;
      return;
    }
    const orbitButton = e.button === 2 || e.button === 1;
    this.drag = {
      id: e.pointerId,
      lastX: e.clientX, lastY: e.clientY,
      moved: 0,
      orbit: orbitButton,
      button: e.button,
      downTime: performance.now(),
      drawLast: null,
    };
    if (e.button === 2) e.preventDefault();
  }

  onMove(e) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const pts = [...this.pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.pinchDist > 0) this.camera.zoom((this.pinchDist - dist) * 3);
      this.pinchDist = dist;
      return;
    }
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.moved += Math.abs(dx) + Math.abs(dy);
    const mode = this.app.getMode();
    if (d.orbit || (mode === 'orbit' && d.moved > 6)) {
      d.orbit = true;
      this.camera.orbit(dx, dy);
    } else if (mode === 'draw' && d.button === 0 && d.moved > 4) {
      const now = performance.now();
      if (now - this.lastDrawTime > 40) {
        this.lastDrawTime = now;
        const [nx, ny] = this.ndc(e);
        const ray = this.camera.screenRay(nx, ny);
        const hit = this.world.raycastGround(ray.origin, ray.dir, 150);
        if (hit) {
          this.app.drawPoint(hit.point, d.drawLast);
          d.drawLast = hit.point;
        }
      }
    }
  }

  onUp(e) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    const isClick = d.moved < 6 && performance.now() - d.downTime < 600 && d.button === 0;
    if (!isClick) return;
    const mode = this.app.getMode();
    const [nx, ny] = this.ndc(e);
    const ray = this.camera.screenRay(nx, ny);
    if (mode === 'launch') {
      const hitB = this.world.raycastBodies(ray.origin, ray.dir, 200);
      const hitG = this.world.raycastGround(ray.origin, ray.dir, 150);
      let target = null;
      if (hitB && (!hitG || hitB.dist < hitG.dist)) target = hitB.point;
      else if (hitG) target = hitG.point;
      if (target) this.app.launchAt(this.camera.pos, target);
    } else if (mode === 'draw') {
      const hitG = this.world.raycastGround(ray.origin, ray.dir, 150);
      if (hitG) this.app.tapGround(hitG.point);
    } else {
      const hit = this.world.raycastBodies(ray.origin, ray.dir, 200);
      if (hit && (hit.body.kind === 'domino' || hit.body.kind === 'pillar')) {
        this.app.nudgeBody(hit.body, hit.point, ray.dir);
      }
    }
  }

  onWheel(e) {
    e.preventDefault();
    this.camera.zoom(e.deltaY);
  }
}
