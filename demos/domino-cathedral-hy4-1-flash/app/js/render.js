// WebGL2 render pipeline: shadow map, PBR-style lit pass, trail accumulation, bloom & god rays.
import {
  createPrograms, createStaticMesh, createInstancedMesh, uploadInstances,
  createQuadVAO, createParticleVAO, createFBO, createShadowFBO, setCommonUniforms,
} from './gl.js';
import {
  buildBeveledDomino, buildSphere, buildCrystalShard, buildUnitBox, buildPillarMesh,
} from './geometry.js';
import {
  m4Identity, m4TRS, m4Mul, m4LookAt, m4Ortho, m4FromQuat,
  qIdentity, qAxisAngle, qRotate, sub, scale, norm, add,
} from './math.js';

const SHADOW_SIZE = 2048;
const TRAIL_SIZE = 1024;

function packInst(mesh, i, model, color, glow, params) {
  const o = i * 24;
  mesh.buf.set(model, o);
  mesh.buf[o + 16] = color[0];
  mesh.buf[o + 17] = color[1];
  mesh.buf[o + 18] = color[2];
  mesh.buf[o + 19] = glow;
  mesh.buf[o + 20] = params[0];
  mesh.buf[o + 21] = params[1];
  mesh.buf[o + 22] = params[2];
  mesh.buf[o + 23] = params[3];
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: true, alpha: false, depth: true, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is required to view Domino Cathedral.');
    this.gl = gl;
    this.canvas = canvas;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float');
    this.progs = createPrograms(gl);
    this.quadVAO = createQuadVAO(gl);
    this.trailQuad = createQuadVAO(gl);
    this.shadow = createShadowFBO(gl, SHADOW_SIZE);

    this.trail = createFBO(gl, TRAIL_SIZE, TRAIL_SIZE, { hdr: false });
    this.sceneFBO = null;
    this.brightFBO = null;
    this.blurA = null;
    this.blurB = null;
    this.raysFBO = null;
    this.w = 0; this.h = 0;

    // Reusable dynamic meshes
    const dominoGeo = buildBeveledDomino();
    const sphereGeo = buildSphere(1, 22, 14);
    const shardGeo = buildCrystalShard();
    const boxGeo = buildUnitBox();
    const pillarGeo = buildPillarMesh();
    this.dominoMesh = createInstancedMesh(gl, dominoGeo, 1600);
    this.sphereMesh = createInstancedMesh(gl, sphereGeo, 64);
    this.shardMesh = createInstancedMesh(gl, shardGeo, 600);
    this.boxMesh = createInstancedMesh(gl, boxGeo, 128);
    this.pillarMesh = createInstancedMesh(gl, pillarGeo, 64);
    this.particleVAO = createParticleVAO(gl, 1200);
    this.staticMesh = null;
    this.unitMat = m4Identity();
    this.lightVP = m4Identity();
    this.clearTrail();
  }

  resize(w, h) {
    const gl = this.gl;
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    const hw = Math.max(1, Math.floor(w * 0.5)), hh = Math.max(1, Math.floor(h * 0.5));
    for (const f of [this.sceneFBO, this.brightFBO, this.blurA, this.blurB, this.raysFBO]) {
      if (f) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.color); if (f.depth) gl.deleteTexture(f.depth); }
    }
    this.sceneFBO = createFBO(gl, w, h, { hdr: this.hdr, depth: true });
    this.brightFBO = createFBO(gl, hw, hh, { hdr: this.hdr });
    this.blurA = createFBO(gl, hw, hh, { hdr: this.hdr });
    this.blurB = createFBO(gl, hw, hh, { hdr: this.hdr });
    this.raysFBO = createFBO(gl, hw, hh, { hdr: this.hdr });
  }

  loadScene(builder, world) {
    const gl = this.gl;
    if (this.staticMesh) {
      gl.deleteVertexArray(this.staticMesh.vao);
      gl.deleteBuffer(this.staticMesh.vbo);
    }
    this.staticMesh = createStaticMesh(gl, builder.toFloat32());
    this.clearTrail();
  }

  clearTrail() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.trail.fbo);
    gl.viewport(0, 0, TRAIL_SIZE, TRAIL_SIZE);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  stampTrails(world, theme) {
    const gl = this.gl;
    const q = world.stampQueue;
    if (q.length === 0) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.trail.fbo);
    gl.viewport(0, 0, TRAIL_SIZE, TRAIL_SIZE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST);
    const p = this.progs.stamp;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.trailQuad);
    gl.uniform3f(p.u.uColor, theme.accent[0] * 0.85, theme.accent[1] * 0.75, theme.accent[2] * 0.6);
    for (const s of q) {
      gl.uniform2f(p.u.uStampPos, s.x / 17, s.z / 17);
      gl.uniform1f(p.u.uStampSize, 0.042 + s.seed * 0.014);
      gl.uniform1f(p.u.uStampAngle, s.yaw);
      gl.uniform1f(p.u.uSeed, s.seed);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    q.length = 0;
  }

  buildInstanceData(world, theme) {
    const dm = this.dominoMesh, sm = this.sphereMesh, shm = this.shardMesh;
    const bm = this.boxMesh, pm = this.pillarMesh;
    let dc = 0, sc = 0, shc = 0, bc = 0, pc = 0;
    const idQ = qIdentity();

    // Dominoes
    for (const d of world.dominoes) {
      const base = sub(d.pos, qRotate(d.q, [0, d.h * 0.5, 0]));
      const model = m4TRS(base, d.q, [1, 1, 1]);
      const c = theme.roles[d.role] || theme.roles[0];
      const v = 0.92 + d.seed * 0.15;
      const pattern = theme.rolePattern[d.role] ?? 3;
      const rough = pattern === 2 ? 0.17 : pattern === 5 ? 0.06 : 0.13;
      const metal = pattern === 2 ? 0.94 : pattern === 5 ? 0.08 : 0.05;
      packInst(dm, dc++, model, [c[0] * v, c[1] * v, c[2] * v],
        d.glow * 0.20, [rough, metal, pattern, d.seed]);
    }

    // Chrome steel spheres + pendulum bobs
    for (const s of world.spheres) {
      if (!s.active) continue;
      const sp = Math.hypot(s.vel[0], s.vel[2]);
      const q = sp > 0.15
        ? qAxisAngle(norm([s.vel[2], 0, -s.vel[0]]), world.time * sp * 1.6)
        : idQ;
      packInst(sm, sc++, m4TRS(s.pos, q, [s.r, s.r, s.r]),
        s.color, 0.04, [0.06, 1.0, 2, 0]);
    }
    for (const p of world.pendulums) {
      const q = qAxisAngle(p.axis, p.angle);
      const bob = add(p.pivot, qRotate(q, [0, -p.length, 0]));
      packInst(sm, sc++, m4TRS(bob, idQ, [p.bobR, p.bobR, p.bobR]),
        p.color, 0.05, [0.18, 0.95, 2, 0]);
    }

    // Crystal shards
    for (const sh of world.shards) {
      const s = sh.size;
      packInst(shm, shc++, m4TRS(sh.pos, sh.q, [s, s, s]),
        sh.color, 0.12, [0.04, 0.15, 7, 0]);
    }

    // Intact crystal pillars (Tower)
    for (const p of world.pillars) {
      if (!p.intact) continue;
      packInst(pm, pc++, m4TRS(p.pos, idQ, [p.radius, p.height, p.radius]),
        p.color, 0.08, [0.04, 0.15, 7, 0]);
    }

    // Seesaw planks & pendulum rods (unit box)
    for (const l of world.levers) {
      const q = qAxisAngle(l.axis, l.angle);
      const model = m4Mul(m4TRS(l.pivot, q, [1, 1, 1]),
        m4TRS([0, 0, 0], idQ, [l.length, 0.15, 0.72]));
      packInst(bm, bc++, model, l.color, 0.03, [0.18, 0.95, 2, 0]);
    }
    for (const p of world.pendulums) {
      const q = qAxisAngle(p.axis, p.angle);
      const mid = add(p.pivot, qRotate(q, [0, -p.length * 0.5, 0]));
      packInst(bm, bc++, m4TRS(mid, q, [0.065, p.length, 0.065]),
        p.color, 0.02, [0.18, 0.95, 2, 0]);
    }

    uploadInstances(this.gl, dm, dc);
    uploadInstances(this.gl, sm, sc);
    uploadInstances(this.gl, shm, shc);
    uploadInstances(this.gl, bm, bc);
    uploadInstances(this.gl, pm, pc);
  }

  drawInstanced(mesh, prog) {
    if (mesh.count === 0) return;
    const gl = this.gl;
    gl.bindVertexArray(mesh.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.vertCount, mesh.count);
  }

  render(world, camera, theme, trailFade) {
    const gl = this.gl;
    const sun = norm(theme.sunDir);
    const sunPos = add([0, 2.0, 0], scale(sun, 32));
    const lightView = m4LookAt(sunPos, [0, 2.0, 0]);
    const lightProj = m4Ortho(-21, 21, -21, 21, 1, 75);
    this.lightVP = m4Mul(lightProj, lightView);

    this.stampTrails(world, theme);
    this.buildInstanceData(world, theme);

    const ripples = new Float32Array(24 * 4);
    for (let i = 0; i < Math.min(world.ripples.length, 24); i++) {
      const r = world.ripples[i];
      ripples[i * 4] = r.x;
      ripples[i * 4 + 1] = r.z;
      ripples[i * 4 + 2] = r.age;
      ripples[i * 4 + 3] = r.strength;
    }

    const state = {
      viewProj: camera.viewProj,
      lightVP: this.lightVP,
      camPos: camera.eye,
      sunDir: sun,
      sunColor: theme.sunColor,
      ambientTop: theme.ambientTop,
      ambientBot: theme.ambientBot,
      fillColor: theme.fillColor,
      accent: theme.accent,
      marble: theme.marble,
      obsidian: theme.obsidian,
      gold: theme.gold,
      porcelain: theme.porcelain,
      cobalt: theme.cobalt,
      floor: theme.floor,
      arenaSize: 34,
      time: world.time,
      exposure: theme.exposure,
      mandalaBloom: world.mandalaBloom,
      trailFade,
      mandalaCenter: world.mandalaCenter,
      ripples,
    };

    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // ---- Shadow pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const ssp = this.progs.shadowStatic, sip = this.progs.shadowInst;
    gl.useProgram(ssp.program);
    gl.uniformMatrix4fv(ssp.u.uLightVP, false, this.lightVP);
    gl.bindVertexArray(this.staticMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.staticMesh.count);
    gl.useProgram(sip.program);
    gl.uniformMatrix4fv(sip.u.uLightVP, false, this.lightVP);
    this.drawInstanced(this.dominoMesh, sip);
    this.drawInstanced(this.sphereMesh, sip);
    this.drawInstanced(this.shardMesh, sip);
    this.drawInstanced(this.boxMesh, sip);
    this.drawInstanced(this.pillarMesh, sip);
    gl.bindVertexArray(null);

    // ---- Main lit pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO.fbo);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0.055, 0.052, 0.060, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow.depth);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.trail.color);

    const mp = this.progs.mainStatic, mip = this.progs.mainInst;
    gl.useProgram(mp.program);
    setCommonUniforms(gl, mp, state);
    gl.uniform1i(mp.u.uShadowMap, 0);
    gl.uniform1i(mp.u.uTrailTex, 1);
    gl.bindVertexArray(this.staticMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.staticMesh.count);

    gl.useProgram(mip.program);
    setCommonUniforms(gl, mip, state);
    gl.uniform1i(mip.u.uShadowMap, 0);
    gl.uniform1i(mip.u.uTrailTex, 1);
    this.drawInstanced(this.dominoMesh, mip);
    this.drawInstanced(this.sphereMesh, mip);
    this.drawInstanced(this.shardMesh, mip);
    this.drawInstanced(this.boxMesh, mip);
    this.drawInstanced(this.pillarMesh, mip);
    gl.bindVertexArray(null);

    // ---- Additive sparkle & dust particles ----
    this.drawParticles(world, camera);

    // ---- Post-processing ----
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.postProcess(camera, theme);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  drawParticles(world, camera) {
    const parts = world.particles;
    if (parts.length === 0) return;
    const gl = this.gl;
    const pv = this.particleVAO;
    let n = 0;
    for (const p of parts) {
      if (n >= pv.capacity) break;
      const t = 1 - p.life / p.maxLife;
      const fade = p.ambient ? Math.sin(Math.min(1, p.life / 0.5) * Math.PI * 0.5) * t * 0.36 : t * t;
      const o = n * 7;
      pv.buf[o] = p.pos[0]; pv.buf[o + 1] = p.pos[1]; pv.buf[o + 2] = p.pos[2];
      pv.buf[o + 3] = p.color[0]; pv.buf[o + 4] = p.color[1]; pv.buf[o + 5] = p.color[2];
      pv.buf[o + 6] = p.size * (p.ambient ? 1.0 : 0.4 + 0.6 * fade);
      // Note: fade applied in shader via alpha? We store size*fade and color*fade below.
      pv.buf[o + 3] *= fade;
      pv.buf[o + 4] *= fade;
      pv.buf[o + 5] *= fade;
      n++;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    const p = this.progs.particle;
    gl.useProgram(p.program);
    gl.uniformMatrix4fv(p.u.uViewProj, false, camera.viewProj);
    gl.uniform3fv(p.u.uCamRight, camera.right);
    gl.uniform3fv(p.u.uCamUp, camera.up);
    gl.bindBuffer(gl.ARRAY_BUFFER, pv.ibo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pv.buf.subarray(0, n * 7));
    gl.bindVertexArray(pv.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  postProcess(camera, theme) {
    const gl = this.gl;
    const quad = this.quadVAO;
    // Sun screen position for golden volumetric scattering
    const sunFar = add(camera.eye, scale(norm(theme.sunDir), 90));
    const vp = camera.viewProj;
    const x = vp[0] * sunFar[0] + vp[4] * sunFar[1] + vp[8] * sunFar[2] + vp[12];
    const y = vp[1] * sunFar[0] + vp[5] * sunFar[1] + vp[9] * sunFar[2] + vp[13];
    const w = vp[3] * sunFar[0] + vp[7] * sunFar[1] + vp[11] * sunFar[2] + vp[15];
    const sunScreen = w > 0.001 ? [x / w * 0.5 + 0.5, y / w * 0.5 + 0.5] : [-2, -2];
    const sunPower = w > 0.001 ? 0.18 : 0;

    const bindTex = (unit, tex, loc) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc, unit);
    };

    // Bright pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.brightFBO.fbo);
    gl.viewport(0, 0, this.brightFBO.w, this.brightFBO.h);
    const bp = this.progs.bright;
    gl.useProgram(bp.program);
    bindTex(0, this.sceneFBO.color, bp.u.uScene);
    gl.uniform2fv(bp.u.uSunScreen, sunScreen);
    gl.uniform1f(bp.u.uSunPower, sunPower);
    gl.bindVertexArray(quad);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Separable blur
    const blur = this.progs.blur;
    gl.useProgram(blur.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurA.fbo);
    bindTex(0, this.brightFBO.color, blur.u.uTex);
    gl.uniform2f(blur.u.uDir, 1.4 / this.blurA.w, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurB.fbo);
    bindTex(0, this.blurA.color, blur.u.uTex);
    gl.uniform2f(blur.u.uDir, 0, 1.4 / this.blurB.h);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Radial god rays
    const gp = this.progs.godray;
    gl.useProgram(gp.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.raysFBO.fbo);
    bindTex(0, this.brightFBO.color, gp.u.uBright);
    gl.uniform2fv(gp.u.uSunScreen, sunScreen);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Composite to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    const cp = this.progs.composite;
    gl.useProgram(cp.program);
    bindTex(0, this.sceneFBO.color, cp.u.uScene);
    bindTex(1, this.blurB.color, cp.u.uBloom);
    bindTex(2, this.raysFBO.color, cp.u.uRays);
    gl.uniform1f(cp.u.uBloomStrength, theme.bloom);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }
}
