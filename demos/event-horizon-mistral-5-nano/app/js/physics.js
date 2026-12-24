// physics.js — CPU side of the TDE sandbox.
// Units: rs = 1, c = 1, GM = 0.5 (MU). Stars feel Newtonian gravity plus a
// post-Newtonian correction term that produces perihelion precession.

export const MU = 0.5;
export const CAPTURE_R = 2.0;      // star is devoured inside this radius
export const DEBRIS_CAPTURE_R = 1.15;
export const MAX_DEBRIS = 8192;
const PN_K = 0.4;                  // strength of the precession correction
const MU_PAIR = 0.6;               // boosted mutual gravity for visible binary dances

export const STAR_TYPES = {
  red:     { label: 'Red Giant',       color: [1.0, 0.45, 0.20], radius: 0.35, disruptR: 6.0, debris: 1100, size: 30.0 },
  blue:    { label: 'Blue Supergiant', color: [0.60, 0.75, 1.0], radius: 0.28, disruptR: 4.2, debris: 900,  size: 24.0 },
  neutron: { label: 'Neutron Star',    color: [0.80, 0.90, 1.0], radius: 0.12, disruptR: 2.4, debris: 500,  size: 14.0 },
  micro:   { label: 'Micro Star',      color: [0.70, 0.80, 1.0], radius: 0.08, disruptR: 1.9, debris: 120,  size: 10.0 },
};

const v3 = {
  add: (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]],
  sub: (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]],
  scale: (a, s) => [a[0]*s, a[1]*s, a[2]*s],
  dot: (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
  cross: (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0]/l, a[1]/l, a[2]/l]; },
  rand: () => {
    // uniform in sphere
    const u = Math.random()*2-1, th = Math.random()*Math.PI*2;
    const s = Math.sqrt(1-u*u);
    return [s*Math.cos(th), u, s*Math.sin(th)];
  },
};

let starId = 1;

export class TDEPhysics {
  constructor() {
    this.stars = [];
    this.debrisPos = new Float32Array(MAX_DEBRIS*3);
    this.debrisVel = new Float32Array(MAX_DEBRIS*3);
    this.debrisSeed = new Float32Array(MAX_DEBRIS);
    this.debrisCount = 0;
    this.events = [];       // {type, pos, strength}
    this.storm = null;      // {remaining, timer}
    this.binaryTimer = 0;
  }

  // ------------------------------------------------------------ stars
  spawnStar(type, pos, vel) {
    const cfg = STAR_TYPES[type];
    const star = {
      id: starId++,
      type,
      pos: pos.slice(),
      vel: vel.slice(),
      radius: cfg.radius,
      disruptR: cfg.disruptR,
      color: cfg.color.slice(),
      size: cfg.size,
      state: 'orbit',
      trail: [],
      pair: null,
    };
    this.stars.push(star);
    return star;
  }

  // Spawn a star on a Keplerian ellipse with apoapsis r0 and periapsis rp.
  spawnGrazing(type, r0, rp, inwardKick = 0.0, angle = null) {
    const a = angle === null ? Math.random()*Math.PI*2 : angle;
    let pos = [r0*Math.cos(a), 0.0, r0*Math.sin(a)];
    const phiHat = v3.norm(v3.cross([0,1,0], pos));
    const speed = Math.sqrt(2*MU*rp/(r0*(r0+rp)));   // vis-viva at apoapsis
    let vel = v3.scale(phiHat, speed);
    if (inwardKick > 0) vel = v3.add(vel, v3.scale(v3.norm(v3.scale(pos,-1)), inwardKick));
    // slight inclination out of the disk plane
    const tilt = 0.10;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const rot = (p) => [p[0], p[1]*ct - p[2]*st, p[1]*st + p[2]*ct];
    pos = rot(pos); vel = rot(vel);
    pos[1] += 0.8;
    return this.spawnStar(type, pos, vel);
  }

  spawnBinary() {
    const a = Math.random()*Math.PI*2;
    const r0 = 8.0;
    const base = [r0*Math.cos(a), 0.6, r0*Math.sin(a)];
    const phiHat = v3.norm(v3.cross([0,1,0], base));
    const common = v3.scale(phiHat, Math.sqrt(MU/r0));
    const sepDir = v3.norm(v3.cross(phiHat, [0,1,0]));
    const off = v3.scale(sepDir, 1.2);
    const p1 = v3.add(base, off);
    const p2 = v3.sub(base, off);
    const vRel = 0.25; // each star gets half of the relative circular speed
    const v1 = v3.add(common, v3.scale(sepDir, vRel));
    const v2 = v3.sub(common, v3.scale(sepDir, vRel));
    const s1 = this.spawnStar('red', p1, v1);
    const s2 = this.spawnStar('blue', p2, v2);
    s1.pair = s2; s2.pair = s1;
    this.binaryTimer = 2.0;
  }

  startStorm() {
    this.storm = { remaining: 24, timer: 0.0 };
  }

