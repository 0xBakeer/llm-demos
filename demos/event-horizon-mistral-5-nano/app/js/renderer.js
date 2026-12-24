// renderer.js — WebGL2 renderer: geodesic raymarch pass, additive 3D overlay
// (stars, debris, trails, spacetime grid, polar jets, launch preview), bloom,
// and ACES tonemapped composite. No external dependencies.

import * as S from './shaders.js';

// ------------------------------------------------------------------ mat4
export function mat4Perspective(fovy, aspect, near, far) {
  const f = 1/Math.tan(fovy/2);
  const nf = 1/(near-far);
  return new Float32Array([
    f/aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far+near)*nf, -1,
    0, 0, 2*far*near*nf, 0,
  ]);
}

export function mat4LookAt(eye, center, up) {
  let zx = eye[0]-center[0], zy = eye[1]-center[1], zz = eye[2]-center[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx/=l; zy/=l; zz/=l;
  let xx = up[1]*zz-up[2]*zy, xy = up[2]*zx-up[0]*zz, xz = up[0]*zy-up[1]*zx;
  l = Math.hypot(xx, xy, xz) || 1; xx/=l; xy/=l; xz/=l;
  const yx = zy*xz-zz*xy, yy = zz*xx-zx*xz, yz = zx*xy-zy*xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx*eye[0]+xy*eye[1]+xz*eye[2]), -(yx*eye[0]+yy*eye[1]+yz*eye[2]), -(zx*eye[0]+zy*eye[1]+zz*eye[2]), 1,
  ]);
}

function compile(gl, type, src, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    console.error(`[shader] ${label} compile failed:\n${log}`);
    throw new Error(`Shader compile failed: ${label}: ${log}`);
  }
  return sh;
}

function program(gl, vsSrc, fsSrc, label) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc, label+'.vs'));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc, label+'.fs'));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    console.error(`[shader] ${label} link failed:\n${log}`);
    throw new Error(`Program link failed: ${label}: ${log}`);
  }
  return p;
}

function uniforms(gl, prog, names) {
  const u = {};
  for (const n of names) u[n] = gl.getUniformLocation(prog, n);
  return u;
}

