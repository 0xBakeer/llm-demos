// WebGL2 real-time renderer for The Skyward Marches.
// Zero dependencies, frustum culling, shadow map PCF, adaptive quality,
// 4 smooth-blended daylight moods, and layered translucent atmosphere.

import {
  SHADOW_VS, SHADOW_FS,
  VOXEL_VS, VOXEL_FS,
  SKY_VS, SKY_FS,
  CLOUD_SEA_VS, CLOUD_SEA_FS,
  CLOUD_VS, CLOUD_FS,
  WATERFALL_VS, WATERFALL_FS,
  FLAG_VS, FLAG_FS,
  SPRITE_VS, SPRITE_FS,
  BIRD_VS, BIRD_FS,
} from './shaders.js';
import {
  m4Create, m4Identity, m4Perspective, m4Ortho, m4LookAt, m4Multiply, m4TRS,
  extractFrustumPlanes, sphereInFrustum, v3Norm, lerp, clamp,
} from './math.js';
import { getMat } from './palette.js';
import { buildDragonAssets, DRAGON_SCALE } from './dragon.js';
import { buildCourierAssets, COURIER_GATES } from './course.js';

export const DAYLIGHT_PRESETS = [
  {
    id: 'morning',
    label: 'Morning',
    sunDir: v3Norm([0.66, 0.50, 0.56]),
    sunColor: [2.10, 1.62, 1.04],
    skyAmbient: [0.21, 0.36, 0.68],
    groundAmbient: [0.19, 0.20, 0.26],
    zenith: [0.045, 0.16, 0.54],
    midSky: [0.13, 0.36, 0.72],
    horizon: [0.84, 0.62, 0.38],
    abyss: [0.26, 0.38, 0.56],
    fogColor: [0.46, 0.58, 0.76],
    sunGlow: [1.35, 0.78, 0.34],
    cloudTint: [0.92, 0.87, 0.80],
    fogDensity: 0.00058,
    nightFactor: 0.0,
  },
  {
    id: 'noon',
    label: 'Noon',
    sunDir: v3Norm([0.38, 0.82, 0.42]),
    sunColor: [2.05, 1.92, 1.66],
    skyAmbient: [0.24, 0.44, 0.78],
    groundAmbient: [0.16, 0.22, 0.30],
    zenith: [0.032, 0.15, 0.62],
    midSky: [0.11, 0.42, 0.84],
    horizon: [0.60, 0.78, 0.94],
    abyss: [0.24, 0.42, 0.66],
    fogColor: [0.48, 0.66, 0.88],
    sunGlow: [1.05, 0.92, 0.70],
    cloudTint: [0.96, 0.97, 0.99],
    fogDensity: 0.00050,
    nightFactor: 0.0,
  },
  {
    id: 'dusk',
    label: 'Dusk',
    sunDir: v3Norm([0.84, 0.22, 0.50]),
    sunColor: [2.25, 0.84, 0.34],
    skyAmbient: [0.24, 0.24, 0.52],
    groundAmbient: [0.22, 0.17, 0.30],
    zenith: [0.028, 0.048, 0.20],
    midSky: [0.20, 0.13, 0.30],
    horizon: [0.95, 0.36, 0.16],
    abyss: [0.18, 0.13, 0.28],
    fogColor: [0.46, 0.26, 0.30],
    sunGlow: [1.65, 0.56, 0.18],
    cloudTint: [0.88, 0.48, 0.38],
    fogDensity: 0.00060,
    nightFactor: 0.42,
  },
  {
    id: 'night',
    label: 'Night',
    sunDir: v3Norm([-0.46, 0.62, -0.63]),
    sunColor: [0.68, 0.84, 1.32],
    skyAmbient: [0.14, 0.23, 0.48],
    groundAmbient: [0.11, 0.17, 0.34],
    zenith: [0.008, 0.018, 0.068],
    midSky: [0.022, 0.048, 0.15],
    horizon: [0.068, 0.12, 0.28],
    abyss: [0.028, 0.052, 0.13],
    fogColor: [0.052, 0.092, 0.21],
    sunGlow: [0.28, 0.44, 0.78],
    cloudTint: [0.18, 0.26, 0.44],
    fogDensity: 0.00056,
    nightFactor: 1.0,
  },
];

function lerpArr(a, b, t) {
  return a.map((v, i) => lerp(v, b[i], t));
}

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    console.error('Shader compile error:', info);
    throw new Error(info || 'Shader compile error');
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(p);
    console.error('Program link error:', info);
    throw new Error(info || 'Program link error');
  }
  const u = {};
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { prog: p, u };
}

function uploadVoxelMesh(gl, mesh) {
  if (!mesh || mesh.indexCount === 0) return null;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.SHORT, false, 0, 0);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.norm, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.BYTE, false, 0, 0);

  const colBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.col, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0);

  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return {
    vao,
    count: mesh.indexCount,
    type: mesh.useUint32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
  };
}