  clear() {
    this.stars.length = 0;
    this.debrisCount = 0;
    this.storm = null;
    this.events.length = 0;
  }

  // ------------------------------------------------------------ disruption
  disrupt(star) {
    const cfg = STAR_TYPES[star.type];
    const n = Math.min(cfg.debris, MAX_DEBRIS - this.debrisCount);
    const r = Math.max(v3.len(star.pos), 1.5);
    const tidalK = 25*MU/(r*r*r);   // exaggerated tidal shear across the star
    for (let i=0;i<n;i++){
      const idx = this.debrisCount++;
      const off = v3.scale(v3.rand(), star.radius*Math.cbrt(Math.random()));
      const p = v3.add(star.pos, off);
      const stretch = v3.scale(off, tidalK);
      const jitter = v3.scale(v3.rand(), 0.015);
      const v = v3.add(v3.add(star.vel, stretch), jitter);
      this.debrisPos[idx*3]   = p[0];
      this.debrisPos[idx*3+1] = p[1];
      this.debrisPos[idx*3+2] = p[2];
      this.debrisVel[idx*3]   = v[0];
      this.debrisVel[idx*3+1] = v[1];
      this.debrisVel[idx*3+2] = v[2];
      this.debrisSeed[idx] = Math.random();
    }
    this.events.push({ type: 'disrupt', pos: star.pos.slice(), strength: 0.55 });
  }

  spawnDebrisBurst(pos, count, speed) {
    const n = Math.min(count, MAX_DEBRIS - this.debrisCount);
    for (let i=0;i<n;i++){
      const idx = this.debrisCount++;
      const p = v3.add(pos, v3.scale(v3.rand(), 0.3));
      const v = v3.scale(v3.rand(), speed*(0.4+Math.random()));
      this.debrisPos[idx*3]   = p[0];
      this.debrisPos[idx*3+1] = p[1];
      this.debrisPos[idx*3+2] = p[2];
      this.debrisVel[idx*3]   = v[0];
      this.debrisVel[idx*3+1] = v[1];
      this.debrisVel[idx*3+2] = v[2];
      this.debrisSeed[idx] = Math.random();
    }
  }

  // ------------------------------------------------------------ integration
  pnAccel(pos, vel, out) {
    const r2 = pos[0]*pos[0]+pos[1]*pos[1]+pos[2]*pos[2];
    const r = Math.sqrt(r2) || 1e-4;
    const h = v3.cross(pos, vel);
    const h2 = v3.dot(h, h);
    const f = -MU/(r2*r) * (1.0 + PN_K*h2/(r2*r2));
    out[0] = pos[0]*f; out[1] = pos[1]*f; out[2] = pos[2]*f;
  }

  update(dt) {
    const sub = 2;
    const h = dt/sub;
    for (let s=0;s<sub;s++) this.step(h);
    // storm spawning runs on real sub-steps too
    if (this.storm){
      this.storm.timer -= dt;
      if (this.storm.timer <= 0 && this.storm.remaining > 0){
        this.storm.remaining--;
        this.storm.timer = 0.18;
        const a = Math.random()*Math.PI*2;
        const r0 = 8+Math.random()*5;
        const pos = [r0*Math.cos(a), (Math.random()-0.5)*2.0, r0*Math.sin(a)];
        const inward = v3.scale(v3.norm(v3.scale(pos,-1)), 0.22+Math.random()*0.1);
        const tang = v3.scale(v3.norm(v3.cross([0,1,0], pos)), (Math.random()-0.5)*0.12);
        this.spawnStar('micro', pos, v3.add(inward, tang));
      }
      if (this.storm.remaining <= 0) this.storm = null;
    }
  }