const JET_COUNT = 6000;
const DEBRIS_CAP = 8192;
const TRAIL_CAP = 16*32;   // vertices
const PREVIEW_CAP = 512;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false, stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;
    this.floatOK = !!gl.getExtension('EXT_color_buffer_float');

    // ---- programs
    this.progBH = program(gl, S.FULLSCREEN_VS, S.BH_FS, 'bh');
    this.progBright = program(gl, S.FULLSCREEN_VS, S.BRIGHT_FS, 'bright');
    this.progBlur = program(gl, S.FULLSCREEN_VS, S.BLUR_FS, 'blur');
    this.progComposite = program(gl, S.FULLSCREEN_VS, S.COMPOSITE_FS, 'composite');
    this.progPoint = program(gl, S.POINT_VS, S.POINT_FS, 'point');
    this.progLine = program(gl, S.LINE_VS, S.LINE_FS, 'line');
    this.progGrid = program(gl, S.GRID_VS, S.GRID_FS, 'grid');
    this.progJet = program(gl, S.JET_VS, S.JET_FS, 'jet');

    this.uBH = uniforms(gl, this.progBH, [
      'uResolution','uCamPos','uCamBasis','uTanHalfFov','uTime','uDiskBoost',
      'uDoppler','uLensing','uSpin','uTemp','uPalette','uDiskInner','uDiskOuter',
    ]);
    this.uBright = uniforms(gl, this.progBright, ['uTex','uThreshold']);
    this.uBlur = uniforms(gl, this.progBlur, ['uTex','uTexel','uDir']);
    this.uComposite = uniforms(gl, this.progComposite, [
      'uScene','uBloom1','uBloom2','uResolution','uTime','uExposure',
    ]);
    this.uPoint = uniforms(gl, this.progPoint, [
      'uView','uProj','uCamPos','uViewportH','uPixelRatio','uColor','uSize','uMode',
    ]);
    this.uLine = uniforms(gl, this.progLine, ['uView','uProj','uCamPos','uColor']);
    this.uGrid = uniforms(gl, this.progGrid, [
      'uView','uProj','uCamPos','uTime','uWell','uRippleTime[0]','uRippleStrength[0]',
    ]);
    this.uJet = uniforms(gl, this.progJet, [
      'uView','uProj','uCamPos','uTime','uSurge','uSpin','uViewportH','uPixelRatio',
    ]);

    // ---- fullscreen triangle VAO (attribute-less, uses gl_VertexID)
    this.emptyVAO = gl.createVertexArray();

    this._buildGrid();
    this._buildDynamicBuffers();

    this.sceneTex = null; this.sceneFBO = null;
    this.bloom = [];   // [{tex,fbo,w,h}] x4 : A,B half res; C,D quarter res
    this.width = 0; this.height = 0;
  }

  // ---------------------------------------------------------- geometry
  _buildGrid() {
    const gl = this.gl;
    const data = [];
    const push = (x,y,z,k) => data.push(x,y,z,k);

    // concentric rings on the equatorial sheet
    for (let r=1.3; r<=25.0; r+=1.8){
      const seg = 150;
      for (let i=0;i<seg;i++){
        const a0 = i/seg*Math.PI*2, a1 = (i+1)/seg*Math.PI*2;
        push(r*Math.cos(a0),0,r*Math.sin(a0),0);
        push(r*Math.cos(a1),0,r*Math.sin(a1),0);
      }
    }
    // radial spokes
    for (let s=0;s<20;s++){
      const a = s/20*Math.PI*2;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let r=1.3; r<25.0; r+=0.4){
        push(r*ca,0,r*sa,1);
        push((r+0.4)*ca,0,(r+0.4)*sa,1);
      }
    }
    // vertical posts for a 3D coordinate-cage feel
    for (let s=0;s<32;s++){
      const a = s/32*Math.PI*2;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (const r of [4,7,11,16,22]){
        push(r*ca,0,r*sa,2);
        push(r*ca,3.2,r*sa,2);
      }
    }

    this.gridCount = data.length/4;
    this.gridVAO = gl.createVertexArray();
    gl.bindVertexArray(this.gridVAO);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);
  }

  _buildDynamicBuffers() {
    const gl = this.gl;
    const make = (capacityFloats) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, capacityFloats*4, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
      gl.bindVertexArray(null);
      return { vao, vbo, capacity: capacityFloats/4 };
    };
    // debris / star points: pos(3) + seed(1)
    this.debrisBuf = make(DEBRIS_CAP*4);
    this.starBuf = make(4);
    // trails / preview lines: pos(3) + alpha(1)
    this.lineBuf = make(TRAIL_CAP*4);
    this.previewBuf = make(PREVIEW_CAP*4);
    this.jetVAO = gl.createVertexArray();   // attribute-less, gl_VertexID
  }

  // ---------------------------------------------------------- render targets
  resize(cssW, cssH, scale) {
    const gl = this.gl;
    let w = Math.max(2, Math.floor(cssW*scale));
    let h = Math.max(2, Math.floor(cssH*scale));
    const maxPixels = 4.2e6;
    if (w*h > maxPixels){
      const k = Math.sqrt(maxPixels/(w*h));
      w = Math.floor(w*k); h = Math.floor(h*k);
    }
    if (w === this.width && h === this.height) return;
    this.width = w; this.height = h;
    this.canvas.width = w; this.canvas.height = h;

    const ifmt = this.floatOK ? gl.RGBA16F : gl.RGBA8;
    const type = this.floatOK ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

    const makeTarget = (tw, th) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, tw, th, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, fbo, w: tw, h: th };
    };

    if (this.sceneFBO) gl.deleteFramebuffer(this.sceneFBO);
    if (this.sceneTex) gl.deleteTexture(this.sceneTex);
    for (const b of this.bloom){ gl.deleteFramebuffer(b.fbo); gl.deleteTexture(b.tex); }

    const scene = makeTarget(w, h);
    this.sceneTex = scene.tex; this.sceneFBO = scene.fbo;
    this.bloom = [
      makeTarget(w>>1, h>>1), makeTarget(w>>1, h>>1),
      makeTarget(w>>2, h>>2), makeTarget(w>>2, h>>2),
    ];
  }

  _bindTarget(t) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : this.width, t ? t.h : this.height);
  }

  _fullscreen() {
    const gl = this.gl;
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---------------------------------------------------------- main render
  // frame: { camera, state, physics, time, diskBoost, jetSurge, ripples, preview }
  render(frame) {
    const gl = this.gl;
    const { camera: cam, state, physics } = frame;
    const W = this.width, H = this.height;

    const view = mat4LookAt(cam.pos, [0,0,0], [0,1,0]);
    const proj = mat4Perspective(cam.fov, W/H, 0.1, 300);
    const basis = new Float32Array([
      cam.right[0], cam.right[1], cam.right[2],
      cam.up[0], cam.up[1], cam.up[2],
      cam.forward[0], cam.forward[1], cam.forward[2],
    ]);

    // ---------- pass 1: raymarched black hole into scene FBO
    this._bindTarget({ fbo: this.sceneFBO, w: W, h: H });
    gl.disable(gl.BLEND);
    gl.useProgram(this.progBH);
    const u = this.uBH;
    gl.uniform2f(u.uResolution, W, H);
    gl.uniform3f(u.uCamPos, cam.pos[0], cam.pos[1], cam.pos[2]);
    gl.uniformMatrix3fv(u.uCamBasis, false, basis);
    gl.uniform1f(u.uTanHalfFov, Math.tan(cam.fov/2));
    gl.uniform1f(u.uTime, frame.time);
    gl.uniform1f(u.uDiskBoost, frame.diskBoost);
    gl.uniform1f(u.uDoppler, state.doppler ? 1 : 0);
    gl.uniform1f(u.uLensing, state.lensing);
    gl.uniform1f(u.uSpin, state.spin);
    gl.uniform1f(u.uTemp, state.diskTemp);
    gl.uniform1i(u.uPalette, state.palette);
    gl.uniform1f(u.uDiskInner, 3.0);
    gl.uniform1f(u.uDiskOuter, 14.0);
    this._fullscreen();

    // ---------- pass 2: additive 3D overlay into the same FBO
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    const camPos = cam.pos;
    const viewportH = H;
    const pixelRatio = W / Math.max(1, this.canvas.clientWidth || W);

    // spacetime grid
    if (state.showGrid){
      gl.useProgram(this.progGrid);
      const g = this.uGrid;
      gl.uniformMatrix4fv(g.uView, false, view);
      gl.uniformMatrix4fv(g.uProj, false, proj);
      gl.uniform3f(g.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(g.uTime, frame.time);
      gl.uniform1f(g.uWell, 1.0);
      gl.uniform1fv(g['uRippleTime[0]'], frame.rippleTime);
      gl.uniform1fv(g['uRippleStrength[0]'], frame.rippleStrength);
      gl.bindVertexArray(this.gridVAO);
      gl.drawArrays(gl.LINES, 0, this.gridCount);
    }

    // polar jets (procedural, GPU-generated points)
    if (state.showJets){
      gl.useProgram(this.progJet);
      const j = this.uJet;
      gl.uniformMatrix4fv(j.uView, false, view);
      gl.uniformMatrix4fv(j.uProj, false, proj);
      gl.uniform3f(j.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(j.uTime, frame.time);
      gl.uniform1f(j.uSurge, frame.jetSurge);
      gl.uniform1f(j.uSpin, state.spin);
      gl.uniform1f(j.uViewportH, viewportH);
      gl.uniform1f(j.uPixelRatio, pixelRatio);
      gl.bindVertexArray(this.jetVAO);
      gl.drawArrays(gl.POINTS, 0, JET_COUNT);
    }

    // debris particles
    if (physics.debrisCount > 0){
      gl.useProgram(this.progPoint);
      const p = this.uPoint;
      gl.uniformMatrix4fv(p.uView, false, view);
      gl.uniformMatrix4fv(p.uProj, false, proj);
      gl.uniform3f(p.uCamPos, camPos[0], camPos[1], camPos[2]);
      gl.uniform1f(p.uViewportH, viewportH);
      gl.uniform1f(p.uPixelRatio, pixelRatio);
      gl.uniform1i(p.uMode, 1);
      const n = physics.debrisCount;
      const interleaved = new Float32Array(n*4);
      for (let i=0;i<n;i++){
        interleaved[i*4]   = physics.debrisPos[i*3];
        interleaved[i*4+1] = physics.debrisPos[i*3+1];
        interleaved[i*4+2] = physics.debrisPos[i*3+2];
        interleaved[i*4+3] = physics.debrisSeed[i];
      }
      gl.bindVertexArray(this.debrisBuf.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.debrisBuf.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, interleaved);
      gl.drawArrays(gl.POINTS, 0, n);
    }

    // stars (individual point sprites with per-star color/size)
    gl.useProgram(this.progPoint);
    const p = this.uPoint;
    gl.uniformMatrix4fv(p.uView, false, view);
    gl.uniformMatrix4fv(p.uProj, false, proj);
    gl.uniform3f(p.uCamPos, camPos[0], camPos[1], camPos[2]);
    gl.uniform1f(p.uViewportH, viewportH);
    gl.uniform1f(p.uPixelRatio, pixelRatio);
    gl.uniform1i(p.uMode, 0);
    gl.bindVertexArray(this.starBuf.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf.vbo);
    for (const st of physics.stars){
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array([st.pos[0], st.pos[1], st.pos[2], 0.5]));
      gl.uniform3f(p.uColor, st.color[0], st.color[1], st.color[2]);
      gl.uniform1f(p.uSize, st.size);
      gl.drawArrays(gl.POINTS, 0, 1);
    }

    // star trails
    gl.useProgram(this.progLine);
    const l = this.uLine;
    gl.uniformMatrix4fv(l.uView, false, view);
    gl.uniformMatrix4fv(l.uProj, false, proj);
    gl.uniform3f(l.uCamPos, camPos[0], camPos[1], camPos[2]);
    gl.bindVertexArray(this.lineBuf.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf.vbo);
    let trailVertex = 0;
    for (const st of physics.stars){
      const tr = st.trail;
      if (tr.length < 2) continue;
      const arr = new Float32Array(tr.length*4);
      for (let i=0;i<tr.length;i++){
        arr[i*4] = tr[i][0]; arr[i*4+1] = tr[i][1]; arr[i*4+2] = tr[i][2];
        arr[i*4+3] = (i/tr.length)*0.35;
      }
      if (trailVertex + tr.length > this.lineBuf.capacity) break;
      gl.bufferSubData(gl.ARRAY_BUFFER, trailVertex*16, arr);
      gl.uniform3f(l.uColor, st.color[0]*0.5, st.color[1]*0.5, st.color[2]*0.5);
      gl.drawArrays(gl.LINE_STRIP, trailVertex, tr.length);
      trailVertex += tr.length;
    }

    // launch trajectory preview
    if (frame.preview && frame.preview.count > 1){
      const pv = frame.preview;
      const arr = new Float32Array(pv.count*4);
      for (let i=0;i<pv.count;i++){
        arr[i*4] = pv.points[i*3]; arr[i*4+1] = pv.points[i*3+1]; arr[i*4+2] = pv.points[i*3+2];
        arr[i*4+3] = (i/pv.count)*0.9+0.35;
      }
      gl.bindVertexArray(this.previewBuf.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.previewBuf.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
      gl.uniform3f(l.uColor, frame.preview.color[0]*1.6, frame.preview.color[1]*1.6, frame.preview.color[2]*1.6);
      gl.drawArrays(gl.LINE_STRIP, 0, pv.count);
    }

    gl.disable(gl.BLEND);

    // ---------- pass 3: bloom chain
    const [A, B, C, D] = this.bloom;
    // bright pass -> A (half res)
    this._bindTarget(A);
    gl.useProgram(this.progBright);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.uniform1i(this.uBright.uTex, 0);
    gl.uniform1f(this.uBright.uThreshold, 0.9);
    this._fullscreen();

    const blurPass = (src, dst, dx, dy) => {
      this._bindTarget(dst);
      gl.useProgram(this.progBlur);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(this.uBlur.uTex, 0);
      gl.uniform2f(this.uBlur.uTexel, 1/src.w, 1/src.h);
      gl.uniform2f(this.uBlur.uDir, dx, dy);
      this._fullscreen();
    };
    blurPass(A, B, 1, 0);
    blurPass(B, A, 0, 1);
    blurPass(A, C, 2, 0);   // downsample + blur into quarter res
    blurPass(C, D, 0, 2);

    // ---------- pass 4: composite to screen
    this._bindTarget(null);
    gl.useProgram(this.progComposite);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, A.tex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, D.tex);
    gl.uniform1i(this.uComposite.uScene, 0);
    gl.uniform1i(this.uComposite.uBloom1, 1);
    gl.uniform1i(this.uComposite.uBloom2, 2);
    gl.uniform2f(this.uComposite.uResolution, W, H);
    gl.uniform1f(this.uComposite.uTime, frame.time);
    gl.uniform1f(this.uComposite.uExposure, 1.1);
    this._fullscreen();
    gl.bindVertexArray(null);
  }
}
