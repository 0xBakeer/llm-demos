// renderer.js — WebGL2 renderer: shadow map, MSAA scene pass, golden ripple
// lightmap, particles and a bloom composite. All resources are created from
// scratch; no external dependencies.

import {
  m4mul, m4ortho, m4lookAt, m4compose,
} from './math.js';
import {
  createProgram, uniformMap, createArrayBuffer, createElementBuffer,
  createTexture2D, createDepthTexture, createFBO, createRenderbuffer,
  createFullscreenVAO,
} from './glutil.js';
import { createBeveledBox, createCylinder, createSphere, createShard, createPlane } from './geometry.js';
import { SHADOW_VERT, SHADOW_FRAG, INSTANCED_VERT, INSTANCED_FRAG } from './shaders/instanced.js';
import { FLOOR_VERT, FLOOR_FRAG } from './shaders/floor.js';
import {
  FULLSCREEN_VERT, PARTICLE_VERT, PARTICLE_FRAG, STAMP_VERT, STAMP_FRAG,
  FADE_FRAG, BRIGHT_FRAG, BLUR_FRAG, COMPOSITE_FRAG,
} from './shaders/post.js';
import { THEMES, roleMaterial } from './themes.js';

const INSTANCE_FLOATS = 24; // mat4 + color + params
const STATIC_CAPACITY = 8192;
const DYN_CAPACITY = { box: 4096, cyl: 512, sphere: 1024, shard: 2048 };
const RIPPLE_SIZE = 512;
const SHADOW_SIZE = 2048;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: true, stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;

    // ---- programs ----
    this.progs = {
      shadow: this.makeProg(SHADOW_VERT, SHADOW_FRAG, 'shadow'),
      instanced: this.makeProg(INSTANCED_VERT, INSTANCED_FRAG, 'instanced'),
      floor: this.makeProg(FLOOR_VERT, FLOOR_FRAG, 'floor'),
      particle: this.makeProg(PARTICLE_VERT, PARTICLE_FRAG, 'particle'),
      stamp: this.makeProg(STAMP_VERT, STAMP_FRAG, 'stamp'),
      fade: this.makeProg(FULLSCREEN_VERT, FADE_FRAG, 'fade'),
      bright: this.makeProg(FULLSCREEN_VERT, BRIGHT_FRAG, 'bright'),
      blur: this.makeProg(FULLSCREEN_VERT, BLUR_FRAG, 'blur'),
      composite: this.makeProg(FULLSCREEN_VERT, COMPOSITE_FRAG, 'composite'),
    };
    this.fsVao = createFullscreenVAO(gl);

    // ---- instance buffers (before mesh VAOs reference them) ----
    this.staticData = {};
    this.dynData = {};
    for (const name of ['box', 'cyl', 'sphere', 'shard']) {
      this.staticData[name] = {
        buf: gl.createBuffer(),
        array: new Float32Array(STATIC_CAPACITY * INSTANCE_FLOATS),
        count: 0,
      };
      this.dynData[name] = {
        buf: gl.createBuffer(),
        array: new Float32Array(DYN_CAPACITY[name] * INSTANCE_FLOATS),
        count: 0,
      };
      gl.bindBuffer(gl.ARRAY_BUFFER, this.staticData[name].buf);
      gl.bufferData(gl.ARRAY_BUFFER, this.staticData[name].array.byteLength, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynData[name].buf);
      gl.bufferData(gl.ARRAY_BUFFER, this.dynData[name].array.byteLength, gl.DYNAMIC_DRAW);
    }

    // ---- meshes ----
    this.meshes = {};
    this.makeMesh('box', createBeveledBox(0.09));
    this.makeMesh('cyl', createCylinder(28));
    this.makeMesh('sphere', createSphere(28, 18));
    this.makeMesh('shard', createShard());
    this.makeMesh('plane', createPlane(240), true);

    // ---- FBOs ----
    const maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;
    this.samples = Math.max(0, Math.min(4, maxSamples));
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
    this.shadowSize = Math.min(SHADOW_SIZE, this.maxTex);

    this.shadowTex = createDepthTexture(gl, this.shadowSize);
    this.shadowFBO = createFBO(gl, { color: null, depth: this.shadowTex });

    this.rippleTex = [
      createTexture2D(gl, RIPPLE_SIZE, RIPPLE_SIZE, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE),
      createTexture2D(gl, RIPPLE_SIZE, RIPPLE_SIZE, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE),
    ];
    this.rippleFBO = this.rippleTex.map((t) => createFBO(gl, { color: t, depth: null }));
    this.rippleCur = 0;
    // clear both ripple textures
    for (let i = 0; i < 2; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.rippleFBO[i]);
      gl.viewport(0, 0, RIPPLE_SIZE, RIPPLE_SIZE);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // stamp + particle point buffers
    this.stampBuf = gl.createBuffer();
    this.stampArray = new Float32Array(1024 * 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.stampArray.byteLength, gl.DYNAMIC_DRAW);
    this.stampVao = gl.createVertexArray();
    gl.bindVertexArray(this.stampVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);

    this.particleBuf = gl.createBuffer();
    this.particleArray = new Float32Array(8192 * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleArray.byteLength, gl.DYNAMIC_DRAW);
    this.particleVao = gl.createVertexArray();
    gl.bindVertexArray(this.particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
    gl.bindVertexArray(null);

    // culling disabled: authored normals keep lighting correct regardless of winding
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    this.width = 1;
    this.height = 1;
    this.scene = null;
    this.themeIndex = 0;
    this.lightVP = new Float32Array(16);
    this.tmpMat = new Float32Array(16);
  }

  makeProg(vs, fs, label) {
    const gl = this.gl;
    const program = createProgram(gl, vs, fs, label);
    return { program, u: uniformMap(gl, program) };
  }

  makeMesh(name, geo, isPlane = false) {
    const gl = this.gl;
    const vbo = createArrayBuffer(gl, geo.positions);
    const ibo = createElementBuffer(gl, geo.indices);
    const makeVao = (instBuf) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      if (!isPlane) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
        const stride = INSTANCE_FLOATS * 4;
        for (let c = 0; c < 4; c++) {
          const loc = 2 + c;
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride, c * 16);
          gl.vertexAttribDivisor(loc, 1);
        }
        gl.enableVertexAttribArray(6);
        gl.vertexAttribPointer(6, 4, gl.FLOAT, false, stride, 64);
        gl.vertexAttribDivisor(6, 1);
        gl.enableVertexAttribArray(7);
        gl.vertexAttribPointer(7, 4, gl.FLOAT, false, stride, 80);
        gl.vertexAttribDivisor(7, 1);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bindVertexArray(null);
      return vao;
    };
    this.meshes[name] = {
      vaoStatic: makeVao(this.staticData[name] ? this.staticData[name].buf : null),
      vaoDynamic: isPlane ? null : makeVao(this.dynData[name].buf),
      indexCount: geo.indices.length,
      isPlane,
    };
  }

  // ---- scene / theme ----

  setScene(scene, themeIndex) {
    this.scene = scene;
    this.themeIndex = themeIndex;
    this.uploadStaticInstances();
    this.updateLightVP();
  }

  setTheme(themeIndex) {
    this.themeIndex = themeIndex;
    this.uploadStaticInstances();
    this.updateLightVP();
  }

  uploadStaticInstances() {
    const gl = this.gl;
    for (const name of Object.keys(this.staticData)) this.staticData[name].count = 0;
    for (const inst of this.scene.instances) {
      const sd = this.staticData[inst.mesh];
      if (!sd || sd.count >= STATIC_CAPACITY) continue;
      const mat = roleMaterial(this.themeIndex, inst.role);
      const o = sd.count * INSTANCE_FLOATS;
      sd.array.set(inst.matrix, o);
      sd.array[o + 16] = mat.color[0];
      sd.array[o + 17] = mat.color[1];
      sd.array[o + 18] = mat.color[2];
      sd.array[o + 19] = 1;
      sd.array[o + 20] = mat.rough;
      sd.array[o + 21] = mat.metal;
      sd.array[o + 22] = mat.emis;
      sd.array[o + 23] = mat.pattern;
      sd.count++;
    }
    for (const name of Object.keys(this.staticData)) {
      const sd = this.staticData[name];
      if (sd.count === 0) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, sd.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sd.array.subarray(0, sd.count * INSTANCE_FLOATS));
    }
  }

  theme() {
    return THEMES[this.themeIndex] || THEMES[0];
  }

  updateLightVP() {
    const theme = this.theme();
    const center = this.scene.center || [0, 0, 0];
    const dir = theme.sun.dir;
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const L = [dir[0] / len, dir[1] / len, dir[2] / len];
    const eye = [center[0] + L[0] * 42, center[1] + L[1] * 42, center[2] + L[2] * 42];
    const view = new Float32Array(16);
    const proj = new Float32Array(16);
    m4lookAt(view, eye, center, [0, 1, 0]);
    m4ortho(proj, -20, 20, -20, 20, 1, 95);
    m4mul(this.lightVP, proj, view);
  }

  resize(width, height) {
    const gl = this.gl;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    // recreate size-dependent FBOs
    if (this.msaaFBO) gl.deleteFramebuffer(this.msaaFBO);
    if (this.msaaColor) gl.deleteRenderbuffer(this.msaaColor.rb);
    if (this.msaaDepth) gl.deleteRenderbuffer(this.msaaDepth.rb);
    if (this.resolveFBO) gl.deleteFramebuffer(this.resolveFBO);
    if (this.resolveTex) gl.deleteTexture(this.resolveTex);
    if (this.brightFBO) gl.deleteFramebuffer(this.brightFBO);
    if (this.brightTex) gl.deleteTexture(this.brightTex);
    if (this.blurFBO) { gl.deleteFramebuffer(this.blurFBO[0]); gl.deleteFramebuffer(this.blurFBO[1]); }
    if (this.blurTex) { gl.deleteTexture(this.blurTex[0]); gl.deleteTexture(this.blurTex[1]); }

    this.msaaColor = createRenderbuffer(gl, this.width, this.height, gl.RGBA8, this.samples);
    this.msaaDepth = createRenderbuffer(gl, this.width, this.height, gl.DEPTH_COMPONENT24, this.samples);
    this.msaaFBO = createFBO(gl, { color: this.msaaColor, depth: this.msaaDepth });

    this.resolveTex = createTexture2D(gl, this.width, this.height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    this.resolveFBO = createFBO(gl, { color: this.resolveTex, depth: null });

    const bw = Math.max(1, Math.floor(this.width / 4));
    const bh = Math.max(1, Math.floor(this.height / 4));
    this.bloomSize = [bw, bh];
    this.brightTex = createTexture2D(gl, bw, bh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    this.brightFBO = createFBO(gl, { color: this.brightTex, depth: null });
    this.blurTex = [
      createTexture2D(gl, bw, bh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE),
      createTexture2D(gl, bw, bh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE),
    ];
    this.blurFBO = this.blurTex.map((t) => createFBO(gl, { color: t, depth: null }));
  }

  // ---- per-frame dynamic instances ----

  updateDynamicInstances(world) {
    const counts = { box: 0, cyl: 0, sphere: 0, shard: 0 };
    for (const name of Object.keys(counts)) this.dynData[name].count = 0;
    const m = this.tmpMat;
    for (const b of world.bodies) {
      if (b.removing || !b.mesh) continue;
      const dd = this.dynData[b.mesh];
      if (!dd || dd.count >= DYN_CAPACITY[b.mesh]) continue;
      m4compose(m, b.pos, b.quat, b.scale);
      const mat = roleMaterial(this.themeIndex, b.role);
      const o = dd.count * INSTANCE_FLOATS;
      dd.array.set(m, o);
      dd.array[o + 16] = mat.color[0];
      dd.array[o + 17] = mat.color[1];
      dd.array[o + 18] = mat.color[2];
      dd.array[o + 19] = 1;
      dd.array[o + 20] = mat.rough;
      dd.array[o + 21] = mat.metal;
      dd.array[o + 22] = mat.emis;
      dd.array[o + 23] = mat.pattern;
      dd.count++;
      counts[b.mesh]++;
    }
    const gl = this.gl;
    for (const name of Object.keys(this.dynData)) {
      const dd = this.dynData[name];
      if (dd.count === 0) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, dd.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, dd.array.subarray(0, dd.count * INSTANCE_FLOATS));
    }
    return counts;
  }

  drawInstances(prog, meshName, includeStatic = true, includeDynamic = true) {
    const gl = this.gl;
    const mesh = this.meshes[meshName];
    if (!mesh || mesh.isPlane) return;
    if (includeStatic && this.staticData[meshName].count > 0) {
      gl.bindVertexArray(mesh.vaoStatic);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0, this.staticData[meshName].count);
    }
    if (includeDynamic && this.dynData[meshName].count > 0) {
      gl.bindVertexArray(mesh.vaoDynamic);
      gl.drawElementsInstanced(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0, this.dynData[meshName].count);
    }
    void prog;
  }

  // ---- main render ----

  render(frame) {
    const gl = this.gl;
    const theme = this.theme();
    this.updateDynamicInstances(frame.world);

    // ---------- shadow pass ----------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.progs.shadow.program);
    gl.uniformMatrix4fv(this.progs.shadow.u.uLightVP, false, this.lightVP);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    for (const name of ['box', 'cyl', 'sphere', 'shard']) this.drawInstances(this.progs.shadow, name);

    // ---------- ripple lightmap update ----------
    const next = 1 - this.rippleCur;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rippleFBO[next]);
    gl.viewport(0, 0, RIPPLE_SIZE, RIPPLE_SIZE);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.progs.fade.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rippleTex[this.rippleCur]);
    gl.uniform1i(this.progs.fade.u.uPrev, 0);
    gl.uniform1f(this.progs.fade.u.uFade, Math.exp(-frame.dt * 1.4));
    gl.bindVertexArray(this.fsVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // stamps (additive)
    const events = frame.rippleEvents || [];
    if (events.length > 0) {
      const n = Math.min(events.length, 1024);
      for (let i = 0; i < n; i++) {
        const e = events[i];
        const o = i * 4;
        this.stampArray[o] = e.pos[0];
        this.stampArray[o + 1] = e.pos[1] || 0;
        this.stampArray[o + 2] = e.pos[2];
        this.stampArray[o + 3] = e.strength !== undefined ? e.strength : 1;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.stampArray.subarray(0, n * 4));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.progs.stamp.program);
      const r = this.scene.ripple;
      gl.uniform4f(this.progs.stamp.u.uRect, r.minX, r.minZ, r.size, r.size);
      gl.uniform1f(this.progs.stamp.u.uTexSize, RIPPLE_SIZE);
      gl.uniform1f(this.progs.stamp.u.uRadius, 1.5);
      gl.bindVertexArray(this.stampVao);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.disable(gl.BLEND);
    }
    this.rippleCur = next;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ---------- scene pass (MSAA) ----------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFBO);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.03, 0.025, 0.04, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    const cam = frame.camera;
    const sun = theme.sun;
    const sunLen = Math.hypot(sun.dir[0], sun.dir[1], sun.dir[2]) || 1;

    // floor
    gl.useProgram(this.progs.floor.program);
    const fu = this.progs.floor.u;
    gl.uniformMatrix4fv(fu.uViewProj, false, cam.viewProj);
    gl.uniformMatrix4fv(fu.uLightVP, false, this.lightVP);
    gl.uniform3fv(fu.uCamPos, cam.pos);
    gl.uniform3f(fu.uSunDir, sun.dir[0] / sunLen, sun.dir[1] / sunLen, sun.dir[2] / sunLen);
    gl.uniform3fv(fu.uSunColor, sun.color);
    gl.uniform3fv(fu.uSkyColor, theme.sky);
    gl.uniform3fv(fu.uGroundColor, theme.ground);
    gl.uniform3fv(fu.uFogColor, theme.fog.color);
    gl.uniform1f(fu.uFogDensity, theme.fog.density);
    gl.uniform3fv(fu.uFloorBase, theme.floor.base);
    gl.uniform3fv(fu.uFloorVein, theme.floor.vein);
    gl.uniform3fv(fu.uFloorLine, theme.floor.line);
    gl.uniform3fv(fu.uGlowColor, theme.floor.glow);
    const rr = this.scene.ripple;
    gl.uniform4f(fu.uRippleRect, rr.minX, rr.minZ, rr.size, rr.size);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(fu.uShadowMap, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.rippleTex[this.rippleCur]);
    gl.uniform1i(fu.uRipple, 1);
    gl.bindVertexArray(this.meshes.plane.vaoStatic);
    gl.drawElements(gl.TRIANGLES, this.meshes.plane.indexCount, gl.UNSIGNED_INT, 0);

    // instanced meshes
    gl.useProgram(this.progs.instanced.program);
    const iu = this.progs.instanced.u;
    gl.uniformMatrix4fv(iu.uViewProj, false, cam.viewProj);
    gl.uniformMatrix4fv(iu.uLightVP, false, this.lightVP);
    gl.uniform3fv(iu.uCamPos, cam.pos);
    gl.uniform3f(iu.uSunDir, sun.dir[0] / sunLen, sun.dir[1] / sunLen, sun.dir[2] / sunLen);
    gl.uniform3fv(iu.uSunColor, sun.color);
    gl.uniform3fv(iu.uSkyColor, theme.sky);
    gl.uniform3fv(iu.uGroundColor, theme.ground);
    gl.uniform3fv(iu.uFogColor, theme.fog.color);
    gl.uniform1f(iu.uFogDensity, theme.fog.density);
    gl.uniform1f(iu.uTime, frame.time);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(iu.uShadowMap, 0);
    for (const name of ['box', 'cyl', 'sphere', 'shard']) this.drawInstances(this.progs.instanced, name);

    // particles (additive, no depth writes)
    const pc = frame.particles;
    if (pc && pc.count > 0) {
      const n = Math.min(pc.count, 8192);
      pc.writeInto(this.particleArray, n);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleArray.subarray(0, n * 8));
      gl.useProgram(this.progs.particle.program);
      gl.uniformMatrix4fv(this.progs.particle.u.uViewProj, false, cam.viewProj);
      gl.uniform1f(this.progs.particle.u.uPointScale, this.height / (2 * Math.tan((cam.fov || 0.87) / 2)));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.bindVertexArray(this.particleVao);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // ---------- resolve MSAA ----------
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFBO);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolveFBO);
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height,
      gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

    // ---------- bloom ----------
    const [bw, bh] = this.bloomSize;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.brightFBO);
    gl.viewport(0, 0, bw, bh);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.progs.bright.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.resolveTex);
    gl.uniform1i(this.progs.bright.u.uScene, 0);
    gl.bindVertexArray(this.fsVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(this.progs.blur.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFBO[0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.brightTex);
    gl.uniform1i(this.progs.blur.u.uTex, 0);
    gl.uniform2f(this.progs.blur.u.uDir, 1 / bw, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFBO[1]);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTex[0]);
    gl.uniform2f(this.progs.blur.u.uDir, 0, 1 / bh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---------- composite to canvas ----------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.progs.composite.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.resolveTex);
    gl.uniform1i(this.progs.composite.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTex[1]);
    gl.uniform1i(this.progs.composite.u.uBloom, 1);
    gl.uniform1f(this.progs.composite.u.uBloomStrength, 0.55);
    gl.bindVertexArray(this.fsVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
  }
}
