// glutils.js — tiny WebGL2 helpers: shader compilation, programs, VAO-managed meshes.

export function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('Shader compile error: ' + log + '\n---\n' + src);
  }
  return sh;
}

export function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error('Program link error: ' + log);
  }
  return p;
}

// Lazily-cached uniform location lookup.
export function uniformer(gl, prog) {
  const cache = new Map();
  return (name) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
    return cache.get(name);
  };
}

/**
 * Interleaved dynamic mesh.
 * Layout: stride floats per vertex; `attribs` maps {location: {offset, size}}.
 * `dynamic` buffers use gl.DYNAMIC_DRAW and stream() re-uploads sub data.
 */
export class Mesh {
  constructor(gl, strideFloats, attribs, { dynamic = false, usage = null } = {}) {
    this.gl = gl;
    this.stride = strideFloats * 4;
    this.count = 0;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    this.attribs = attribs;
    for (const key of Object.keys(attribs)) {
      const loc = Number(key); // keys are the attribute locations
      const off = attribs[key].off;
      const size = attribs[key].size;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, this.stride, off * 4);
    }
    gl.bindVertexArray(null);
    this.usage = usage !== null ? usage : (dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
  }

  // data: Float32Array (full interleaved block), vertexCount: number of vertices.
  stream(data, vertexCount) {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, this.usage);
    gl.bindVertexArray(null);
    this.count = vertexCount;
  }

  // Static upload once.
  init(data, vertexCount) {
    this.stream(data, vertexCount);
  }

  draw() {
    const gl = this.gl;
    if (this.count === 0) return;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.bindVertexArray(null);
  }

  drawLines() {
    const gl = this.gl;
    if (this.count === 0) return;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.LINES, 0, this.count);
    gl.bindVertexArray(null);
  }

  // Point sprites (e.g. dust motes): each vertex is one gl.POINT, sized by
  // gl_PointSize in the vertex shader and shaded via gl_PointCoord.
  drawPoints() {
    const gl = this.gl;
    if (this.count === 0) return;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.bindVertexArray(null);
  }

  dispose() {
    const gl = this.gl;
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.vbo);
  }
}