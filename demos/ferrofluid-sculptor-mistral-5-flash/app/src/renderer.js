import {
  FULLSCREEN_VS,
  HEIGHTMAP_FS,
  POOL_VS,
  WALL_VS,
  BLOB_VS,
  STANDARD_VS,
  SURFACE_FS,
  FLOOR_FS,
  BACKGROUND_FS,
  LINE_VS,
  LINE_FS,
  POST_FS
} from "./shaders.js";
import { MAX_SPIKES, MAX_ORBS } from "./scene.js";

const TAU = Math.PI * 2;
const WORLD_SIZE = 4.8;
const HEIGHT_SCALE = 4.0;
const HEIGHT_SIZE = 1024;
const POOL_RADIUS = 2.28;
const FLOOR_Y = -0.46;

function mat4Identity() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]);
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function mat4Perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0
  ]);
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl;
  zy /= zl;
  zz /= zl;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl;
  xy /= xl;
  xz /= xl;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1
  ]);
}

function mat4Translation(x, y, z) {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1
  ]);
}

function mat4Scaling(x, y, z) {
  return new Float32Array([
    x, 0, 0, 0,
    0, y, 0, 0,
    0, 0, z, 0,
    0, 0, 0, 1
  ]);
}

function mat4RotationX(angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return new Float32Array([
    1, 0, 0, 0,
    0, c, s, 0,
    0, -s, c, 0,
    0, 0, 0, 1
  ]);
}

function vadd(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function vscale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function vcross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}

function vnorm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function basisFromAxis(axis) {
  const a = vnorm(axis);
  const ref = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const e1 = vnorm(vcross(ref, a));
  const e2 = vcross(a, e1);
  return [e1, e2];
}

class GLProgram {
  constructor(gl, vertexSource, fragmentSource, name) {
    this.gl = gl;
    this.name = name;
    this.uniforms = new Map();

    const vs = this.compile(gl.VERTEX_SHADER, vertexSource, "vertex");
    const fs = this.compile(gl.FRAGMENT_SHADER, fragmentSource, "fragment");
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`${name} link failed:\n${gl.getProgramInfoLog(program)}`);
    }

    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.program = program;
  }

  compile(type, source, label) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`${this.name} ${label} shader failed:\n${log}`);
    }
    return shader;
  }

  use() {
    this.gl.useProgram(this.program);
    return this;
  }

  loc(name) {
    if (!this.uniforms.has(name)) {
      this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    }
    return this.uniforms.get(name);
  }

  set1f(name, value) {
    const loc = this.loc(name);
    if (loc) this.gl.uniform1f(loc, value);
  }

  set1i(name, value) {
    const loc = this.loc(name);
    if (loc) this.gl.uniform1i(loc, value);
  }

  set2f(name, x, y) {
    const loc = this.loc(name);
    if (loc) this.gl.uniform2f(loc, x, y);
  }

  set3f(name, x, y, z) {
    const loc = this.loc(name);
    if (loc) this.gl.uniform3f(loc, x, y, z);
  }

  set4fv(name, value) {
    const loc = this.loc(name);
    if (loc) this.gl.uniform4fv(loc, value);
  }

  setMat4(name, value) {
    const loc = this.loc(name);
    if (loc) this.gl.uniformMatrix4fv(loc, false, value);
  }

  setTexture(name, unit, texture) {
    const loc = this.loc(name);
    if (!loc) return;
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    this.gl.uniform1i(loc, unit);
  }
}

function createMesh(gl, attributes, indices) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  for (const attr of attributes) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, attr.data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(attr.location);
    gl.vertexAttribPointer(attr.location, attr.size, gl.FLOAT, false, 0, 0);
  }

  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return { vao, count: indices.length };
}

