// renderer.js — hand-written WebGL2 renderer: instanced meshes, directional shadow
// map (PCF), procedural marble floor with golden ripple/light/mandala FX, additive
// decals on platform tops, glass pass, billboard particles, ACES tonemapping.

import { V, M4 } from './math.js';
import { buildGeometries } from './geometry.js';
import { SHADERS } from './shaders.js';

const MESH_GEOS = ['domino', 'box', 'sphere', 'cyl', 'tetra'];
const INSTANCE_FLOATS = 17;
const PART_FLOATS = 8;

function compileShader(gl, type, src, name) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error (${name}): ${log}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc, name) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, name + '.vs');
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, name + '.fs');
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    throw new Error(`Program link error (${name}): ${log}`);
  }
  return prog;
}

function getUniforms(gl, prog, names) {
  const u = {};
  for (const n of names) u[n] = gl.getUniformLocation(prog, n);
  return u;
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not supported in this browser.');
    this.gl = gl;
    this.canvas = canvas;
    this.time = 0;
    this.ripples = [];
    this.lights = [];

    this.progs = {
      mesh: createProgram(gl, SHADERS.meshVS, SHADERS.meshFS, 'mesh'),
      floor: createProgram(gl, SHADERS.floorVS, SHADERS.floorFS, 'floor'),
      sky: createProgram(gl, SHADERS.skyVS, SHADERS.skyFS, 'sky'),
      depth: createProgram(gl, SHADERS.depthVS, SHADERS.depthFS, 'depth'),
      part: createProgram(gl, SHADERS.partVS, SHADERS.partFS, 'part'),
    };
    this.u = {
      mesh: getUniforms(gl, this.progs.mesh, [
        'uViewProj', 'uLightVP', 'uSunDir', 'uSunColor', 'uSunI', 'uAmbSky', 'uAmbGround',
        'uAmbI', 'uCamPos', 'uFogColor', 'uFogDensity', 'uSkyZenith', 'uSkyHorizon', 'uShadowMap', 'uTime',
      ]),
      floor: getUniforms(gl, this.progs.floor, [
        'uViewProj', 'uLightVP', 'uFloorSize', 'uMode', 'uDecalY', 'uDecalCenter', 'uDecalRadius',
        'uDecalHalf', 'uDecalRot', 'uSunDir', 'uSunColor', 'uSunI', 'uAmbSky', 'uAmbGround', 'uAmbI',
        'uCamPos', 'uFogColor', 'uFogDensity', 'uFloorBase', 'uFloorVein', 'uGold', 'uRippleColor',
        'uTime', 'uRipples', 'uRippleCount', 'uLights', 'uLightCount', 'uMandalaCenter',
        'uMandalaRadius', 'uMandalaProgress', 'uShadowMap',
      ]),
      sky: getUniforms(gl, this.progs.sky, [
        'uCamRight', 'uCamUp', 'uCamFwd', 'uTanFov', 'uAspect', 'uSunDir', 'uSunColor', 'uZenith', 'uHorizon', 'uTime',
      ]),
      depth: getUniforms(gl, this.progs.depth, ['uLightVP']),
      part: getUniforms(gl, this.progs.part, ['uViewProj', 'uCamRight', 'uCamUp']),
    };

    // geometries
    const built = buildGeometries();
    this.geos = {};
    for (const name of Object.keys(built)) {
      const is2D = name === 'quad' || name === 'disc';
      this.geos[name] = this.uploadGeo(built[name], is2D);
    }

    // instance stores
    this.inst = {};
    const caps = { domino: 2600, box: 4200, sphere: 320, cyl: 1400, tetra: 1200 };
    for (const name of MESH_GEOS) {
      this.inst[name] = {
        main: this.makeInstanceStore(caps[name], this.geos[name], false),
        glass: this.makeInstanceStore(caps[name], this.geos[name], false),
      };
    }

    // 2D vaos
    this.floorVao = this.make2DVAO(this.geos.quad, null, false);
    this.discVao = this.make2DVAO(this.geos.disc, null, false);
    this.particleStore = this.makeParticleStore(1400);
    this.particleVao = this.make2DVAO(this.geos.quad, this.particleStore.vbo, true);
    this.emptyVao = gl.createVertexArray();

    this.initShadow();

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.05, 0.06, 0.08, 1);
  }

  uploadGeo(g, is2D) {
    const gl = this.gl;
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, g.positions, gl.STATIC_DRAW);
    let normBuf = null;
    if (!is2D) {
      normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, g.normals, gl.STATIC_DRAW);
    }
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.indices, gl.STATIC_DRAW);
    return { posBuf, normBuf, idxBuf, indexCount: g.indices.length };
  }

  makeInstanceStore(cap, geo, is2D) {
    const gl = this.gl;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, cap * INSTANCE_FLOATS * 4, gl.DYNAMIC_DRAW);
    const store = { vbo, data: new Float32Array(cap * INSTANCE_FLOATS), count: 0, cap, vao: null };
    store.vao = this.makeMeshVAO(geo, vbo);
    return store;
  }

  makeMeshVAO(geo, instVbo) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.posBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.normBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geo.idxBuf);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    const stride = INSTANCE_FLOATS * 4;
    const attribs = [[2, 3, 0], [3, 4, 12], [4, 3, 28], [5, 3, 40], [6, 4, 52]];
    for (const [loc, size, off] of attribs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    return vao;
  }

  make2DVAO(geo, instVbo, particle) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, geo.posBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geo.idxBuf);
    if (instVbo && particle) {
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      const stride = PART_FLOATS * 4;
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 12);
      gl.vertexAttribDivisor(2, 1);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 16);
      gl.vertexAttribDivisor(3, 1);
    }
    gl.bindVertexArray(null);
    return vao;
  }

  makeParticleStore(cap) {
    const gl = this.gl;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, cap * PART_FLOATS * 4, gl.DYNAMIC_DRAW);
    return { vbo, data: new Float32Array(cap * PART_FLOATS), count: 0, cap };
  }

  initShadow() {
    const gl = this.gl;
    const size = 2048;
    this.shadowSize = size;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      console.warn('Shadow framebuffer incomplete: 0x' + status.toString(16));
    }
    this.shadowTex = tex;
    this.shadowFbo = fbo;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  beginFrame() {
    for (const name of MESH_GEOS) {
      this.inst[name].main.count = 0;
      this.inst[name].glass.count = 0;
    }
    this.particleStore.count = 0;
  }

  growInstance(st) {
    const cap = st.cap * 2;
    const data = new Float32Array(cap * INSTANCE_FLOATS);
    data.set(st.data);
    st.data = data;
    st.cap = cap;
  }

  push(geo, pos, quat, scale, color, params, glass) {
    const store = this.inst[geo];
    if (!store) return;
    const st = glass ? store.glass : store.main;
    if (st.count >= st.cap) this.growInstance(st);
    const o = st.count * INSTANCE_FLOATS;
    const d = st.data;
    d[o] = pos[0]; d[o + 1] = pos[1]; d[o + 2] = pos[2];
    d[o + 3] = quat[0]; d[o + 4] = quat[1]; d[o + 5] = quat[2]; d[o + 6] = quat[3];
    d[o + 7] = scale[0]; d[o + 8] = scale[1]; d[o + 9] = scale[2];
    d[o + 10] = color[0]; d[o + 11] = color[1]; d[o + 12] = color[2];
    d[o + 13] = params[0]; d[o + 14] = params[1]; d[o + 15] = params[2]; d[o + 16] = params[3];
    st.count++;
  }

  pushParticle(pos, size, color, alpha) {
    const st = this.particleStore;
    if (st.count >= st.cap) return;
    const o = st.count * PART_FLOATS;
    const d = st.data;
    d[o] = pos[0]; d[o + 1] = pos[1]; d[o + 2] = pos[2];
    d[o + 3] = size;
    d[o + 4] = color[0]; d[o + 5] = color[1]; d[o + 6] = color[2]; d[o + 7] = alpha;
    st.count++;
  }

  addRipple(x, y, z, strength) {
    this.ripples.push([x, y, z, this.time, strength || 1]);
    if (this.ripples.length > 32) this.ripples.shift();
  }

  addLight(x, y, z, intensity) {
    this.lights.push([x, z, y, intensity === undefined ? 0.5 : intensity]);
    if (this.lights.length > 96) this.lights.shift();
  }

  clearLights() {
    this.lights.length = 0;
  }

  uploadInstances(name, which) {
    const gl = this.gl;
    const st = this.inst[name][which];
    if (st.count === 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, st.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, st.data.subarray(0, st.count * INSTANCE_FLOATS), gl.DYNAMIC_DRAW);
  }

  setCommonMeshUniforms(env, vp, lightVP, camera, sunDir) {
    const gl = this.gl;
    const u = this.u.mesh;
    gl.uniformMatrix4fv(u.uViewProj, false, vp);
    gl.uniformMatrix4fv(u.uLightVP, false, lightVP);
    gl.uniform3fv(u.uSunDir, sunDir);
    gl.uniform3fv(u.uSunColor, env.sunColor);
    gl.uniform1f(u.uSunI, env.sunI);
    gl.uniform3fv(u.uAmbSky, env.ambSky);
    gl.uniform3fv(u.uAmbGround, env.ambGround);
    gl.uniform1f(u.uAmbI, env.ambI);
    gl.uniform3fv(u.uCamPos, camera.pos);
    gl.uniform3fv(u.uFogColor, env.fogColor);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
    gl.uniform3fv(u.uSkyZenith, env.skyZenith);
    gl.uniform3fv(u.uSkyHorizon, env.skyHorizon);
    gl.uniform1f(u.uTime, this.time);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(u.uShadowMap, 0);
  }

  setFloorUniforms(env, vp, lightVP, camera, sunDir) {
    const gl = this.gl;
    const u = this.u.floor;
    gl.uniformMatrix4fv(u.uViewProj, false, vp);
    gl.uniformMatrix4fv(u.uLightVP, false, lightVP);
    gl.uniform3fv(u.uSunDir, sunDir);
    gl.uniform3fv(u.uSunColor, env.sunColor);
    gl.uniform1f(u.uSunI, env.sunI);
    gl.uniform3fv(u.uAmbSky, env.ambSky);
    gl.uniform3fv(u.uAmbGround, env.ambGround);
    gl.uniform1f(u.uAmbI, env.ambI);
    gl.uniform3fv(u.uCamPos, camera.pos);
    gl.uniform3fv(u.uFogColor, env.fogColor);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
    gl.uniform3fv(u.uFloorBase, env.floorBase);
    gl.uniform3fv(u.uFloorVein, env.floorVein);
    gl.uniform3fv(u.uGold, env.gold);
    gl.uniform3fv(u.uRippleColor, env.rippleColor);
    gl.uniform1f(u.uTime, this.time);
    const rData = new Float32Array(32 * 4);
    for (let i = 0; i < this.ripples.length && i < 32; i++) {
      const r = this.ripples[i];
      rData[i * 4] = r[0];
      rData[i * 4 + 1] = r[1];
      rData[i * 4 + 2] = r[2];
      rData[i * 4 + 3] = r[3];
    }
    gl.uniform4fv(u.uRipples, rData);
    gl.uniform1i(u.uRippleCount, Math.min(this.ripples.length, 32));
    const lData = new Float32Array(96 * 4);
    for (let i = 0; i < this.lights.length && i < 96; i++) {
      const l = this.lights[i];
      lData[i * 4] = l[0];
      lData[i * 4 + 1] = l[1];
      lData[i * 4 + 2] = l[2];
      lData[i * 4 + 3] = l[3];
    }
    gl.uniform4fv(u.uLights, lData);
    gl.uniform1i(u.uLightCount, Math.min(this.lights.length, 96));
    gl.uniform2fv(u.uMandalaCenter, env.mandalaCenter);
    gl.uniform1f(u.uMandalaRadius, env.mandalaRadius);
    gl.uniform1f(u.uMandalaProgress, env.mandalaProgress);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(u.uShadowMap, 0);
  }

  render(camera, env) {
    const gl = this.gl;
    this.resize();
    this.time = env.time;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const aspect = w / h;
    const vp = camera.viewProj(aspect);
    const sunDir = V.norm(env.sunDir);

    const center = env.shadowCenter || [0, 0, 0];
    const R = env.shadowRadius || 30;
    const eye = [center[0] + sunDir[0] * 70, center[1] + sunDir[1] * 70, center[2] + sunDir[2] * 70];
    const lightView = M4.lookAt(eye, center, [0, 1, 0]);
    const lightProj = M4.ortho(-R, R, -R, R, 1, 160);
    const lightVP = M4.mul(lightProj, lightView);

    // ---- shadow pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.progs.depth);
    gl.uniformMatrix4fv(this.u.depth.uLightVP, false, lightVP);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    for (const name of MESH_GEOS) {
      const st = this.inst[name].main;
      if (st.count === 0) continue;
      this.uploadInstances(name, 'main');
      gl.bindVertexArray(st.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.geos[name].indexCount, gl.UNSIGNED_SHORT, 0, st.count);
    }

    // ---- main pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(env.fogColor[0], env.fogColor[1], env.fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // sky
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.progs.sky);
    const su = this.u.sky;
    gl.uniform3fv(su.uCamRight, camera.right);
    gl.uniform3fv(su.uCamUp, camera.up);
    gl.uniform3fv(su.uCamFwd, camera.fwd);
    gl.uniform1f(su.uTanFov, Math.tan(camera.fov / 2));
    gl.uniform1f(su.uAspect, aspect);
    gl.uniform3fv(su.uSunDir, sunDir);
    gl.uniform3fv(su.uSunColor, env.sunColor);
    gl.uniform3fv(su.uZenith, env.skyZenith);
    gl.uniform3fv(su.uHorizon, env.skyHorizon);
    gl.uniform1f(su.uTime, this.time);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // floor
    gl.useProgram(this.progs.floor);
    this.setFloorUniforms(env, vp, lightVP, camera, sunDir);
    gl.uniform1f(this.u.floor.uMode, 0);
    gl.uniform1f(this.u.floor.uFloorSize, 110);
    gl.bindVertexArray(this.floorVao);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

    // opaque meshes
    gl.useProgram(this.progs.mesh);
    this.setCommonMeshUniforms(env, vp, lightVP, camera, sunDir);
    for (const name of MESH_GEOS) {
      const st = this.inst[name].main;
      if (st.count === 0) continue;
      this.uploadInstances(name, 'main');
      gl.bindVertexArray(st.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.geos[name].indexCount, gl.UNSIGNED_SHORT, 0, st.count);
    }

    // additive glow decals on platform tops
    if (env.decals && env.decals.length) {
      gl.useProgram(this.progs.floor);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2, -2);
      gl.uniform1f(this.u.floor.uMode, 1);
      const fu = this.u.floor;
      for (const d of env.decals) {
        gl.uniform1f(fu.uDecalY, d.y);
        gl.uniform2fv(fu.uDecalCenter, d.center);
        gl.uniform1f(fu.uDecalRadius, d.radius || 1);
        gl.uniform2fv(fu.uDecalHalf, d.half || [0, 0]);
        gl.uniform1f(fu.uDecalRot, d.rot || 0);
        if (d.half) {
          gl.bindVertexArray(this.floorVao);
          gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        } else {
          gl.bindVertexArray(this.discVao);
          gl.drawElements(gl.TRIANGLES, this.geos.disc.indexCount, gl.UNSIGNED_SHORT, 0);
        }
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }

    // glass pass
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.progs.mesh);
    this.setCommonMeshUniforms(env, vp, lightVP, camera, sunDir);
    for (const name of MESH_GEOS) {
      const st = this.inst[name].glass;
      if (st.count === 0) continue;
      this.uploadInstances(name, 'glass');
      gl.bindVertexArray(st.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.geos[name].indexCount, gl.UNSIGNED_SHORT, 0, st.count);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    // particles (additive billboards)
    const pst = this.particleStore;
    if (pst.count > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(this.progs.part);
      gl.uniformMatrix4fv(this.u.part.uViewProj, false, vp);
      gl.uniform3fv(this.u.part.uCamRight, camera.right);
      gl.uniform3fv(this.u.part.uCamUp, camera.up);
      gl.bindBuffer(gl.ARRAY_BUFFER, pst.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, pst.data.subarray(0, pst.count * PART_FLOATS), gl.DYNAMIC_DRAW);
      gl.bindVertexArray(this.particleVao);
      gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, pst.count);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
  }
}