  step(h) {
    const acc = [0,0,0];

    // ---- stars
    for (let i=this.stars.length-1;i>=0;i--){
      const st = this.stars[i];
      this.pnAccel(st.pos, st.vel, acc);
      let ax = acc[0], ay = acc[1], az = acc[2];

      if (st.pair && this.stars.includes(st.pair)){
        const d = v3.sub(st.pair.pos, st.pos);
        const dist = v3.len(d) || 1e-4;
        const f = MU_PAIR/(dist*dist*dist);
        ax += d[0]*f; ay += d[1]*f; az += d[2]*f;
        if (dist < 1.6){
          // tidal friction: bleed relative motion -> inward spiral
          const vcom = v3.scale(v3.add(st.vel, st.pair.vel), 0.5);
          st.vel = [
            st.vel[0]+(vcom[0]-st.vel[0])*0.6*h,
            st.vel[1]+(vcom[1]-st.vel[1])*0.6*h,
            st.vel[2]+(vcom[2]-st.vel[2])*0.6*h,
          ];
        }
        if (dist < (st.radius+st.pair.radius)*1.5){
          const mid = v3.scale(v3.add(st.pos, st.pair.pos), 0.5);
          this.events.push({ type: 'merge', pos: mid, strength: 1.3 });
          this.spawnDebrisBurst(mid, 500, 0.25);
          const j = this.stars.indexOf(st.pair);
          if (j >= 0) this.stars.splice(j, 1);
          this.stars.splice(i, 1);
          continue;
        }
      }

      st.vel[0] += ax*h; st.vel[1] += ay*h; st.vel[2] += az*h;
      st.pos[0] += st.vel[0]*h; st.pos[1] += st.vel[1]*h; st.pos[2] += st.vel[2]*h;

      const r = v3.len(st.pos);
      if (r < CAPTURE_R){
        this.events.push({ type: 'devour', pos: st.pos.slice(), strength: 0.9 });
        if (st.pair){ const j = this.stars.indexOf(st.pair); if (j >= 0) this.stars.splice(j,1); }
        this.stars.splice(i, 1);
        continue;
      }
      const radialVel = v3.dot(st.pos, st.vel)/r;
      if (radialVel < 0 && r < st.disruptR){
        this.disrupt(st);
        if (st.pair){ const j = this.stars.indexOf(st.pair); if (j >= 0) this.stars.splice(j,1); }
        this.stars.splice(i, 1);
        continue;
      }
      st.trail.push([st.pos[0], st.pos[1], st.pos[2]]);
      if (st.trail.length > 26) st.trail.shift();
    }

    // periodic spacetime ripples while a binary dances
    if (this.stars.some(s => s.pair)){
      this.binaryTimer -= h;
      if (this.binaryTimer <= 0){
        this.binaryTimer = 2.5;
        this.events.push({ type: 'rippleSmall', pos: [0,0,0], strength: 0.3 });
      }
    }

    // ---- debris
    for (let i=this.debrisCount-1;i>=0;i--){
      const i3 = i*3;
      const px = this.debrisPos[i3], py = this.debrisPos[i3+1], pz = this.debrisPos[i3+2];
      const vx = this.debrisVel[i3], vy = this.debrisVel[i3+1], vz = this.debrisVel[i3+2];
      const r2 = px*px+py*py+pz*pz;
      const r = Math.sqrt(r2) || 1e-4;
      const hx = py*vz-pz*vy, hy = pz*vx-px*vz, hz = px*vy-py*vx;
      const h2 = hx*hx+hy*hy+hz*hz;
      const f = -MU/(r2*r) * (1.0 + PN_K*h2/(r2*r2));
      let nvx = vx + px*f*h, nvy = vy + py*f*h, nvz = vz + pz*f*h;
      let npx = px + nvx*h, npy = py + nvy*h, npz = pz + nvz*h;

      // mild drag toward circular motion inside the disk annulus
      const rr = Math.hypot(npx, npz);
      if (Math.abs(npy) < 0.25 && rr > 3.0 && rr < 13.0){
        const vcirc = Math.sqrt(MU/rr);
        const tx = -npz/rr, tz = npx/rr;
        const k = 0.05*h;
        nvx += (tx*vcirc-nvx)*k; nvz += (tz*vcirc-nvz)*k;
        npx += nvx*h; npy += nvy*h; npz += nvz*h;
      }

      const nr = Math.hypot(npx, npy, npz);
      if (nr < DEBRIS_CAPTURE_R){
        // swap-remove
        const last = this.debrisCount-1;
        if (i !== last){
          this.debrisPos[i3]   = this.debrisPos[last*3];
          this.debrisPos[i3+1] = this.debrisPos[last*3+1];
          this.debrisPos[i3+2] = this.debrisPos[last*3+2];
          this.debrisVel[i3]   = this.debrisVel[last*3];
          this.debrisVel[i3+1] = this.debrisVel[last*3+1];
          this.debrisVel[i3+2] = this.debrisVel[last*3+2];
          this.debrisSeed[i]   = this.debrisSeed[last];
        }
        this.debrisCount--;
        continue;
      }
      this.debrisPos[i3] = npx; this.debrisPos[i3+1] = npy; this.debrisPos[i3+2] = npz;
      this.debrisVel[i3] = nvx; this.debrisVel[i3+1] = nvy; this.debrisVel[i3+2] = nvz;
    }
  }

  // ------------------------------------------------------------ prediction
  predict(pos, vel, steps = 480, dt = 0.04) {
    const p = pos.slice();
    const v = vel.slice();
    const acc = [0,0,0];
    const out = new Float32Array(steps*3);
    let n = 0;
    for (let i=0;i<steps;i++){
      this.pnAccel(p, v, acc);
      v[0]+=acc[0]*dt; v[1]+=acc[1]*dt; v[2]+=acc[2]*dt;
      p[0]+=v[0]*dt; p[1]+=v[1]*dt; p[2]+=v[2]*dt;
      const r = v3.len(p);
      if (i % 2 === 0 && n < steps/2){
        out[n*3] = p[0]; out[n*3+1] = p[1]; out[n*3+2] = p[2]; n++;
      }
      if (r < 1.4 || r > 80) break;
    }
    return { points: out, count: n };
  }
}
