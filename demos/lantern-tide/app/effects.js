// effects.js — lights summoned from the canal and the whale's slow exhale.
// Particles live on the CPU in small numbers and are uploaded each frame.

import { makeProgram, makeBuffer, mulberry32 } from './gl.js';
import { sampleWhaleBody, whaleToWorld } from './whale.js';

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aInfo; // size, colorMix, alpha, seed
uniform mat4 uView;
uniform mat4 uProj;
uniform float uProjScale;
out vec3 vColor;
out float vAlpha;
out float vSeed;
void main(){
  vec4 mv = uView*vec4(aPos, 1.0);
  gl_Position = uProj*mv;
  gl_PointSize = clamp(aInfo.x*uProjScale/max(0.5, -mv.z), 1.5, 42.0);
  vec3 amber = vec3(1.00, 0.52, 0.16);
  vec3 gold  = vec3(1.00, 0.80, 0.38);
  vec3 pearl = vec3(1.00, 0.93, 0.74);
  vec3 col = mix(amber, gold, clamp(aInfo.y, 0.0, 1.0));
  col = mix(col, pearl, clamp(aInfo.y - 0.7, 0.0, 1.0)*2.0);
  vColor = col;
  vAlpha = aInfo.z;
  vSeed = aInfo.w;
}
`;

const FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
in float vSeed;
out vec4 outColor;
void main(){
  vec2 uv = gl_PointCoord*2.0 - 1.0;
  float r = length(uv);
  float shape = pow(pow(abs(uv.x), 2.8) + pow(abs(uv.y), 2.4), 1.0/2.6);
  float body = 1.0 - smoothstep(0.68, 0.98, shape);
  float ribs = 0.80 + 0.20*cos(uv.x*18.0 + vSeed*6.28);
  float core = exp(-r*r*6.0);
  float glow = exp(-r*r*2.2)*0.34;
  float a = (body*ribs*(0.48 + 0.85*core) + glow)*vAlpha;
  if (a < 0.008) discard;
  outColor = vec4(vColor*a + vec3(1.0, 0.72, 0.32)*core*0.08*vAlpha, a);
}
`;

const CAP = 900;
const STRIDE = 7;

export function createEffects(gl) {
  const prog = makeProgram(gl, VS, FS);
  const vao = gl.createVertexArray();
  const cpu = new Float32Array(CAP*STRIDE);
  const buf = makeBuffer(gl, cpu, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE*4, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE*4, 3*4);
  gl.bindVertexArray(null);

  const rand = mulberry32(0x54494445);
  const particles = [];

  function targetOnBody(t, theta, yaw, roll, time, screenRoll) {
    const sample = sampleWhaleBody(t, theta, time);
    return whaleToWorld(sample.position, yaw, roll, 1, [0, Math.abs(screenRoll)*2.5, 0], screenRoll);
  }

  function spawnStream(x, z, yaw, roll, time, screenRoll) {
    const n = 76;
    for (let i = 0; i < n && particles.length < CAP; i++) {
      const target = targetOnBody(0.12 + rand()*0.68, Math.PI + (rand()-0.5)*1.5, yaw, roll, time, screenRoll);
      const life = 3.4 + rand()*1.5;
      particles.push({
        x: x + (rand()-0.5)*0.5,
        y: 0.05 + rand()*0.2,
        z: z + (rand()-0.5)*0.5,
        vx: (rand()-0.5)*1.4,
        vy: 2.6 + rand()*2.2,
        vz: (rand()-0.5)*1.4,
        tx: target[0], ty: target[1], tz: target[2],
        life, max: life,
        size: 0.070 + rand()*0.055,
        cm: 0.15 + rand()*0.55,
        kind: 0,
        seed: rand()
      });
    }
  }

  function spawnExhale(yaw, roll, time, screenRoll) {
    const sample = sampleWhaleBody(0.075, Math.PI*0.5, time);
    const origin = [
      sample.position[0] + sample.normal[0]*0.25,
      sample.position[1] + sample.normal[1]*0.25,
      sample.position[2] + sample.normal[2]*0.25
    ];
    const worldOrigin = whaleToWorld(origin, yaw, roll, 1, [0, Math.abs(screenRoll)*2.5, 0], screenRoll);
    const target = targetOnBody(0.24, Math.PI, yaw, roll, time, screenRoll);
    const n = 110;
    for (let i = 0; i < n && particles.length < CAP; i++) {
      const life = 4.0 + rand()*1.8;
      particles.push({
        x: worldOrigin[0] + (rand()-0.5)*0.35,
        y: worldOrigin[1] + (rand()-0.5)*0.2,
        z: worldOrigin[2] + (rand()-0.5)*0.35,
        vx: -0.5 - rand()*1.0 + (rand()-0.5)*0.8,
        vy: 1.6 + rand()*1.6,
        vz: (rand()-0.5)*2.2,
        tx: target[0], ty: target[1], tz: target[2],
        life, max: life,
        size: 0.060 + rand()*0.055,
        cm: 0.32 + rand()*0.45,
        kind: 1,
        seed: rand()
      });
    }
  }

  function update(dt, time) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles[i] = particles[particles.length - 1];
        particles.pop();
        continue;
      }
      const dx = p.tx - p.x, dy = p.ty - p.y, dz = p.tz - p.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const pull = p.kind === 0 ? 3.0 : 1.5;
      p.vx += ((dx/d)*pull + Math.sin(time*1.7 + p.seed*6.28)*0.16)*dt;
      p.vy += ((dy/d)*pull - (p.kind === 0 ? 0.35 : 0.65))*dt;
      p.vz += ((dz/d)*pull + Math.cos(time*1.4 + p.seed*6.28)*0.14)*dt;
      const damping = Math.pow(0.985, dt*60);
      p.vx *= damping; p.vy *= damping; p.vz *= damping;
      p.x += p.vx*dt;
      p.y += p.vy*dt;
      p.z += p.vz*dt;
      if (d < 0.32) p.life = Math.min(p.life, 0.35);
      if (p.y < 0.02) { p.y = 0.02; p.vy = Math.abs(p.vy)*0.4; }
    }

    let n = 0;
    for (const p of particles) {
      const fade = Math.min(1, p.life/0.9) * Math.min(1, (p.max - p.life)/0.35 + 0.15);
      cpu[n++] = p.x;
      cpu[n++] = p.y;
      cpu[n++] = p.z;
      cpu[n++] = p.size;
      cpu[n++] = p.cm;
      cpu[n++] = Math.max(0, fade)*0.95;
      cpu[n++] = p.seed;
    }
    if (n > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, cpu, 0, n);
    }
    return Math.floor(n/STRIDE);
  }

  function draw(state, count) {
    if (count === 0) return;
    gl.useProgram(prog.program);
    gl.uniformMatrix4fv(prog.u.uView, false, state.view);
    gl.uniformMatrix4fv(prog.u.uProj, false, state.proj);
    gl.uniform1f(prog.u.uProjScale, state.projScale);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
  }

  return { spawnStream, spawnExhale, update, draw, count: () => particles.length };
}
