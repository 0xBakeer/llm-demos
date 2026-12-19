// WebGL2 renderer: batched static voxels, instanced life and atmospheric passes.
import { program, uniformMap, mesh, fullscreenTriangle, InstanceBatch, DynamicMesh } from './gl.js';
import { STATIC_VS, STATIC_FS, DYNAMIC_VS, DYNAMIC_FS, SKY_FS, FULLSCREEN_VS, CLOUD_VS, CLOUD_FS, WATER_VS, WATER_FS } from './shaders.js';
import { mat4, perspective, lookAt, multiply, invert, frustumPlanes, sphereVisible, clamp } from './math.js';
import { buildLife } from './life.js';

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.world = world;
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
    if (!this.gl) throw new Error('WebGL2 is unavailable');
    const gl = this.gl;
    this.staticProgram = program(gl, STATIC_VS, STATIC_FS);
    this.dynamicProgram = program(gl, DYNAMIC_VS, DYNAMIC_FS);
    this.skyProgram = program(gl, FULLSCREEN_VS, SKY_FS);
    this.cloudProgram = program(gl, CLOUD_VS, CLOUD_FS);
    this.waterProgram = program(gl, WATER_VS, WATER_FS);
    this.staticU = uniformMap(gl, this.staticProgram);
    this.dynamicU = uniformMap(gl, this.dynamicProgram);
    this.skyU = uniformMap(gl, this.skyProgram);
    this.cloudU = uniformMap(gl, this.cloudProgram);
    this.waterU = uniformMap(gl, this.waterProgram);
    this.fullscreen = fullscreenTriangle(gl);
    this.staticMeshes = world.chunks.map((chunk) => ({
      ...chunk,
      mesh: mesh(gl, chunk.vertices, chunk.indices, 'static'),
      indexType: chunk.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    }));
    this.waterMeshes = world.waterfalls.map((water) => ({
      ...water,
      mesh: mesh(gl, water.vertices, water.indices, 'water'),
      indexType: water.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    }));
    this.cloudMesh = this.makeCloudMesh(world.clouds);
    this.dynamic = new InstanceBatch(gl, 8192);
    this.dragonMembrane = new DynamicMesh(gl, 6000);
    this.view = mat4();
    this.proj = mat4();
    this.viewProj = mat4();
    this.invViewProj = mat4();
    this.planes = [];
    this.drawCalls = 0;
    this.triangles = 0;
    this.visibleChunks = 0;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0.1, 0.2, 0.3, 1);
  }

  makeCloudMesh(clouds) {
    const gl = this.gl;
    const vertices = [];
    const indices = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    clouds.forEach((c, i) => {
      const start = i * 4;
      for (const corner of corners) {
        vertices.push(c.x, c.y, c.z, c.w, c.h, c.color[0], c.color[1], c.color[2], c.seed, corner[0], corner[1]);
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    });
    return { ...mesh(gl, new Float32Array(vertices), new Uint32Array(indices), 'cloud'), indexType: gl.UNSIGNED_INT };
  }

  resize(width, height, scale = 1) {
    const w = Math.max(1, Math.floor(width * scale));
    const h = Math.max(1, Math.floor(height * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    this.aspect = w / h;
  }

  setCommon(u, camera, daylight) {
    const gl = this.gl;
    const day = clamp(daylight, 0, 1);
    const sun = [-0.48, 0.22 + day * 0.62, 0.42];
    const sunLength = Math.hypot(...sun);
    const sunDir = sun.map((v) => v / sunLength);
    const sunColor = mix3([0.32, 0.25, 0.38], [1.0, 0.82, 0.50], day);
    const ambient = mix3([0.20, 0.23, 0.34], [0.44, 0.49, 0.50], day);
    const fog = mix3([0.12, 0.15, 0.25], [0.64, 0.72, 0.73], day);
    gl.uniform3fv(u.u_camPos, camera.position);
    gl.uniform3fv(u.u_sunDir, sunDir);
    gl.uniform3fv(u.u_sunColor, sunColor);
    gl.uniform3fv(u.u_ambient, ambient);
    gl.uniform3fv(u.u_fogColor, fog);
    gl.uniform1f(u.u_fogDensity, 0.00072);
    gl.uniform1f(u.u_time, camera.time);
    gl.uniform1f(u.u_daylight, day);
    return { sunDir, sunColor, ambient, fog };
  }

  render(camera, daylight = 0.82, quality = 1) {
    const gl = this.gl;
    const time = camera.time;
    lookAt(this.view, camera.position, camera.target);
    perspective(this.proj, camera.fov || 48 * Math.PI / 180, this.aspect || 16 / 9, 0.5, 5000);
    multiply(this.viewProj, this.proj, this.view);
    invert(this.invViewProj, this.viewProj);
    this.planes = frustumPlanes(this.viewProj);
    this.drawCalls = 0;
    this.triangles = 0;
    this.visibleChunks = 0;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // Sky is a fullscreen procedural atlas wash, not an image asset.
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProgram);
    gl.uniformMatrix4fv(this.skyU.u_invViewProj, false, this.invViewProj);
    gl.uniform3fv(this.skyU.u_camPos, camera.position);
    const day = clamp(daylight, 0, 1);
    const sun = [-0.48, 0.22 + day * 0.62, 0.42];
    const sunLength = Math.hypot(...sun);
    gl.uniform3fv(this.skyU.u_sunDir, sun.map((v) => v / sunLength));
    gl.uniform1f(this.skyU.u_time, time);
    gl.uniform1f(this.skyU.u_daylight, day);
    gl.bindVertexArray(this.fullscreen);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.drawCalls++;

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.useProgram(this.staticProgram);
    this.setCommon(this.staticU, camera, daylight);
    gl.uniformMatrix4fv(this.staticU.u_viewProj, false, this.viewProj);
    for (const chunk of this.staticMeshes) {
      const distance = Math.hypot(chunk.center[0] - camera.position[0], chunk.center[1] - camera.position[1], chunk.center[2] - camera.position[2]);
      if (distance > 3600 || !sphereVisible(this.planes, chunk.center, chunk.radius)) continue;
      gl.bindVertexArray(chunk.mesh.vao);
      gl.drawElements(gl.TRIANGLES, chunk.mesh.count, chunk.indexType, 0);
      this.drawCalls++;
      this.triangles += chunk.mesh.count / 3;
      this.visibleChunks++;
    }

    // One instanced draw call carries all moving blocks.
    buildLife(this.dynamic, this.world, time);
    if (this.world.dragon.active && this.world.dragon.membraneVertices.length) {
      // Continuous wing and tail membranes use a small dynamic triangle mesh.
      gl.disable(gl.CULL_FACE);
      this.dragonMembrane.update(this.world.dragon.membraneVertices);
      this.dragonMembrane.draw();
      gl.enable(gl.CULL_FACE);
      this.drawCalls++;
      this.triangles += this.dragonMembrane.count / 3;
    }
    gl.useProgram(this.dynamicProgram);
    this.setCommon(this.dynamicU, camera, daylight);
    gl.uniformMatrix4fv(this.dynamicU.u_viewProj, false, this.viewProj);
    this.dynamic.draw();
    this.drawCalls += this.dynamic.count ? 1 : 0;
    this.triangles += this.dynamic.count * 12;

    // Transparent waterfalls and clouds are depth-tested but do not write depth.
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (this.waterMeshes.length) {
      gl.useProgram(this.waterProgram);
      this.setCommon(this.waterU, camera, daylight);
      gl.uniformMatrix4fv(this.waterU.u_viewProj, false, this.viewProj);
      for (const water of this.waterMeshes) {
        gl.bindVertexArray(water.mesh.vao);
        gl.drawElements(gl.TRIANGLES, water.mesh.count, water.indexType, 0);
        this.drawCalls++;
        this.triangles += water.mesh.count / 3;
      }
    }
    gl.useProgram(this.cloudProgram);
    gl.uniformMatrix4fv(this.cloudU.u_view, false, this.view);
    gl.uniformMatrix4fv(this.cloudU.u_proj, false, this.proj);
    gl.uniform3fv(this.cloudU.u_camPos, camera.position);
    gl.uniform1f(this.cloudU.u_time, time);
    gl.uniform1f(this.cloudU.u_daylight, day);
    const fog = mix3([0.12, 0.15, 0.25], [0.64, 0.72, 0.73], day);
    gl.uniform3fv(this.cloudU.u_fogColor, fog);
    gl.uniform1f(this.cloudU.u_fogDensity, 0.00072);
    gl.bindVertexArray(this.cloudMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.cloudMesh.count, this.cloudMesh.indexType, 0);
    this.drawCalls++;
    this.triangles += this.cloudMesh.count / 3;
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    return { drawCalls: this.drawCalls, triangles: this.triangles, visibleChunks: this.visibleChunks, dynamicInstances: this.dynamic.count };
  }
}