function createDiskMesh(rings, segments, radius) {
  const positions = [0, 0, 0];
  const uvs = [0.5, 0.5];

  for (let i = 1; i <= rings; i++) {
    const r = (radius * i) / rings;
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * TAU;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      positions.push(x, 0, z);
      uvs.push((x + WORLD_SIZE * 0.5) / WORLD_SIZE, (z + WORLD_SIZE * 0.5) / WORLD_SIZE);
    }
  }

  const indices = [];
  for (let j = 0; j < segments; j++) {
    indices.push(0, 1 + j, 1 + ((j + 1) % segments));
  }

  for (let i = 1; i < rings; i++) {
    const startA = 1 + (i - 1) * segments;
    const startB = 1 + i * segments;
    for (let j = 0; j < segments; j++) {
      const j2 = (j + 1) % segments;
      const a = startA + j;
      const b = startA + j2;
      const c = startB + j;
      const d = startB + j2;
      indices.push(a, c, b, b, c, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function createWallMesh(segments, radius) {
  const positions = [];
  const uvs = [];
  const tops = [];
  const indices = [];

  for (let j = 0; j < segments; j++) {
    const a = (j / segments) * TAU;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const u = (x + WORLD_SIZE * 0.5) / WORLD_SIZE;
    const v = (z + WORLD_SIZE * 0.5) / WORLD_SIZE;
    positions.push(x, 0, z, x, 0, z);
    uvs.push(u, v, u, v);
    tops.push(0, 1);
  }

  for (let j = 0; j < segments; j++) {
    const j2 = (j + 1) % segments;
    const b0 = j * 2;
    const t0 = j * 2 + 1;
    const b1 = j2 * 2;
    const t1 = j2 * 2 + 1;
    indices.push(b0, t0, b1, t0, t1, b1);
  }

  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    tops: new Float32Array(tops),
    indices: new Uint32Array(indices)
  };
}

function createSphereMesh(segments, rings) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let lat = 0; lat <= rings; lat++) {
    const theta = (lat / rings) * Math.PI;
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    for (let lon = 0; lon <= segments; lon++) {
      const phi = (lon / segments) * TAU;
      const x = st * Math.cos(phi);
      const y = ct;
      const z = st * Math.sin(phi);
      positions.push(x, y, z);
      normals.push(x, y, z);
      uvs.push(lon / segments, lat / rings);
    }
  }

  for (let lat = 0; lat < rings; lat++) {
    for (let lon = 0; lon < segments; lon++) {
      const a = lat * (segments + 1) + lon;
      const b = a + segments + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function createTorusMesh(majorRadius, tubeRadius, radialSegments, tubularSegments) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const u = (i / tubularSegments) * TAU;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * TAU;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const nx = cu * cv;
      const ny = sv;
      const nz = su * cv;
      positions.push(
        (majorRadius + tubeRadius * cv) * cu,
        tubeRadius * sv,
        (majorRadius + tubeRadius * cv) * su
      );
      normals.push(nx, ny, nz);
      uvs.push(i / tubularSegments, j / radialSegments);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = a + radialSegments + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function createLatheMesh(profile, segments) {
  const rows = profile.length;
  const normals2 = [];

  for (let i = 0; i < rows; i++) {
    const prev = profile[Math.max(0, i - 1)];
    const next = profile[Math.min(rows - 1, i + 1)];
    let tr = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const tl = Math.hypot(tr, ty) || 1;
    tr /= tl;
    ty /= tl;
    normals2.push([-ty, tr]);
  }

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < rows; i++) {
    const [r, y] = profile[i];
    const [nr, ny] = normals2[i];
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(r * ca, y, r * sa);
      normals.push(nr * ca, ny, nr * sa);
      uvs.push(j / segments, i / (rows - 1));
    }
  }

  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j;
      const b = a + segments + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function createPlaneMesh(size) {
  const h = size * 0.5;
  return {
    positions: new Float32Array([
      -h, 0, -h,
      h, 0, -h,
      h, 0, h,
      -h, 0, h
    ]),
    normals: new Float32Array([
      0, 1, 0,
      0, 1, 0,
      0, 1, 0,
      0, 1, 0
    ]),
    uvs: new Float32Array([
      0, 0,
      1, 0,
      1, 1,
      0, 1
    ]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3])
  };
}

function standardAttributes(mesh) {
  return [
    { location: 0, data: mesh.positions, size: 3 },
    { location: 1, data: mesh.normals, size: 3 },
    { location: 2, data: mesh.uvs, size: 2 }
  ];
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false
    });

    if (!gl) {
      throw new Error("WebGL2 is not available in this browser.");
    }

    this.gl = gl;
    this.width = 1;
    this.height = 1;
    this.heightSize = HEIGHT_SIZE;
    this.msaa = false;
    this.sceneFBO = null;
    this.resolveFBO = null;
    this.resolveTexture = null;
    this.sceneColorRB = null;
    this.sceneDepthRB = null;

    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    this.heightProgram = new GLProgram(gl, FULLSCREEN_VS, HEIGHTMAP_FS, "heightmap");
    this.backgroundProgram = new GLProgram(gl, FULLSCREEN_VS, BACKGROUND_FS, "background");
    this.standardProgram = new GLProgram(gl, STANDARD_VS, SURFACE_FS, "surface");
    this.poolProgram = new GLProgram(gl, POOL_VS, SURFACE_FS, "pool");
    this.wallProgram = new GLProgram(gl, WALL_VS, SURFACE_FS, "wall");
    this.blobProgram = new GLProgram(gl, BLOB_VS, SURFACE_FS, "blob");
    this.floorProgram = new GLProgram(gl, STANDARD_VS, FLOOR_FS, "floor");
    this.lineProgram = new GLProgram(gl, LINE_VS, LINE_FS, "lines");
    this.postProgram = new GLProgram(gl, FULLSCREEN_VS, POST_FS, "post");

    this.emptyVAO = gl.createVertexArray();
    this.identity = mat4Identity();

    this.createHeightTarget();
    this.createMeshes();
    this.createLineBuffer();

    this.spikeData = new Float32Array(MAX_SPIKES * 4);
    this.tiltData = new Float32Array(MAX_SPIKES * 4);
    this.orbData = new Float32Array(MAX_ORBS * 4);
    this.orbInfoData = new Float32Array(MAX_ORBS * 4);

    this.resize();
  }

  createHeightTarget() {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      this.heightSize,
      this.heightSize,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error("Heightfield framebuffer is incomplete.");
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.heightTexture = texture;
    this.heightFBO = fbo;
  }

  createMeshes() {
    const gl = this.gl;

    const disk = createDiskMesh(224, 640, POOL_RADIUS);
    this.poolMesh = createMesh(
      gl,
      [
        { location: 0, data: disk.positions, size: 3 },
        { location: 1, data: disk.uvs, size: 2 }
      ],
      disk.indices
    );

    const wall = createWallMesh(640, POOL_RADIUS);
    this.wallMesh = createMesh(
      gl,
      [
        { location: 0, data: wall.positions, size: 3 },
        { location: 1, data: wall.uvs, size: 2 },
        { location: 2, data: wall.tops, size: 1 }
      ],
      wall.indices
    );

    const sphereLo = createSphereMesh(48, 24);
    this.sphereLo = createMesh(gl, standardAttributes(sphereLo), sphereLo.indices);

    const sphereHi = createSphereMesh(256, 128);
    this.sphereHi = createMesh(
      gl,
      [{ location: 0, data: sphereHi.positions, size: 3 }],
      sphereHi.indices
    );

    const dishProfile = [
      [0.0, -0.10],
      [2.28, -0.10],
      [2.38, -0.06],
      [2.48, 0.0],
      [2.56, 0.02],
      [2.64, -0.02],
      [2.70, -0.12],
      [2.72, -0.24],
      [2.66, -0.34],
      [2.50, -0.38],
      [0.0, -0.38]
    ];
    const dish = createLatheMesh(dishProfile, 160);
    this.dishMesh = createMesh(gl, standardAttributes(dish), dish.indices);

    const floor = createPlaneMesh(120);
    this.floorMesh = createMesh(gl, standardAttributes(floor), floor.indices);

    const coilInner = createTorusMesh(2.82, 0.010, 8, 160);
    this.coilInner = createMesh(gl, standardAttributes(coilInner), coilInner.indices);

    const coilOuter = createTorusMesh(3.02, 0.008, 8, 160);
    this.coilOuter = createMesh(gl, standardAttributes(coilOuter), coilOuter.indices);

    const probeRing = createTorusMesh(1.0, 0.04, 8, 64);
    this.probeRing = createMesh(gl, standardAttributes(probeRing), probeRing.indices);
  }

  createLineBuffer() {
    const gl = this.gl;
    this.lineData = new Float32Array(240000);
    this.lineBuffer = gl.createBuffer();
    this.lineVAO = gl.createVertexArray();

    gl.bindVertexArray(this.lineVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.lineData.byteLength, gl.DYNAMIC_DRAW);

    const stride = 8 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 28);

    gl.bindVertexArray(null);
  }

  destroySceneTarget() {
    const gl = this.gl;
    if (this.sceneFBO) gl.deleteFramebuffer(this.sceneFBO);
    if (this.resolveFBO && this.resolveFBO !== this.sceneFBO) gl.deleteFramebuffer(this.resolveFBO);
    if (this.resolveTexture) gl.deleteTexture(this.resolveTexture);
    if (this.sceneColorRB) gl.deleteRenderbuffer(this.sceneColorRB);
    if (this.sceneDepthRB) gl.deleteRenderbuffer(this.sceneDepthRB);
    this.sceneFBO = null;
    this.resolveFBO = null;
    this.resolveTexture = null;
    this.sceneColorRB = null;
    this.sceneDepthRB = null;
  }

  createSceneTarget(width, height) {
    const gl = this.gl;
    this.destroySceneTarget();

    const maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;
    const samples = Math.min(4, maxSamples);

    if (samples >= 2) {
      const msaaFBO = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFBO);

      const colorRB = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, colorRB);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorRB);

      const depthRB = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);

      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error("Multisampled scene framebuffer is incomplete.");
      }

      const resolveTexture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, resolveTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const resolveFBO = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, resolveFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, resolveTexture, 0);

      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error("Resolve framebuffer is incomplete.");
      }

      this.sceneFBO = msaaFBO;
      this.resolveFBO = resolveFBO;
      this.resolveTexture = resolveTexture;
      this.sceneColorRB = colorRB;
      this.sceneDepthRB = depthRB;
      this.msaa = true;
    } else {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

      const colorTexture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, colorTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTexture, 0);

      const depthRB = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);

      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error("Scene framebuffer is incomplete.");
      }

      this.sceneFBO = fbo;
      this.resolveFBO = fbo;
      this.resolveTexture = colorTexture;
      this.sceneDepthRB = depthRB;
      this.msaa = false;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.width = width;
    this.height = height;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssWidth = Math.max(1, window.innerWidth);
    const cssHeight = Math.max(1, window.innerHeight);
    const maxPixels = 3200000;
    const scale = Math.min(dpr, Math.sqrt(maxPixels / (cssWidth * cssHeight)));
    const width = Math.max(1, Math.floor(cssWidth * scale));
    const height = Math.max(1, Math.floor(cssHeight * scale));

    if (this.canvas.width !== width || this.canvas.height !== height || !this.sceneFBO) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.createSceneTarget(width, height);
    }

    this.width = width;
    this.height = height;
    return width / height;
  }

  setSceneCommon(program, scene, viewProj) {
    const c = scene.camera;
    program.setMat4("uViewProj", viewProj);
    program.set3f("uCamPos", c.position[0], c.position[1], c.position[2]);
    program.set1f("uTime", scene.time);
    program.set1f("uFieldTime", scene.fieldTime);
    program.set1f("uSurge", scene.surge);
    program.set1i("uMaterial", scene.material);
    program.set1f("uLevitation", scene.levitation);
  }

  setHeightUniforms(scene) {
    const program = this.heightProgram;

    for (let i = 0; i < MAX_SPIKES; i++) {
      const s = scene.spikes[i];
      const o = i * 4;
      this.spikeData[o] = s.x;
      this.spikeData[o + 1] = s.z;
      this.spikeData[o + 2] = s.height;
      this.spikeData[o + 3] = s.radius;
      this.tiltData[o] = s.leanX;
      this.tiltData[o + 1] = s.leanZ;
      this.tiltData[o + 2] = s.phase;
      this.tiltData[o + 3] = 1;
    }

    const orbCount = Math.min(scene.orbs.length, MAX_ORBS);
    for (let i = 0; i < MAX_ORBS; i++) {
      const o = i * 4;
      if (i < orbCount) {
        const orb = scene.orbs[i];
        this.orbData[o] = orb.x;
        this.orbData[o + 1] = orb.y;
        this.orbData[o + 2] = orb.z;
        this.orbData[o + 3] = orb.radius * orb.fade;
        this.orbInfoData[o] = orb.polarity;
        this.orbInfoData[o + 1] = orb.bridge * orb.fade;
        this.orbInfoData[o + 2] = orb.phase;
        this.orbInfoData[o + 3] = orb.fade;
      } else {
        this.orbData[o] = 0;
        this.orbData[o + 1] = 0;
        this.orbData[o + 2] = 0;
        this.orbData[o + 3] = 0;
        this.orbInfoData[o] = 0;
        this.orbInfoData[o + 1] = 0;
        this.orbInfoData[o + 2] = 0;
        this.orbInfoData[o + 3] = 0;
      }
    }

    program.set2f("uHeightMapSize", this.heightSize, this.heightSize);
    program.set1f("uWorldSize", WORLD_SIZE);
    program.set1f("uHeightScale", HEIGHT_SCALE);
    program.set1f("uTime", scene.time);
    program.set1f("uFieldTime", scene.fieldTime);
    program.set1i("uMode", scene.mode);
    program.set1f("uFieldStrength", scene.fieldStrength);
    program.set1f("uSharpness", scene.sharpness);
    program.set1f("uSurge", scene.surge);
    program.set3f("uPointer", scene.pointer.x, scene.pointer.y, scene.pointer.z);
    program.set1f("uPointerActive", scene.pointer.active);
    program.set4fv("uSpikes[0]", this.spikeData);
    program.set4fv("uSpikeTilt[0]", this.tiltData);
    program.set1i("uSpikeCount", MAX_SPIKES);
    program.set4fv("uOrbs[0]", this.orbData);
    program.set4fv("uOrbInfo[0]", this.orbInfoData);
    program.set1i("uOrbCount", orbCount);
  }

  setPoolCommon(program, scene, viewProj, pool) {
    program.setMat4("uViewProj", viewProj);
    program.setTexture("uHeightMap", 0, this.heightTexture);
    program.set2f("uHeightMapSize", this.heightSize, this.heightSize);
    program.set1f("uWorldSize", WORLD_SIZE);
    program.set1f("uHeightScale", HEIGHT_SCALE);
    program.set1f("uPoolScale", pool.scale);
    program.set1f("uPoolYOffset", pool.yOffset);
  }

  setBackgroundUniforms(scene) {
    const program = this.backgroundProgram;
    const c = scene.camera;
    program.set3f("uCamRight", c.right[0], c.right[1], c.right[2]);
    program.set3f("uCamUp", c.up[0], c.up[1], c.up[2]);
    program.set3f("uCamForward", c.forward[0], c.forward[1], c.forward[2]);
    program.set1f("uTanHalfFov", c.tanHalfFov);
    program.set1f("uAspect", c.aspect);
    program.set1f("uTime", scene.time);
  }

  drawMesh(mesh) {
    const gl = this.gl;
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  }

  buildFluxLines(scene) {
    const data = this.lineData;
    const cam = scene.camera.position;
    let offset = 0;
    let vertexCount = 0;

    const pushVertex = (p, color, side, alpha) => {
      if (offset + 8 > data.length) return;
      data[offset] = p[0];
      data[offset + 1] = p[1];
      data[offset + 2] = p[2];
      data[offset + 3] = color[0];
      data[offset + 4] = color[1];
      data[offset + 5] = color[2];
      data[offset + 6] = side;
      data[offset + 7] = alpha;
      offset += 8;
      vertexCount++;
    };

    const addPolyline = (points, color, alphas, width) => {
      for (let i = 0; i < points.length - 1; i++) {
        if (offset + 48 > data.length) return;
        const p0 = points[i];
        const p1 = points[i + 1];

        let dx = p1[0] - p0[0];
        let dy = p1[1] - p0[1];
        let dz = p1[2] - p0[2];
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;

        let v0x = p0[0] - cam[0];
        let v0y = p0[1] - cam[1];
        let v0z = p0[2] - cam[2];
        const v0l = Math.hypot(v0x, v0y, v0z) || 1;
        v0x /= v0l;
        v0y /= v0l;
        v0z /= v0l;

        let v1x = p1[0] - cam[0];
        let v1y = p1[1] - cam[1];
        let v1z = p1[2] - cam[2];
        const v1l = Math.hypot(v1x, v1y, v1z) || 1;
        v1x /= v1l;
        v1y /= v1l;
        v1z /= v1l;

        let s0x = dy * v0z - dz * v0y;
        let s0y = dz * v0x - dx * v0z;
        let s0z = dx * v0y - dy * v0x;
        const s0l = Math.hypot(s0x, s0y, s0z);
        if (s0l < 0.00001) continue;
        s0x = (s0x / s0l) * width;
        s0y = (s0y / s0l) * width;
        s0z = (s0z / s0l) * width;

        let s1x = dy * v1z - dz * v1y;
        let s1y = dz * v1x - dx * v1z;
        let s1z = dx * v1y - dy * v1x;
        const s1l = Math.hypot(s1x, s1y, s1z);
        if (s1l < 0.00001) continue;
        s1x = (s1x / s1l) * width;
        s1y = (s1y / s1l) * width;
        s1z = (s1z / s1l) * width;

        const a0 = Array.isArray(alphas) ? alphas[i] : alphas;
        const a1 = Array.isArray(alphas) ? alphas[i + 1] : alphas;

        pushVertex([p0[0] - s0x, p0[1] - s0y, p0[2] - s0z], color, -1, a0);
        pushVertex([p0[0] + s0x, p0[1] + s0y, p0[2] + s0z], color, 1, a0);
        pushVertex([p1[0] - s1x, p1[1] - s1y, p1[2] - s1z], color, -1, a1);
        pushVertex([p0[0] + s0x, p0[1] + s0y, p0[2] + s0z], color, 1, a0);
        pushVertex([p1[0] + s1x, p1[1] + s1y, p1[2] + s1z], color, 1, a1);
        pushVertex([p1[0] - s1x, p1[1] - s1y, p1[2] - s1z], color, -1, a1);
      }
    };

    const center = [0, 0.12, 0];
    for (let k = 0; k < 6; k++) {
      const phi = (k / 6) * TAU + scene.time * 0.04;
      const radial = [Math.cos(phi), 0, Math.sin(phi)];
      const points = [];
      const alphas = [];
      for (let s = 0; s <= 48; s++) {
        const theta = (s / 48) * Math.PI;
        const st = Math.sin(theta);
        const ct = Math.cos(theta);
        const r = 0.16 + 1.55 * st * st;
        const dir = [radial[0] * st, ct, radial[2] * st];
        points.push([
          center[0] + dir[0] * r,
          center[1] + dir[1] * r,
          center[2] + dir[2] * r
        ]);
        alphas.push(0.16 + 0.32 * st);
      }
      const color = k % 2 === 0 ? [0.18, 0.72, 1.0] : [1.0, 0.55, 0.18];
      addPolyline(points, color, alphas, 0.008);
    }

    for (const orb of scene.orbs) {
      if (orb.fade <= 0.05) continue;
      const orbCenter = [orb.x, orb.y, orb.z];
      const axis = vnorm([Math.sin(orb.phase) * 0.35, 1, Math.cos(orb.phase) * 0.35]);
      const [e1, e2] = basisFromAxis(axis);
      const tint = orb.polarity > 0 ? [0.15, 0.75, 1.0] : [1.0, 0.5, 0.12];

      for (let k = 0; k < 4; k++) {
        const phi = (k / 4) * TAU + orb.phase;
        const radial = vadd(vscale(e1, Math.cos(phi)), vscale(e2, Math.sin(phi)));
        const loopR = 0.55 + 0.15 * Math.sin(orb.phase + k);
        const points = [];
        const alphas = [];
        for (let s = 0; s <= 40; s++) {
          const theta = (s / 40) * Math.PI;
          const st = Math.sin(theta);
          const ct = Math.cos(theta);
          const r = orb.radius * 1.1 + loopR * st * st;
          const dir = vadd(vscale(axis, ct), vscale(radial, st));
          points.push(vadd(orbCenter, vscale(dir, r)));
          alphas.push((0.16 + 0.3 * st) * orb.fade);
        }
        addPolyline(points, tint, alphas, 0.007);
      }

      const start = orbCenter;
      const end = [orb.x * 0.25, 0.14, orb.z * 0.25];
      const control = [orb.x * 0.55, orb.y * 0.55 + 0.35, orb.z * 0.55];
      const points = [];
      const alphas = [];
      for (let s = 0; s <= 32; s++) {
        const t = s / 32;
        const it = 1 - t;
        points.push([
          it * it * start[0] + 2 * it * t * control[0] + t * t * end[0],
          it * it * start[1] + 2 * it * t * control[1] + t * t * end[1],
          it * it * start[2] + 2 * it * t * control[2] + t * t * end[2]
        ]);
        alphas.push(0.22 * orb.fade * Math.sin(Math.PI * t));
      }
      addPolyline(points, tint, alphas, 0.006);
    }

    if (scene.pointer.active > 0.1) {
      const p = scene.pointer;
      const pointerCenter = [p.x, p.y, p.z];
      for (let k = 0; k < 3; k++) {
        const phi = (k / 3) * TAU + scene.time * 0.6;
        const radial = [Math.cos(phi), 0, Math.sin(phi)];
        const points = [];
        const alphas = [];
        for (let s = 0; s <= 32; s++) {
          const theta = (s / 32) * Math.PI;
          const st = Math.sin(theta);
          const ct = Math.cos(theta);
          const r = 0.05 + 0.28 * st * st;
          const dir = [radial[0] * st, ct, radial[2] * st];
          points.push([
            pointerCenter[0] + dir[0] * r,
            pointerCenter[1] + dir[1] * r,
            pointerCenter[2] + dir[2] * r
          ]);
          alphas.push((0.12 + 0.25 * st) * p.active);
        }
        addPolyline(points, [0.2, 0.85, 1.0], alphas, 0.005);
      }
    }

    return vertexCount;
  }

  render(scene) {
    const gl = this.gl;
    const c = scene.camera;
    const view = mat4LookAt(c.position, c.target, [0, 1, 0]);
    const proj = mat4Perspective(c.fov, c.aspect, c.near, c.far);
    const viewProj = mat4Multiply(proj, view);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.heightFBO);
    gl.viewport(0, 0, this.heightSize, this.heightSize);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    this.heightProgram.use();
    this.setHeightUniforms(scene);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO);
    gl.viewport(0, 0, this.width, this.height);
    gl.depthMask(true);
    gl.clearColor(0.002, 0.003, 0.006, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    this.backgroundProgram.use();
    this.setBackgroundUniforms(scene);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    this.floorProgram.use();
    this.setSceneCommon(this.floorProgram, scene, viewProj);
    this.floorProgram.setMat4("uModel", mat4Translation(0, FLOOR_Y, 0));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.drawMesh(this.floorMesh);
    gl.disable(gl.BLEND);

    this.standardProgram.use();
    this.setSceneCommon(this.standardProgram, scene, viewProj);
    this.standardProgram.setMat4("uModel", this.identity);
    this.standardProgram.set1i("uSurfaceType", 2);
    this.standardProgram.set1f("uPolarity", 0);
    this.drawMesh(this.dishMesh);

    this.standardProgram.set1i("uSurfaceType", 3);
    this.standardProgram.setMat4("uModel", mat4Translation(0, -0.43, 0));
    this.drawMesh(this.coilInner);
    this.drawMesh(this.coilOuter);

    const pool = scene.getPoolTransform();
    if (pool.visible) {
      this.wallProgram.use();
      this.setSceneCommon(this.wallProgram, scene, viewProj);
      this.setPoolCommon(this.wallProgram, scene, viewProj, pool);
      this.wallProgram.set1i("uSurfaceType", 0);
      this.wallProgram.set1f("uPolarity", 0);
      this.drawMesh(this.wallMesh);

      this.poolProgram.use();
      this.setSceneCommon(this.poolProgram, scene, viewProj);
      this.setPoolCommon(this.poolProgram, scene, viewProj, pool);
      this.poolProgram.set1i("uSurfaceType", 0);
      this.poolProgram.set1f("uPolarity", 0);
      this.drawMesh(this.poolMesh);
    }

    const blob = scene.getBlobState();
    if (blob.visible) {
      this.blobProgram.use();
      this.setSceneCommon(this.blobProgram, scene, viewProj);
      this.blobProgram.set1i("uSurfaceType", 0);
      this.blobProgram.set1f("uPolarity", 0);
      this.blobProgram.set3f("uBlobCenter", blob.center[0], blob.center[1], blob.center[2]);
      this.blobProgram.set1f("uBlobRadius", blob.radius);
      this.blobProgram.set1f("uBlobSpikeAmp", blob.spikeAmp);
      this.blobProgram.set1f("uBlobTime", blob.time);
      this.blobProgram.set1f("uFieldStrength", scene.fieldStrength);
      this.blobProgram.set1f("uSharpness", scene.sharpness);
      this.blobProgram.set1f("uLevitation", blob.levitation);
      this.drawMesh(this.sphereHi);
    }

    this.standardProgram.use();
    this.setSceneCommon(this.standardProgram, scene, viewProj);
    this.standardProgram.set1i("uSurfaceType", 1);

    for (const orb of scene.orbs) {
      if (orb.fade <= 0.01) continue;
      const s = orb.radius * orb.fade;
      const model = mat4Multiply(
        mat4Translation(orb.x, orb.y, orb.z),
        mat4Scaling(s, s, s)
      );
      this.standardProgram.setMat4("uModel", model);
      this.standardProgram.set1f("uPolarity", orb.polarity);
      this.drawMesh(this.sphereLo);
    }

    this.standardProgram.set1i("uSurfaceType", 5);
    this.standardProgram.set1f("uPolarity", 0);
    for (const d of scene.droplets) {
      if (d.radiusNow <= 0.002) continue;
      const model = mat4Multiply(
        mat4Translation(d.x, d.y, d.z),
        mat4Scaling(d.radiusNow, d.radiusNow, d.radiusNow)
      );
      this.standardProgram.setMat4("uModel", model);
      this.drawMesh(this.sphereLo);
    }

    if (scene.pointer.active > 0.01) {
      const p = scene.pointer;
      const a = scene.pointer.active;
      this.standardProgram.set1i("uSurfaceType", 4);

      let model = mat4Multiply(
        mat4Translation(p.x, p.y, p.z),
        mat4Scaling(0.045 * a, 0.045 * a, 0.045 * a)
      );
      this.standardProgram.setMat4("uModel", model);
      this.drawMesh(this.sphereLo);

      model = mat4Multiply(
        mat4Translation(p.x, p.y, p.z),
        mat4Scaling(0.16 * a, 0.16 * a, 0.16 * a)
      );
      this.standardProgram.setMat4("uModel", model);
      this.drawMesh(this.probeRing);

      model = mat4Multiply(
        mat4Translation(p.x, p.y, p.z),
        mat4Multiply(mat4RotationX(Math.PI * 0.5), mat4Scaling(0.24 * a, 0.24 * a, 0.24 * a))
      );
      this.standardProgram.setMat4("uModel", model);
      this.drawMesh(this.probeRing);
    }

    if (scene.flux) {
      const count = this.buildFluxLines(scene);
      if (count > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        this.lineProgram.use();
        this.lineProgram.setMat4("uViewProj", viewProj);
        gl.bindVertexArray(this.lineVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.lineData.subarray(0, count * 8), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, count);
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    }

    if (this.msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneFBO);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolveFBO);
      gl.blitFramebuffer(
        0, 0, this.width, this.height,
        0, 0, this.width, this.height,
        gl.COLOR_BUFFER_BIT,
        gl.NEAREST
      );
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    this.postProgram.use();
    this.postProgram.setTexture("uScene", 0, this.resolveTexture);
    this.postProgram.set2f("uResolution", this.width, this.height);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