function invertMat4(out, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return null;
  det = 1.0 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

function normalMatFromMat4(out, m) {
  // Assumes uniform scale/orthogonal rotation (safe for TRS)
  out[0] = m[0]; out[1] = m[1]; out[2] = m[2];
  out[3] = m[4]; out[4] = m[5]; out[5] = m[6];
  out[6] = m[8]; out[7] = m[9]; out[8] = m[10];
  return out;
}

export class SkywardEngine {
  constructor(canvas, world, entities, clouds) {
    this.canvas = canvas;
    this.world = world;
    this.entities = entities;
    this.clouds = clouds;

    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is required for The Skyward Marches.');
    this.gl = gl;

    this.isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    // Detect software renderer to start with crisp yet responsive shadow resolution
    let isSoftware = false;
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        const r = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
        isSoftware = /swiftshader|llvmpipe|software/i.test(r);
      }
    } catch (_) { /* ignore */ }
    this.isSoftware = isSoftware;

    // Adaptive quality parameters
    this.dprCap = this.isMobile ? 1.5 : 2.0;
    this.dprScale = 1.0;
    this.shadowSize = this.isMobile || this.isSoftware ? 1024 : 2048;
    this.shadowsEnabled = true;
    this.frameTimeEMA = 16.6;
    this.frameCount = 0;

    // Programs
    this.progs = {
      shadow: createProgram(gl, SHADOW_VS, SHADOW_FS),
      voxel: createProgram(gl, VOXEL_VS, VOXEL_FS),
      sky: createProgram(gl, SKY_VS, SKY_FS),
      cloudSea: createProgram(gl, CLOUD_SEA_VS, CLOUD_SEA_FS),
      cloud: createProgram(gl, CLOUD_VS, CLOUD_FS),
      waterfall: createProgram(gl, WATERFALL_VS, WATERFALL_FS),
      flag: createProgram(gl, FLAG_VS, FLAG_FS),
      sprite: createProgram(gl, SPRITE_VS, SPRITE_FS),
      bird: createProgram(gl, BIRD_VS, BIRD_FS),
    };

    this.initShadowMap(this.shadowSize);
    this.initGeometry();

    // Daylight smooth transition state
    this.dayIndex = 0;
    this.activeLight = this.clonePreset(DAYLIGHT_PRESETS[0]);
    this.targetLight = this.clonePreset(DAYLIGHT_PRESETS[0]);

    // Reusable matrices
    this.proj = m4Create();
    this.view = m4Create();
    this.vp = m4Create();
    this.invVP = m4Create();
    this.lightView = m4Create();
    this.lightProj = m4Create();
    this.lightVP = m4Create();
    this.identity = m4Create();
    this.tmpModel = m4Create();
    this.tmpNorm = new Float32Array(9);
    this.idNorm = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

    // Global GL defaults
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    this.resize();
  }

  clonePreset(p) {
    return {
      id: p.id,
      label: p.label,
      sunDir: p.sunDir.slice(),
      sunColor: p.sunColor.slice(),
      skyAmbient: p.skyAmbient.slice(),
      groundAmbient: p.groundAmbient.slice(),
      zenith: p.zenith.slice(),
      midSky: p.midSky.slice(),
      horizon: p.horizon.slice(),
      abyss: p.abyss.slice(),
      fogColor: p.fogColor.slice(),
      sunGlow: p.sunGlow.slice(),
      cloudTint: p.cloudTint.slice(),
      fogDensity: p.fogDensity,
      nightFactor: p.nightFactor,
    };
  }

  setDaylight(index) {
    this.dayIndex = ((index % DAYLIGHT_PRESETS.length) + DAYLIGHT_PRESETS.length) % DAYLIGHT_PRESETS.length;
    this.targetLight = this.clonePreset(DAYLIGHT_PRESETS[this.dayIndex]);
    return this.targetLight;
  }

  cycleDaylight() {
    return this.setDaylight(this.dayIndex + 1);
  }

  initShadowMap(size) {
    const gl = this.gl;
    if (this.shadowFBO) {
      gl.deleteFramebuffer(this.shadowFBO);
      gl.deleteTexture(this.shadowTex);
    }
    this.shadowSize = size;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.shadowTex = tex;
    this.shadowFBO = fbo;
  }

  initGeometry() {
    const gl = this.gl;

    // 1. Static archipelago islands
    this.islandGPU = this.world.islands.map((isl) => ({
      ...isl,
      opaqueGPU: uploadVoxelMesh(gl, isl.opaque),
      waterGPU: uploadVoxelMesh(gl, isl.water),
    }));

    // 2. Dynamic vessel & prop voxel meshes (upload each unique mesh once)
    const meshCache = new Map();
    const getGPU = (m) => {
      if (!meshCache.has(m)) meshCache.set(m, uploadVoxelMesh(gl, m));
      return meshCache.get(m);
    };
    this.vesselGPU = this.entities.vessels.map((v) => ({
      ...v,
      gpu: getGPU(v.mesh),
    }));
    this.windmillGPU = getGPU(this.entities.windmillMesh);
    this.skyheartCoreGPU = getGPU(this.entities.skyheartCore);
    this.ringLargeGPU = getGPU(this.entities.ringLarge);
    this.ringMedGPU = getGPU(this.entities.ringMed);
    this.ringObsGPU = getGPU(this.entities.ringObs);

    // 2b. Articulated Sky Dragon meshes (shared hierarchical parts, rendered only while riding!)
    const dr = buildDragonAssets();
    this.dragonParts = {
      torso: { gpu: uploadVoxelMesh(gl, dr.torso.mesh), origin: dr.torso.origin },
      headNeck: { gpu: uploadVoxelMesh(gl, dr.headNeck.mesh), origin: dr.headNeck.origin },
      wingInnerL: { gpu: uploadVoxelMesh(gl, dr.wingInnerL.mesh), origin: dr.wingInnerL.origin, elbow: dr.wingInnerL.elbowOffset },
      wingInnerR: { gpu: uploadVoxelMesh(gl, dr.wingInnerR.mesh), origin: dr.wingInnerR.origin, elbow: dr.wingInnerR.elbowOffset },
      wingOuterL: { gpu: uploadVoxelMesh(gl, dr.wingOuterL.mesh), origin: dr.wingOuterL.origin },
      wingOuterR: { gpu: uploadVoxelMesh(gl, dr.wingOuterR.mesh), origin: dr.wingOuterR.origin },
      tailSeg: { gpu: uploadVoxelMesh(gl, dr.tailSeg.mesh), origin: dr.tailSeg.origin, end: dr.tailSeg.endOffset },
      tailTip: { gpu: uploadVoxelMesh(gl, dr.tailTip.mesh), origin: dr.tailTip.origin },
    };

    // 2c. Optional Dragon Courier Run hoops & colored voxel streamers
    const cr = buildCourierAssets();
    this.courierAssets = {
      hoop: uploadVoxelMesh(gl, cr.hoop),
      hoopOrigin: cr.hoopOrigin,
      cubes: cr.cubes.map((m) => uploadVoxelMesh(gl, m)),
      cubeOrigin: cr.cubeOrigin,
    };

    // 3. Fullscreen sky VAO
    this.skyVAO = gl.createVertexArray();

    // 4. Lower billowing Cloud Sea plane grid
    {
      const N = 40;
      const span = 3800;
      const verts = [];
      const idx = [];
      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) {
          verts.push((i / N - 0.5) * span, (j / N - 0.5) * span);
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = j * (N + 1) + i;
          const b = a + 1;
          const c = a + N + 1;
          const d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.cloudSeaGPU = { vao, count: idx.length };
    }

    // 5. Sculpted voxel cumulus cloud layers
    const uploadCloud = (layer) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const pb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pb);
      gl.bufferData(gl.ARRAY_BUFFER, layer.pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      const nb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nb);
      gl.bufferData(gl.ARRAY_BUFFER, layer.norm, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      const cb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cb);
      gl.bufferData(gl.ARRAY_BUFFER, layer.col, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      return { vao, count: layer.count, speed: layer.speed };
    };
    this.cloudLayers = [uploadCloud(this.clouds.layerA), uploadCloud(this.clouds.layerB)];

    // 6. Animated cascading Waterfall ribbons
    {
      const pos = [], uv = [];
      for (const wf of this.world.waterfalls) {
        const hw = wf.width * 0.5;
        const [x, y, z] = wf.pos;
        const h = wf.height;
        const nx = wf.normal[0], nz = wf.normal[1];
        const rx = -nz, rz = nx;
        const ax = x - rx * hw, az = z - rz * hw;
        const bx = x + rx * hw, bz = z + rz * hw;
        // Double-layered curtain slightly staggered for juicy depth
        for (const off of [0.0, 0.55]) {
          const ox = nx * off, oz = nz * off;
          const x0 = ax + ox, z0 = az + oz;
          const x1 = bx + ox, z1 = bz + oz;
          const yBot = y - h;
          pos.push(
            x0, yBot, z0, x1, yBot, z1, x1, y, z1,
            x0, yBot, z0, x1, y, z1, x0, y, z0
          );
          uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
        }
      }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const pb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      const ub = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ub);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this.waterfallGPU = { vao, count: pos.length / 3 };
    }

    // 7. Instanced waving castle banners & pennants
    {
      const segs = 6;
      const qv = [];
      for (let i = 0; i < segs; i++) {
        const u0 = i / segs, u1 = (i + 1) / segs;
        qv.push(
          u0, -0.5, 0, u1, -0.5, 0, u1, 0.5, 0,
          u0, -0.5, 0, u1, 0.5, 0, u0, 0.5, 0
        );
      }
      const anchors = [], colors = [], metas = [];
      for (const fl of this.world.flags) {
        const mc = getMat(fl.color);
        anchors.push(fl.pos[0], fl.pos[1], fl.pos[2]);
        colors.push(mc[0] / 255, mc[1] / 255, mc[2] / 255);
        metas.push(fl.size, fl.phase);
      }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const qb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, qb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(qv), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const ab = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ab);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(anchors), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(1, 1);

      const cb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(2, 1);

      const mb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(metas), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(3, 1);

      gl.bindVertexArray(null);
      this.flagGPU = { vao, vertCount: qv.length / 3, instCount: this.world.flags.length };
    }

    // 8. Instanced flapping voxel birds
    {
      const wingVerts = new Float32Array([
        // Left wing
        0.5, 0, 0, -0.6, 0, 0, -0.3, 0, -1.7,
        // Right wing
        0.5, 0, 0, -0.3, 0, 1.7, -0.6, 0, 0,
      ]);
      const n = this.entities.birds.length;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const wb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, wb);
      gl.bufferData(gl.ARRAY_BUFFER, wingVerts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      this.birdPosData = new Float32Array(n * 3);
      this.birdYFData = new Float32Array(n * 2);
      const scaleData = new Float32Array(n);
      for (let i = 0; i < n; i++) scaleData[i] = this.entities.birds[i].scale;

      this.birdPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.birdPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.birdPosData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(1, 1);

      this.birdYFBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.birdYFBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.birdYFData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(2, 1);

      const sb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, sb);
      gl.bufferData(gl.ARRAY_BUFFER, scaleData, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(3, 1);

      gl.bindVertexArray(null);
      this.birdGPU = { vao, count: n };
    }

    // 9. Soft radial sprite billboard buffer (mist, steam, petals, fireflies, motes, halos)
    {
      const maxSprites = 640;
      const corner = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const cb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cb);
      gl.bufferData(gl.ARRAY_BUFFER, corner, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      this.sprCenter = new Float32Array(maxSprites * 3);
      this.sprCol = new Float32Array(maxSprites * 4);
      this.sprSize = new Float32Array(maxSprites);

      this.sprCenterBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sprCenterBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.sprCenter, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(1, 1);

      this.sprColBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sprColBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.sprCol, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(2, 1);

      this.sprSizeBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sprSizeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.sprSize, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(3, 1);

      gl.bindVertexArray(null);
      this.spriteGPU = { vao, max: maxSprites };
    }
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap) * this.dprScale;
    const pw = Math.max(1, Math.round(w * dpr));
    const ph = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.width = pw;
    this.height = ph;
    this.aspect = w / h;
  }

  adaptQuality(dtMs) {
    this.frameCount++;
    if (this.frameCount < 20 || this.isSoftware) return;
    this.frameTimeEMA = this.frameTimeEMA * 0.92 + dtMs * 0.08;
    if (this.frameTimeEMA > 42 && this.dprScale > 0.72) {
      this.dprScale = Math.max(0.7, this.dprScale - 0.1);
      this.resize();
      if (this.shadowSize > 1024) this.initShadowMap(1024);
    } else if (this.frameTimeEMA < 14 && this.dprScale < 1.0) {
      this.dprScale = Math.min(1.0, this.dprScale + 0.05);
      this.resize();
    }
  }

  updateLighting(dt) {
    const t = Math.min(1, dt * 2.2);
    const a = this.activeLight;
    const b = this.targetLight;
    a.sunDir = v3Norm(lerpArr(a.sunDir, b.sunDir, t));
    a.sunColor = lerpArr(a.sunColor, b.sunColor, t);
    a.skyAmbient = lerpArr(a.skyAmbient, b.skyAmbient, t);
    a.groundAmbient = lerpArr(a.groundAmbient, b.groundAmbient, t);
    a.zenith = lerpArr(a.zenith, b.zenith, t);
    a.midSky = lerpArr(a.midSky, b.midSky, t);
    a.horizon = lerpArr(a.horizon, b.horizon, t);
    a.abyss = lerpArr(a.abyss, b.abyss, t);
    a.fogColor = lerpArr(a.fogColor, b.fogColor, t);
    a.sunGlow = lerpArr(a.sunGlow, b.sunGlow, t);
    a.cloudTint = lerpArr(a.cloudTint, b.cloudTint, t);
    a.fogDensity = lerp(a.fogDensity, b.fogDensity, t);
    a.nightFactor = lerp(a.nightFactor, b.nightFactor, t);
  }

  setCommonAtmosUniforms(u, camPos, lt, time) {
    if (u.uVP) glSetM4(this.gl, u.uVP, this.vp);
    if (u.uCamPos) this.gl.uniform3fv(u.uCamPos, camPos);
    if (u.uSunDir) this.gl.uniform3fv(u.uSunDir, lt.sunDir);
    if (u.uSunColor) this.gl.uniform3fv(u.uSunColor, lt.sunColor);
    if (u.uSkyAmbient) this.gl.uniform3fv(u.uSkyAmbient, lt.skyAmbient);
    if (u.uGroundAmbient) this.gl.uniform3fv(u.uGroundAmbient, lt.groundAmbient);
    if (u.uFogColor) this.gl.uniform3fv(u.uFogColor, lt.fogColor);
    if (u.uSunGlowColor) this.gl.uniform3fv(u.uSunGlowColor, lt.sunGlow);
    if (u.uCloudTint) this.gl.uniform3fv(u.uCloudTint, lt.cloudTint);
    if (u.uFogDensity) this.gl.uniform1f(u.uFogDensity, lt.fogDensity);
    if (u.uNightFactor) this.gl.uniform1f(u.uNightFactor, lt.nightFactor);
    if (u.uTime) this.gl.uniform1f(u.uTime, time);
  }

  render(camera, time, dt) {
    const gl = this.gl;
    this.updateLighting(dt);
    const lt = this.activeLight;

    // Camera matrices (gently widen FOV on portrait mobile viewports so castle + viaduct fit!)
    const fovScale = this.aspect < 1.0 ? Math.min(1.42, 1.0 / Math.max(0.7, this.aspect)) : 1.0;
    m4Perspective(this.proj, (camera.fov * fovScale * Math.PI) / 180, this.aspect, 1.0, 3200.0);
    m4LookAt(this.view, camera.pos, camera.target, [0, 1, 0]);
    m4Multiply(this.vp, this.proj, this.view);
    invertMat4(this.invVP, this.vp);
    const frustum = extractFrustumPlanes(this.vp);

    // Camera basis for billboard sprites
    const camRight = [this.view[0], this.view[4], this.view[8]];
    const camUp = [this.view[1], this.view[5], this.view[9]];

    // Compute dynamic vessels once per frame
    const vesselStates = this.vesselGPU.map((v) => ({
      v,
      xf: this.entities.getVesselTransform(v, time),
    }));

    // Shadow map centered on active hero/target neighborhood (texel-snapped!)
    const focusX = clamp(camera.target[0], -260, 260);
    const focusY = clamp(camera.target[1], -60, 80);
    const focusZ = clamp(camera.target[2], -260, 260);
    const shadowHalf = 195;
    const lightEye = [
      focusX + lt.sunDir[0] * 320,
      focusY + lt.sunDir[1] * 320,
      focusZ + lt.sunDir[2] * 320,
    ];
    m4LookAt(this.lightView, lightEye, [focusX, focusY, focusZ], [0, 1, 0]);
    m4Ortho(this.lightProj, -shadowHalf, shadowHalf, -shadowHalf, shadowHalf, 40, 720);
    m4Multiply(this.lightVP, this.lightProj, this.lightView);

    // -------------------------------------------------------------------------
    // PASS 1: Directional Shadow Map Depth Pass
    // -------------------------------------------------------------------------
    if (this.shadowsEnabled) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      // Slight polygon offset avoids shadow acne without detaching shadows
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.8, 2.5);

      const sp = this.progs.shadow;
      gl.useProgram(sp.prog);
      gl.uniformMatrix4fv(sp.u.uLightVP, false, this.lightVP);

      for (const isl of this.islandGPU) {
        if (!isl.shadowCaster || !isl.opaqueGPU) continue;
        gl.uniformMatrix4fv(sp.u.uModel, false, this.identity);
        gl.uniform3fv(sp.u.uOrigin, isl.origin);
        gl.uniform1f(sp.u.uScale, isl.scale);
        gl.bindVertexArray(isl.opaqueGPU.vao);
        gl.drawElements(gl.TRIANGLES, isl.opaqueGPU.count, isl.opaqueGPU.type, 0);
      }

      // Hero airships cast crisp floating shadows over terraces & viaduct!
      for (let i = 0; i < Math.min(4, vesselStates.length); i++) {
        const { v, xf } = vesselStates[i];
        m4TRS(this.tmpModel, xf.pos, xf.yaw, xf.pitch, xf.roll, v.scale);
        gl.uniformMatrix4fv(sp.u.uModel, false, this.tmpModel);
        if (i < 2) {
          gl.uniform3f(sp.u.uOrigin, -12.5, -7.0, -5.0);
          gl.uniform1f(sp.u.uScale, 0.50);
        } else {
          gl.uniform3f(sp.u.uOrigin, -10.08, -5.76, -5.04);
          gl.uniform1f(sp.u.uScale, 0.72);
        }
        gl.bindVertexArray(v.gpu.vao);
        gl.drawElements(gl.TRIANGLES, v.gpu.count, v.gpu.type, 0);
      }

      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // -------------------------------------------------------------------------
    // PASS 2: Fullscreen Sky Dome
    // -------------------------------------------------------------------------
    gl.viewport(0, 0, this.width, this.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    {
      const sk = this.progs.sky;
      gl.useProgram(sk.prog);
      gl.uniformMatrix4fv(sk.u.uInvVP, false, this.invVP);
      gl.uniform3fv(sk.u.uSunDir, lt.sunDir);
      gl.uniform3fv(sk.u.uZenithColor, lt.zenith);
      gl.uniform3fv(sk.u.uMidSkyColor, lt.midSky);
      gl.uniform3fv(sk.u.uHorizonColor, lt.horizon);
      gl.uniform3fv(sk.u.uAbyssColor, lt.abyss);
      gl.uniform3fv(sk.u.uSunGlowColor, lt.sunGlow);
      gl.uniform1f(sk.u.uTime, time);
      gl.uniform1f(sk.u.uNightFactor, lt.nightFactor);
      gl.bindVertexArray(this.skyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // -------------------------------------------------------------------------
    // PASS 3: Deep Rolling Cloud Sea Ocean (opaque golden-topped cumulus floor)
    // -------------------------------------------------------------------------
    {
      const cs = this.progs.cloudSea;
      gl.useProgram(cs.prog);
      this.setCommonAtmosUniforms(cs.u, camera.pos, lt, time);
      const ox = Math.floor(camera.pos[0] / 120) * 120;
      const oz = Math.floor(camera.pos[2] / 120) * 120;
      gl.uniform2f(cs.u.uOffset, ox, oz);
      gl.uniform1f(cs.u.uLayerY, -176.0);
      gl.uniform1f(cs.u.uLayerSeed, 0.0);
      gl.uniform1f(cs.u.uLayerCut, 0.0);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.cloudSeaGPU.vao);
      gl.drawElements(gl.TRIANGLES, this.cloudSeaGPU.count, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.CULL_FACE);
    }

    // -------------------------------------------------------------------------
    // PASS 4: Opaque Voxel Islands, Kingdoms, Ships, Windmills, Orrery & Armillary
    // -------------------------------------------------------------------------
    const vp = this.progs.voxel;
    gl.useProgram(vp.prog);
    this.setCommonAtmosUniforms(vp.u, camera.pos, lt, time);
    gl.uniformMatrix4fv(vp.u.uLightVP, false, this.lightVP);
    gl.uniform2f(vp.u.uShadowTexel, 1 / this.shadowSize, 1 / this.shadowSize);
    gl.uniform1f(vp.u.uShadowsEnabled, this.shadowsEnabled ? 1.0 : 0.0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(vp.u.uShadowMap, 0);

    let drawnIslands = 0;
    for (const isl of this.islandGPU) {
      if (!isl.opaqueGPU) continue;
      if (!sphereInFrustum(frustum, isl.center[0], isl.center[1], isl.center[2], isl.radius * 1.15)) {
        continue;
      }
      gl.uniformMatrix4fv(vp.u.uModel, false, this.identity);
      gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.idNorm);
      gl.uniform3fv(vp.u.uOrigin, isl.origin);
      gl.uniform1f(vp.u.uScale, isl.scale);
      gl.bindVertexArray(isl.opaqueGPU.vao);
      gl.drawElements(gl.TRIANGLES, isl.opaqueGPU.count, isl.opaqueGPU.type, 0);
      drawnIslands++;
    }

    // Dynamic fleet of flying vessels (origin offsets match build*Mesh in entities.js)
    for (const { v, xf } of vesselStates) {
      if (!sphereInFrustum(frustum, xf.pos[0], xf.pos[1], xf.pos[2], 32)) continue;
      m4TRS(this.tmpModel, xf.pos, xf.yaw, xf.pitch, xf.roll, v.scale);
      normalMatFromMat4(this.tmpNorm, this.tmpModel);
      gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
      gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
      const isImp = v.mesh === this.entities.vessels[0].mesh || v.mesh === this.entities.vessels[1].mesh;
      const isSkiff = v.name.startsWith('Skiff') || v.name.startsWith('Abyssal');
      if (isImp) {
        gl.uniform3f(vp.u.uOrigin, -12.5, -7.0, -5.0);
        gl.uniform1f(vp.u.uScale, 0.50);
      } else if (isSkiff) {
        gl.uniform3f(vp.u.uOrigin, -5.58, -2.48, -3.72);
        gl.uniform1f(vp.u.uScale, 0.62);
      } else {
        gl.uniform3f(vp.u.uOrigin, -10.08, -5.76, -5.04);
        gl.uniform1f(vp.u.uScale, 0.72);
      }
      gl.bindVertexArray(v.gpu.vao);
      gl.drawElements(gl.TRIANGLES, v.gpu.count, v.gpu.type, 0);
    }

    // Animated spinning windmill sails
    gl.bindVertexArray(this.windmillGPU.vao);
    for (const wm of this.world.windmills) {
      if (!sphereInFrustum(frustum, wm.pos[0], wm.pos[1], wm.pos[2], wm.radius * 1.5)) continue;
      const yaw = Math.atan2(wm.dir[0], wm.dir[1]);
      const sc = wm.radius / 9.9;
      m4TRS(this.tmpModel, wm.pos, yaw, 0, time * wm.speed, sc);
      normalMatFromMat4(this.tmpNorm, this.tmpModel);
      gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
      gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
      gl.uniform3f(vp.u.uOrigin, -11.7, -11.7, -0.9);
      gl.uniform1f(vp.u.uScale, 0.9);
      gl.drawElements(gl.TRIANGLES, this.windmillGPU.count, this.windmillGPU.type, 0);
    }

    // Hidden Discovery: Radiant rotating SKYHEART Astral Orrery beneath Highspire!
    {
      const hc = this.world.skyheartCenter;
      if (sphereInFrustum(frustum, hc[0], hc[1], hc[2], 32)) {
        const hover = [hc[0], hc[1] + Math.sin(time * 0.9) * 1.6, hc[2]];
        // Core octahedral crystal
        m4TRS(this.tmpModel, hover, time * 0.65, 0.15 * Math.sin(time * 0.5), 0.12, 1.0);
        normalMatFromMat4(this.tmpNorm, this.tmpModel);
        gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
        gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
        gl.uniform3f(vp.u.uOrigin, -7.65, -9.35, -7.65);
        gl.uniform1f(vp.u.uScale, 0.85);
        gl.bindVertexArray(this.skyheartCoreGPU.vao);
        gl.drawElements(gl.TRIANGLES, this.skyheartCoreGPU.count, this.skyheartCoreGPU.type, 0);

        // Outer rotating golden gimbal ring
        m4TRS(this.tmpModel, hover, time * 0.35, time * 0.24, 0.4, 1.05);
        normalMatFromMat4(this.tmpNorm, this.tmpModel);
        gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
        gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
        gl.uniform3f(vp.u.uOrigin, -11.4, -1.7, -11.4);
        gl.uniform1f(vp.u.uScale, 0.85);
        gl.bindVertexArray(this.ringLargeGPU.vao);
        gl.drawElements(gl.TRIANGLES, this.ringLargeGPU.count, this.ringLargeGPU.type, 0);

        // Inner counter-rotating brass ring
        m4TRS(this.tmpModel, hover, -time * 0.52, 0.65 + time * 0.3, -0.35, 1.05);
        normalMatFromMat4(this.tmpNorm, this.tmpModel);
        gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
        gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
        gl.uniform3f(vp.u.uOrigin, -8.5, -1.7, -8.5);
        gl.uniform1f(vp.u.uScale, 0.85);
        gl.bindVertexArray(this.ringMedGPU.vao);
        gl.drawElements(gl.TRIANGLES, this.ringMedGPU.count, this.ringMedGPU.type, 0);
      }
    }

    // Ruined Observatory (Aetherwatch) giant rotating brass armillary sphere!
    {
      const oc = this.world.observatoryCenter;
      if (sphereInFrustum(frustum, oc[0], oc[1], oc[2], 24)) {
        m4TRS(this.tmpModel, oc, time * 0.28, 0.55, time * 0.19, 1.0);
        normalMatFromMat4(this.tmpNorm, this.tmpModel);
        gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
        gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
        gl.uniform3f(vp.u.uOrigin, -9.35, -1.7, -9.35);
        gl.uniform1f(vp.u.uScale, 0.85);
        gl.bindVertexArray(this.ringObsGPU.vao);
        gl.drawElements(gl.TRIANGLES, this.ringObsGPU.count, this.ringObsGPU.type, 0);

        m4TRS(this.tmpModel, oc, -time * 0.42, -0.65, 0.35, 0.72);
        normalMatFromMat4(this.tmpNorm, this.tmpModel);
        gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
        gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
        gl.drawElements(gl.TRIANGLES, this.ringObsGPU.count, this.ringObsGPU.type, 0);
      }
    }

    // Optional Rideable Sky Dragon (rendered only while riding — keeps opening shot intact!)
    if (camera.dragon && camera.dragon.active) {
      this.renderDragon(vp, camera.dragon, time);
    }

    // Optional Dragon Courier Run luminous gold hoops & spinning colored voxel streamers!
    if (camera.course && camera.course.active) {
      this.renderCourierRun(vp, camera.course, time);
    }

    // -------------------------------------------------------------------------
    // PASS 5: Fluttering Banners/Flags & Soaring Flapping Birds
    // -------------------------------------------------------------------------
    gl.disable(gl.CULL_FACE);
    {
      const fp = this.progs.flag;
      gl.useProgram(fp.prog);
      gl.uniformMatrix4fv(fp.u.uVP, false, this.vp);
      gl.uniform1f(fp.u.uTime, time);
      gl.uniform3fv(fp.u.uSunColor, lt.sunColor);
      gl.uniform3fv(fp.u.uSkyAmbient, lt.skyAmbient);
      gl.bindVertexArray(this.flagGPU.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.flagGPU.vertCount, this.flagGPU.instCount);
    }
    {
      const birds = this.entities.birds;
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const ang = b.phase + time * b.speed;
        this.birdPosData[i * 3 + 0] = b.cx + Math.cos(ang) * b.r;
        this.birdPosData[i * 3 + 1] = b.cy + Math.sin(ang * 2.0 + b.phase) * 2.4;
        this.birdPosData[i * 3 + 2] = b.cz + Math.sin(ang) * b.r;
        // Tangent heading yaw
        this.birdYFData[i * 2 + 0] = b.speed > 0 ? -ang - Math.PI * 0.5 : -ang + Math.PI * 0.5;
        this.birdYFData[i * 2 + 1] = time * b.flapSpeed + b.phase * 3.0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.birdPosBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.birdPosData);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.birdYFBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.birdYFData);

      const bp = this.progs.bird;
      gl.useProgram(bp.prog);
      gl.uniformMatrix4fv(bp.u.uVP, false, this.vp);
      gl.uniform3fv(bp.u.uSunColor, lt.sunColor);
      gl.bindVertexArray(this.birdGPU.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.birdGPU.count);
    }
    gl.enable(gl.CULL_FACE);

    // -------------------------------------------------------------------------
    // PASS 6: Translucent Water, Waterfalls, Drifting Voxel Clouds & Soft Sprites
    // -------------------------------------------------------------------------
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    // Translucent island pools & rivers
    gl.useProgram(vp.prog);
    for (const isl of this.islandGPU) {
      if (!isl.waterGPU) continue;
      if (!sphereInFrustum(frustum, isl.center[0], isl.center[1], isl.center[2], isl.radius * 1.15)) {
        continue;
      }
      gl.uniformMatrix4fv(vp.u.uModel, false, this.identity);
      gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.idNorm);
      gl.uniform3fv(vp.u.uOrigin, isl.origin);
      gl.uniform1f(vp.u.uScale, isl.scale);
      gl.bindVertexArray(isl.waterGPU.vao);
      gl.drawElements(gl.TRIANGLES, isl.waterGPU.count, isl.waterGPU.type, 0);
    }

    // Animated plunging waterfalls dissolving into the clouds
    gl.disable(gl.CULL_FACE);
    {
      const wf = this.progs.waterfall;
      gl.useProgram(wf.prog);
      this.setCommonAtmosUniforms(wf.u, camera.pos, lt, time);
      gl.bindVertexArray(this.waterfallGPU.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.waterfallGPU.count);
    }
    gl.enable(gl.CULL_FACE);

    // Upper parallax gapped cumulus cloud sea (spires poke straight through & diveable gaps!)
    {
      const cs = this.progs.cloudSea;
      gl.useProgram(cs.prog);
      this.setCommonAtmosUniforms(cs.u, camera.pos, lt, time);
      const ox = Math.floor(camera.pos[0] / 120) * 120;
      const oz = Math.floor(camera.pos[2] / 120) * 120;
      gl.uniform2f(cs.u.uOffset, ox, oz);
      gl.uniform1f(cs.u.uLayerY, -124.0);
      gl.uniform1f(cs.u.uLayerSeed, 1.35);
      gl.uniform1f(cs.u.uLayerCut, 0.44);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.cloudSeaGPU.vao);
      gl.drawElements(gl.TRIANGLES, this.cloudSeaGPU.count, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.CULL_FACE);
    }

    // Drifting sculpted cumulus cloud banks (gentle wind ping-pong — zero wrap stretching!)
    {
      const cl = this.progs.cloud;
      gl.useProgram(cl.prog);
      this.setCommonAtmosUniforms(cl.u, camera.pos, lt, time);
      for (let i = 0; i < this.cloudLayers.length; i++) {
        const layer = this.cloudLayers[i];
        const sx = Math.sin(time * (0.015 + i * 0.006)) * 68 + i * 10;
        const sz = Math.cos(time * (0.012 + i * 0.004)) * 34;
        gl.uniform3f(cl.u.uShift, sx, 0, sz);
        gl.bindVertexArray(layer.vao);
        gl.drawArrays(gl.TRIANGLES, 0, layer.count);
      }
    }

    // Soft alpha-blended mist plumes, foundry steam & blossom petals
    let sIdx = 0;
    const pushSprite = (x, y, z, r, g, b, a, size) => {
      if (sIdx >= this.spriteGPU.max) return;
      this.sprCenter[sIdx * 3 + 0] = x;
      this.sprCenter[sIdx * 3 + 1] = y;
      this.sprCenter[sIdx * 3 + 2] = z;
      this.sprCol[sIdx * 4 + 0] = r;
      this.sprCol[sIdx * 4 + 1] = g;
      this.sprCol[sIdx * 4 + 2] = b;
      this.sprCol[sIdx * 4 + 3] = a;
      this.sprSize[sIdx] = size;
      sIdx++;
    };
    for (const pt of this.entities.particles) {
      if (pt.kind === 'mote' || pt.kind === 'firefly') continue; // drawn additive right below
      const u = (time * pt.speed + pt.phase) % 1;
      if (pt.kind === 'mist') {
        const alpha = Math.sin(u * Math.PI) * 0.62;
        const warmLift = lt.nightFactor > 0.5 ? 0.55 : 1.0;
        pushSprite(
          pt.ox + Math.sin(time * 0.45 + pt.phase * 10) * 8,
          pt.oy + u * 34,
          pt.oz + Math.cos(time * 0.35 + pt.phase * 7) * 7,
          Math.min(1.0, pt.col[0] * warmLift + lt.cloudTint[0] * 0.28),
          Math.min(1.0, pt.col[1] * warmLift + lt.cloudTint[1] * 0.25),
          Math.min(1.0, pt.col[2] * warmLift + lt.cloudTint[2] * 0.22),
          alpha, pt.size * (0.72 + u * 0.92)
        );
      } else if (pt.kind === 'smoke') {
        const alpha = Math.sin(u * Math.PI) * 0.32;
        pushSprite(
          pt.ox + u * 44,
          pt.oy + u * 52,
          pt.oz + Math.sin(u * 4 + pt.phase * 8) * 10,
          pt.col[0] * lt.sunColor[0], pt.col[1] * lt.sunColor[1], pt.col[2] * lt.sunColor[2],
          alpha, pt.size * (0.65 + u * 1.4)
        );
      } else if (pt.kind === 'petal') {
        const alpha = Math.sin(u * Math.PI) * 0.88;
        pushSprite(
          pt.ox + Math.sin(time * 0.7 + pt.phase * 18) * 12 + u * 18,
          pt.oy - u * 26,
          pt.oz + Math.cos(time * 0.6 + pt.phase * 12) * 10,
          pt.col[0], pt.col[1], pt.col[2],
          alpha, pt.size
        );
      }
    }
    const drawSprites = (count, additive) => {
      if (count === 0) return;
      if (additive) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sprCenterBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sprCenter.subarray(0, count * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sprColBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sprCol.subarray(0, count * 4));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sprSizeBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sprSize.subarray(0, count));
      const sp = this.progs.sprite;
      gl.useProgram(sp.prog);
      gl.uniformMatrix4fv(sp.u.uVP, false, this.vp);
      gl.uniform3fv(sp.u.uCamRight, camRight);
      gl.uniform3fv(sp.u.uCamUp, camUp);
      gl.bindVertexArray(this.spriteGPU.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    };
    drawSprites(sIdx, false);

    // Additive radiant beacon halos + rising Skyheart sanctuary motes!
    sIdx = 0;
    for (const bc of this.world.beacons) {
      if (bc.nightOnly && lt.nightFactor < 0.25) continue;
      const strength = bc.nightOnly ? lt.nightFactor * 0.48 : (0.16 + 0.38 * lt.nightFactor);
      const pulse = 0.92 + 0.1 * Math.sin(time * 2.2 + bc.pos[0] * 0.1);
      pushSprite(bc.pos[0], bc.pos[1], bc.pos[2], bc.color[0], bc.color[1], bc.color[2], strength, bc.size * pulse * 0.85);
    }
    for (const pt of this.entities.particles) {
      if (pt.kind === 'mote') {
        const u = (time * pt.speed + pt.phase) % 1;
        const alpha = Math.sin(u * Math.PI) * (0.36 + 0.38 * lt.nightFactor);
        pushSprite(
          pt.ox + Math.sin(time * 0.5 + pt.phase * 14) * 5,
          pt.oy + u * 64,
          pt.oz + Math.cos(time * 0.45 + pt.phase * 9) * 5,
          pt.col[0], pt.col[1], pt.col[2],
          alpha, pt.size * 0.82 * (0.85 + 0.25 * Math.sin(time * 3 + pt.phase * 20))
        );
      } else if (pt.kind === 'firefly') {
        const blink = 0.35 + 0.65 * Math.pow(Math.sin(time * pt.speed + pt.phase * 25.0) * 0.5 + 0.5, 2.0);
        const alpha = blink * (0.62 + 0.34 * lt.nightFactor);
        pushSprite(
          pt.ox + Math.sin(time * 0.42 + pt.phase * 16.0) * 4.5,
          pt.oy + Math.cos(time * 0.36 + pt.phase * 11.0) * 3.8,
          pt.oz + Math.sin(time * 0.31 + pt.phase * 21.0) * 4.5,
          pt.col[0], pt.col[1], pt.col[2],
          alpha, pt.size * (0.8 + blink * 0.6)
        );
      }
    }
    // Air-stream boost & wingtip wake trails from the Sky Dragon!
    if (camera.dragon && camera.dragon.active) {
      for (const w of camera.dragon.wake) {
        const lifeT = w.age / w.life;
        const a = (1 - lifeT) * (1 - lifeT) * w.alpha;
        pushSprite(w.x, w.y, w.z, w.col[0], w.col[1], w.col[2], a, w.size * (1.0 + lifeT * 1.4));
      }
    }
    // Luminous glow halo inside active Courier Run next gold hoop!
    if (camera.course && camera.course.active && !camera.course.finished) {
      const g = COURIER_GATES[camera.course.index];
      if (g) {
        const pulse = 0.92 + 0.12 * Math.sin(time * 4.5);
        pushSprite(g.pos[0], g.pos[1], g.pos[2], 1.0, 0.85, 0.34, 0.32, 18.0 * pulse);
      }
    }
    drawSprites(sIdx, true);

    gl.depthMask(true);
    gl.disable(gl.BLEND);

    this.lastStats = {
      drawnIslands,
      totalIslands: this.islandGPU.length,
      daylight: lt.id,
      dpr: this.dprScale,
      shadowSize: this.shadowSize,
    };
  }

  renderDragon(vp, dr, time) {
    const gl = this.gl;
    const parts = this.dragonParts;
    const drawPart = (part, modelMat) => {
      normalMatFromMat4(this.tmpNorm, modelMat);
      gl.uniformMatrix4fv(vp.u.uModel, false, modelMat);
      gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
      gl.uniform3fv(vp.u.uOrigin, part.origin);
      gl.uniform1f(vp.u.uScale, DRAGON_SCALE);
      gl.bindVertexArray(part.gpu.vao);
      gl.drawElements(gl.TRIANGLES, part.gpu.count, part.gpu.type, 0);
    };

    // Root body matrix: -dr.yaw matches camera fwd (+sin(yaw), +sin(pitch), -cos(yaw))
    const bodyMat = m4Create();
    const bob = Math.sin(dr.wingPhase - 0.5) * 0.38 * dr.wingBeatAmp;
    m4TRS(bodyMat, [dr.pos[0], dr.pos[1] + bob, dr.pos[2]], -dr.yaw, dr.pitch, dr.bank, 1.0);
    drawPart(parts.torso, bodyMat);

    const localM = m4Create();
    const worldM = m4Create();

    // Head & Neck (turns gently ahead into steering)
    m4TRS(localM, [0, 1.1 * DRAGON_SCALE, -6.2 * DRAGON_SCALE], -dr.headYaw, dr.headPitch, -dr.bank * 0.25, 1.0);
    worldM.set(bodyMat);
    m4Multiply(worldM, worldM, localM);
    drawPart(parts.headNeck, worldM);

    // Huge Jointed Articulated Wings (inner arm + outer hand with phase lag & dive/boost fold!)
    const foldSweep = dr.wingFold * 0.72;
    const innerFlap = Math.sin(dr.wingPhase) * 0.62 * dr.wingBeatAmp + (0.14 - dr.wingFold * 0.36);
    const outerFlap = Math.sin(dr.wingPhase - 0.85) * 0.54 * dr.wingBeatAmp;
    const outerFold = dr.wingFold * 0.56;

    for (const side of [-1, 1]) {
      const innerPart = side > 0 ? parts.wingInnerR : parts.wingInnerL;
      const outerPart = side > 0 ? parts.wingOuterR : parts.wingOuterL;
      const innerMat = m4Create();
      // Shoulder joint on torso flank
      m4TRS(localM, [side * 2.4 * DRAGON_SCALE, 2.0 * DRAGON_SCALE, -2.5 * DRAGON_SCALE], -side * foldSweep, 0, side * innerFlap, 1.0);
      innerMat.set(bodyMat);
      m4Multiply(innerMat, innerMat, localM);
      drawPart(innerPart, innerMat);

      // Outer wing hinged cleanly at elbow tip
      m4TRS(localM, innerPart.elbow, -side * outerFold, 0, side * outerFlap, 1.0);
      worldM.set(innerMat);
      m4Multiply(worldM, worldM, localM);
      drawPart(outerPart, worldM);
    }

    // 5-segment curving articulated tail + ornate gold/amber spade tip!
    let prevMat = m4Create();
    m4TRS(localM, [0, 0.4 * DRAGON_SCALE, 9.2 * DRAGON_SCALE], 0, -0.05, 0, 1.0);
    prevMat.set(bodyMat);
    m4Multiply(prevMat, prevMat, localM);

    const segScales = [1.0, 0.88, 0.78, 0.68, 0.58];
    for (let i = 0; i < segScales.length; i++) {
      const sc = segScales[i];
      const swayYaw = Math.sin(time * 3.0 - i * 0.75) * (0.09 + dr.boostAmt * 0.05) + dr.bank * 0.14;
      const swayPitch = Math.sin(dr.wingPhase - i * 0.55) * 0.07;
      const segM = m4Create();
      const offset = i === 0 ? [0, 0, 0] : [parts.tailSeg.end[0], parts.tailSeg.end[1], parts.tailSeg.end[2] * segScales[i - 1]];
      m4TRS(localM, offset, swayYaw, swayPitch, 0, sc);
      segM.set(prevMat);
      m4Multiply(segM, segM, localM);
      if (i < segScales.length - 1) {
        drawPart(parts.tailSeg, segM);
      } else {
        drawPart(parts.tailTip, segM);
      }
      prevMat = segM;
    }
  }

  renderCourierRun(vp, course, time) {
    const gl = this.gl;
    const ca = this.courierAssets;

    // Render active gold hoop, preview upcoming hoop, and expanding passed hoop bursts
    gl.bindVertexArray(ca.hoop.vao);
    gl.uniform3fv(vp.u.uOrigin, ca.hoopOrigin);
    gl.uniform1f(vp.u.uScale, 1.0);
    for (let i = 0; i < COURIER_GATES.length; i++) {
      const flash = course.gateFlash[i];
      const isCurrent = !course.finished && i === course.index;
      const isNext = !course.finished && i === course.index + 1;
      if (!isCurrent && !isNext && flash <= 0.01) continue;
      const g = COURIER_GATES[i];
      let sc = isCurrent ? (1.0 + Math.sin(time * 4.2) * 0.04) : (isNext ? 0.86 : (1.0 + (1.0 - flash) * 0.65));
      if (flash > 0.01 && !isCurrent) sc *= flash;
      const spin = isCurrent ? Math.sin(time * 1.6) * 0.08 : 0;
      m4TRS(this.tmpModel, g.pos, g.yaw, 0, spin, Math.max(0.05, sc));
      normalMatFromMat4(this.tmpNorm, this.tmpModel);
      gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
      gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
      gl.drawElements(gl.TRIANGLES, ca.hoop.count, ca.hoop.type, 0);
    }

    // Spinning colored voxel streamers on gate passage & finale!
    gl.uniform3fv(vp.u.uOrigin, ca.cubeOrigin);
    gl.uniform1f(vp.u.uScale, 0.72);
    for (const s of course.streamers) {
      const lifeT = s.age / s.life;
      const sc = s.scale * (1.0 - lifeT * 0.65);
      if (sc <= 0.05) continue;
      const cube = ca.cubes[s.colIdx % ca.cubes.length];
      m4TRS(this.tmpModel, [s.x, s.y, s.z], s.age * s.spin, s.age * 4.2, s.age * s.spin * 0.7, sc);
      normalMatFromMat4(this.tmpNorm, this.tmpModel);
      gl.uniformMatrix4fv(vp.u.uModel, false, this.tmpModel);
      gl.uniformMatrix3fv(vp.u.uNormalMat, false, this.tmpNorm);
      gl.bindVertexArray(cube.vao);
      gl.drawElements(gl.TRIANGLES, cube.count, cube.type, 0);
    }
  }
}

function glSetM4(gl, loc, mat) {
  gl.uniformMatrix4fv(loc, false, mat);
}
