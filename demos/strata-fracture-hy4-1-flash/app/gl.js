// Self-contained WebGL2 renderer: sky, stratified canyon, animated river,
// instanced structural geometry with PCF shadows, particles, and filmic post-FX.
import { m4identity, m4perspective, m4ortho, m4mul, clamp } from './math.js';

const PREC = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;

const NOISE_GLSL = `
float h21(vec2 p){ return fract(sin(p.x*127.1 + p.y*311.7) * 43758.5453123); }
float n2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), u.x),
             mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y);
}
float fbm2(vec2 p){
  float s = 0.0, a = 0.5;
  for(int i=0;i<4;i++){ s += a*n2(p); p *= 2.03; a *= 0.5; }
  return s;
}
`;

const QUAKE_GLSL = `
uniform float uTime;
uniform vec3 uQuake; // x: sep, y: amp, z: shakePhase
uniform float uQuakeFreq;
float riverC(float z){ return 4.2*sin(z*0.022) + 2.1*sin(z*0.051+1.3); }
vec3 quakeDelta(vec3 p){
  float amp = uQuake.y;
  if(amp <= 0.0001) return vec3(0.0);
  float mc = riverC(p.z);
  float sw = tanh((p.x - mc) * 0.28);
  float wave = sin(p.z*0.17 - uTime*6.5)*0.75 + sin(p.x*0.11 + p.z*0.08 - uTime*9.1)*0.45;
  return vec3(
    sw * (uQuake.x + amp*1.25*sin(uTime*19.0)),
    amp * wave * exp(-abs(p.x - mc)*0.012),
    sw * amp * 0.9 * cos(uTime*15.0 + p.z*0.05)
  );
}
`;

const FOG_GLSL = `
vec3 applyHaze(vec3 col, vec3 world, vec3 eye){
  float dist = length(world - eye);
  float heightFade = exp(-max(world.y + 14.0, 0.0) * 0.011);
  float fog = 1.0 - exp(-dist * 0.00115 * (0.16 + 1.05*heightFade));
  float sunAmt = max(dot(normalize(world - eye), uSunDir), 0.0);
  vec3 haze = mix(vec3(0.48, 0.57, 0.66), vec3(0.98, 0.74, 0.48), pow(sunAmt, 3.0)*0.8 + 0.14);
  return mix(col, haze, clamp(fog, 0.0, 0.72));
}
`;

const SHADOW_GLSL = `
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uLightVP;
uniform vec3 uSunDir;
float shadowPCF(vec3 world, float ndl){
  vec4 sc = uLightVP * vec4(world, 1.0);
  vec3 p = sc.xyz / sc.w;
  if(p.z > 1.0 || p.z < 0.0 || abs(p.x) > 1.0 || abs(p.y) > 1.0) return 1.0;
  float bias = mix(0.0012, 0.00032, clamp(ndl, 0.0, 1.0));
  float s = 0.0;
  vec2 texel = vec2(1.0 / 2048.0);
  for(int y=-1;y<=1;y++)
    for(int x=-1;x<=1;x++)
      s += texture(uShadowMap, vec3(p.xy + vec2(float(x),float(y))*texel, p.z - bias));
  return s / 9.0;
}
`;

const LIGHT_GLSL = `
vec3 litSurface(vec3 albedo, vec3 N, vec3 V, float metal, float rough, float emissive,
                vec3 shadowCoord){
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float sh = shadowPCF(shadowCoord, ndl);
  vec3 sunCol = vec3(1.95, 1.38, 0.86) * ndl * sh;
  // Hemisphere: cool zenith, warm canyon bounce
  float hemi = N.y * 0.5 + 0.5;
  vec3 amb = mix(vec3(0.15, 0.13, 0.14), vec3(0.26, 0.36, 0.50), hemi) * 0.62;
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float specPow = mix(96.0, 9.0, rough);
  float spec = pow(ndh, specPow) * mix(0.35, 1.0, metal) * sh * ndl;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0) * 0.18;
  vec3 col = albedo * (amb + sunCol) + vec3(1.0, 0.86, 0.68) * spec + albedo * fres;
  col += albedo * emissive;
  return col;
}
`;

function compile(gl, type, src, name) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    throw new Error(`Shader compile failed [${name}]: ${log}`);
  }
  return sh;
}

function program(gl, vs, fs, name) {
  const p = gl.createProgram();
  const a = compile(gl, gl.VERTEX_SHADER, vs, name + ':vs');
  const b = compile(gl, gl.FRAGMENT_SHADER, fs, name + ':fs');
  gl.attachShader(p, a); gl.attachShader(p, b);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`Program link failed [${name}]: ${gl.getProgramInfoLog(p)}`);
  }
  gl.deleteShader(a); gl.deleteShader(b);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

function makeMesh(gl, positions, normals, uvs, indices) {
  const mkBuf = (data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return b;
  };
  const posVbo = mkBuf(positions), normVbo = mkBuf(normals), uvVbo = mkBuf(uvs);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bindBuffer(gl.ARRAY_BUFFER, posVbo);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, normVbo);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, uvVbo);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return { vao, ibo: ib, posVbo, normVbo, uvVbo, count: indices.length };
}

function boxGeometry(gl) {
  const P = [], N = [], U = [], I = [];
  const faces = [
    [[0,0,1], [[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]]],
    [[0,0,-1],[[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]]],
    [[1,0,0], [[.5,-.5,.5],[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5]]],
    [[-1,0,0],[[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5]]],
    [[0,1,0], [[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5],[-.5,.5,-.5]]],
    [[0,-1,0],[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]]]
  ];
  let v = 0;
  for (const [n, quad] of faces) {
    for (let i = 0; i < 4; i++) { P.push(...quad[i]); N.push(...n); U.push(i & 1, i >> 1); }
    I.push(v, v + 1, v + 2, v, v + 2, v + 3);
    v += 4;
  }
  return makeMesh(gl, P, N, U, I);
}

function cylinderGeometry(gl, seg = 12) {
  const P = [], N = [], U = [], I = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5;
    const nx = Math.cos(a), nz = Math.sin(a);
    P.push(c, -0.5, s, c, 0.5, s);
    N.push(nx, 0, nz, nx, 0, nz);
    U.push(i / seg, 0, i / seg, 1);
  }
  for (let i = 0; i < seg; i++) {
    const k = i * 2;
    I.push(k, k + 1, k + 3, k, k + 3, k + 2);
  }
  // caps
  let base = P.length / 3;
  P.push(0, 0.5, 0); N.push(0, 1, 0); U.push(.5, .5);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    P.push(Math.cos(a) * .5, .5, Math.sin(a) * .5); N.push(0,1,0); U.push(.5+.5*Math.cos(a), .5+.5*Math.sin(a));
  }
  for (let i = 0; i < seg; i++) I.push(base, base + 2 + i, base + 1 + i);
  base = P.length / 3;
  P.push(0, -0.5, 0); N.push(0, -1, 0); U.push(.5, .5);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    P.push(Math.cos(a) * .5, -.5, Math.sin(a) * .5); N.push(0,-1,0); U.push(.5+.5*Math.cos(a), .5+.5*Math.sin(a));
  }
  for (let i = 0; i < seg; i++) I.push(base, base + 1 + i, base + 2 + i);
  return makeMesh(gl, P, N, U, I);
}

function sphereGeometry(gl, rings = 9, seg = 14) {
  const P = [], N = [], U = [], I = [];
  for (let y = 0; y <= rings; y++) {
    const v = y / rings, phi = v * Math.PI;
    for (let x = 0; x <= seg; x++) {
      const u = x / seg, th = u * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
      P.push(nx * .5, ny * .5, nz * .5); N.push(nx, ny, nz); U.push(u, v);
    }
  }
  for (let y = 0; y < rings; y++) for (let x = 0; x < seg; x++) {
    const k = y * (seg + 1) + x;
    I.push(k, k + 1, k + seg + 1, k + 1, k + seg + 2, k + seg + 1);
  }
  return makeMesh(gl, P, N, U, I);
}

export const STRIDE = 24; // mat4 + vec4 color + vec4 params

export class InstanceBatch {
  constructor(gl, mesh, capacity) {
    this.gl = gl;
    this.mesh = mesh;
    this.capacity = capacity;
    this.data = new Float32Array(capacity * STRIDE);
    this.count = 0;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posVbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normVbo);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uvVbo);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    this.instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(3 + i, 1);
    }
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 4, gl.FLOAT, false, STRIDE * 4, 64);
    gl.vertexAttribDivisor(7, 1);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 4, gl.FLOAT, false, STRIDE * 4, 80);
    gl.vertexAttribDivisor(8, 1);
    gl.bindVertexArray(null);
  }
  begin() { this.count = 0; }
  add(m, r, g, b, a, stress = 0, kind = 0, emissive = 0, variation = 0) {
    if (this.count >= this.capacity) return;
    const o = this.count * STRIDE;
    this.data.set(m, o);
    this.data[o + 16] = r; this.data[o + 17] = g; this.data[o + 18] = b; this.data[o + 19] = a;
    this.data[o + 20] = stress; this.data[o + 21] = kind; this.data[o + 22] = emissive; this.data[o + 23] = variation;
    this.count++;
  }
  upload() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * STRIDE));
  }
}

export class ParticleBatch {
  constructor(gl, capacity = 4200) {
    this.gl = gl;
    this.capacity = capacity;
    this.data = new Float32Array(capacity * 12); // posSize4 + color4 + type/param2
    this.count = 0;
    const quad = new Float32Array([-1,-1, 1,-1, 1,1, -1,-1, 1,1, -1,1]);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 48, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, 16); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 48, 32); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
  }
  begin() { this.count = 0; }
  add(x, y, z, size, r, g, b, a, type = 0, param = 0) {
    if (this.count >= this.capacity) return;
    const o = this.count * 12;
    const d = this.data;
    d[o]=x; d[o+1]=y; d[o+2]=z; d[o+3]=size;
    d[o+4]=r; d[o+5]=g; d[o+6]=b; d[o+7]=a;
    d[o+8]=type; d[o+9]=param;
    this.count++;
  }
  upload() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * 12));
  }
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: true, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false
    });
    if (!gl) throw new Error('WebGL2 is required');
    this.gl = gl;
    this.canvas = canvas;
    this.floatColor = !!gl.getExtension('EXT_color_buffer_float');
    this.initPrograms();
    this.meshes = {
      box: boxGeometry(gl),
      cyl: cylinderGeometry(gl),
      sphere: sphereGeometry(gl)
    };
    this.shadowSize = 2048;
    this.initTargets(1280, 720);
    this.emptyVAO = gl.createVertexArray();
  }

  initPrograms() {
    const gl = this.gl;
    // --- SKY ---
    this.sky = program(gl, PREC + `
      out vec2 vUv;
      void main(){
        vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        vUv = p;
        gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
      }
    `, PREC + NOISE_GLSL + `
      in vec2 vUv;
      out vec4 frag;
      uniform vec3 uCamRight, uCamUp, uCamFwd, uSunDir;
      uniform float uTanFov, uAspect, uTime, uXray;
      void main(){
        vec3 rd = normalize(uCamFwd + (vUv.x*2.0-1.0)*uAspect*uTanFov*uCamRight
                                    + (vUv.y*2.0-1.0)*uTanFov*uCamUp);
        float h = clamp(rd.y, -0.3, 1.0);
        vec3 zenith = vec3(0.045, 0.16, 0.42);
        vec3 mid = vec3(0.24, 0.47, 0.76);
        vec3 horizon = vec3(0.98, 0.66, 0.40);
        vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.24, h));
        col = mix(col, zenith, smoothstep(0.16, 0.82, h));
        float sun = max(dot(rd, normalize(uSunDir)), 0.0);
        col += vec3(1.0, 0.74, 0.42) * pow(sun, 14.0) * 0.55;
        col += vec3(1.35, 1.05, 0.72) * pow(sun, 340.0) * 2.4;
        col += vec3(1.6, 1.35, 1.1) * smoothstep(0.99935, 0.99975, sun);
        // soft cirrus
        vec2 cu = rd.xz / max(rd.y + 0.22, 0.18);
        float cloud = fbm2(cu * 1.35 + vec2(uTime * 0.003, 0.0));
        float cm = smoothstep(0.54, 0.78, cloud) * smoothstep(0.03, 0.35, h) * (1.0 - smoothstep(0.65, 0.95, h));
        col = mix(col, vec3(1.0, 0.90, 0.80), cm * 0.42);
        col = mix(col, vec3(0.045, 0.065, 0.10), uXray * 0.72);
        frag = vec4(col, 1.0);
      }
    `, 'sky');

    // --- INSTANCED LIT ---
    const instVS = PREC + `
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aNormal;
      layout(location=2) in vec2 aUv;
      layout(location=3) in mat4 aModel;
      layout(location=7) in vec4 aColor;
      layout(location=8) in vec4 aParams;
      uniform mat4 uViewProj;
      uniform mat4 uLightVP;
      uniform vec3 uQuake;
      uniform float uTime, uAssembly;
      out vec3 vWorld, vNormal;
      out vec4 vColor, vParams;
      out vec4 vShadow;
      void main(){
        vec4 wp = aModel * vec4(aPos, 1.0);
        vNormal = normalize(mat3(aModel) * aNormal);
        vColor = aColor;
        vParams = aParams;
        vWorld = wp.xyz;
        vShadow = uLightVP * vec4(wp.xyz, 1.0);
        gl_Position = uViewProj * vec4(wp.xyz, 1.0);
      }
    `;
    this.lit = program(gl, instVS, PREC + SHADOW_GLSL + LIGHT_GLSL + FOG_GLSL + NOISE_GLSL + `
      in vec3 vWorld, vNormal;
      in vec4 vColor, vParams, vShadow;
      uniform vec3 uEye;
      uniform float uXray, uTime;
      out vec4 frag;
      void main(){
        vec3 N = normalize(vNormal);
        vec3 V = normalize(uEye - vWorld);
        vec3 base = vColor.rgb;
        float stress = vParams.x;
        float kind = vParams.y;
        float emis = vParams.z;
        float seed = vParams.w;
        float rough = 0.48, metal = 0.22;
        if(kind > 0.5 && kind < 1.5){ rough = 0.27; metal = 0.72; }       // cables / brushed steel
        else if(kind > 1.5 && kind < 2.5){ rough = 0.12; metal = 0.55; }   // glass
        else if(kind > 2.5 && kind < 3.5){ rough = 0.2; metal = 0.1; }     // emissive
        else if(kind > 3.5 && kind < 4.5){ rough = 0.3; metal = 0.85; }    // bronze
        else if(kind > 4.5){ rough = 0.16; metal = 0.05; emis += 0.25; }   // water sheet
        // subtle material grain
        float grain = n2(vWorld.xz * 2.7 + vWorld.y * 1.3 + seed * 17.0);
        base *= 0.92 + 0.14 * grain;
        float a = abs(stress);
        vec3 col = litSurface(base, N, V, metal, rough, emis, vShadow.xyz);
        // Stress propagation: amber -> incandescent crimson-white
        vec3 amber = vec3(1.65, 0.85, 0.18);
        vec3 hot = vec3(2.2, 0.42, 0.22);
        vec3 white = vec3(2.6, 1.9, 1.45);
        vec3 sc = mix(amber, hot, smoothstep(0.62, 0.92, a));
        sc = mix(sc, white, smoothstep(0.90, 1.18, a));
        float sw = smoothstep(0.42, 0.98, a);
        col = mix(col, sc * (0.85 + 0.55 * a), sw * 0.88);
        col += sc * smoothstep(0.72, 1.15, a) * 0.85;
        // Engineering stress X-ray
        if(uXray > 0.001){
          float tens = clamp(stress, 0.0, 1.4);
          float comp = clamp(-stress, 0.0, 1.4);
          vec3 xc = vec3(0.055, 0.09, 0.14);
          xc = mix(xc, vec3(0.08, 0.72, 1.35), smoothstep(0.02, 0.75, tens));
          xc = mix(xc, vec3(0.35, 0.95, 1.55), smoothstep(0.75, 1.25, tens));
          xc = mix(xc, vec3(1.25, 0.78, 0.10), smoothstep(0.02, 0.55, comp));
          xc = mix(xc, vec3(1.55, 0.12, 0.55), smoothstep(0.50, 0.95, comp));
          xc = mix(xc, vec3(2.4, 0.55, 0.35), smoothstep(0.92, 1.3, comp));
          float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);
          xc *= 0.78 + 0.42 * max(dot(N, normalize(uSunDir)), 0.0) + rim * 0.35;
          xc += vec3(0.35, 0.1, 0.15) * smoothstep(0.9, 1.25, a);
          col = mix(col, xc, uXray);
        }
        col = applyHaze(col, vWorld, uEye);
        frag = vec4(col, vColor.a);
      }
    `, 'lit');

    // --- SHADOW DEPTH (instanced) ---
    this.depthInst = program(gl, PREC + `
      layout(location=0) in vec3 aPos;
      layout(location=3) in mat4 aModel;
      uniform mat4 uLightVP;
      void main(){ gl_Position = uLightVP * aModel * vec4(aPos, 1.0); }
    `, PREC + `out vec4 frag; void main(){ frag = vec4(1.0); }`, 'depthInst');

    // --- TERRAIN ---
    const terrainVS = PREC + QUAKE_GLSL + `
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aNormal;
      layout(location=2) in vec2 aData; // strataNoise, slope
      uniform mat4 uViewProj, uLightVP;
      out vec3 vWorld, vNormal;
      out vec2 vData;
      out vec4 vShadow;
      void main(){
        vec3 wp = aPos + quakeDelta(aPos);
        vWorld = wp;
        vNormal = aNormal;
        vData = aData;
        vShadow = uLightVP * vec4(wp, 1.0);
        gl_Position = uViewProj * vec4(wp, 1.0);
      }
    `;
    this.terrain = program(gl, terrainVS, PREC + SHADOW_GLSL + LIGHT_GLSL + FOG_GLSL + NOISE_GLSL + `
      in vec3 vWorld, vNormal;
      in vec2 vData;
      in vec4 vShadow;
      uniform vec3 uEye;
      uniform float uXray, uTime;
      out vec4 frag;
      void main(){
        vec3 N = normalize(vNormal);
        vec3 V = normalize(uEye - vWorld);
        float n = vData.x;
        // Procedural rock micro-relief (bump perturbation)
        float bump = (1.0 - smoothstep(0.65, 0.95, N.y)) * 1.25 + 0.18;
        float e = 0.22;
        float h0 = fbm2(vWorld.xz * 0.75 + vWorld.y * 0.14);
        float hx = fbm2((vWorld.xz + vec2(e, 0.0)) * 0.75 + vWorld.y * 0.14);
        float hz = fbm2((vWorld.xz + vec2(0.0, e)) * 0.75 + vWorld.y * 0.14);
        N = normalize(N + vec3((h0 - hx) * bump, 0.0, (h0 - hz) * bump));
        float y = vWorld.y;
        // Stratified limestone banding
        float bandCoord = y * 0.175 + n * 0.42 + sin(vWorld.x * 0.05 + vWorld.z * 0.04) * 0.22;
        float b = fract(bandCoord);
        vec3 cream = vec3(0.86, 0.77, 0.61);
        vec3 ochre = vec3(0.66, 0.45, 0.28);
        vec3 terra = vec3(0.50, 0.26, 0.18);
        vec3 chalk = vec3(0.93, 0.88, 0.76);
        vec3 rock = mix(cream, ochre, smoothstep(0.12, 0.44, b));
        rock = mix(rock, terra, smoothstep(0.48, 0.72, b) * (1.0 - smoothstep(0.80, 0.96, b)));
        rock = mix(rock, chalk, smoothstep(0.82, 0.99, b));
        // thin darker bedding seams
        float seam = smoothstep(0.93, 1.0, b) + (1.0 - smoothstep(0.0, 0.06, b));
        rock *= 1.0 - seam * 0.34;
        rock *= 0.76 + 0.38 * fbm2(vWorld.xz * 0.18 + y * 0.055);
        float crag = fbm2(vWorld.xz * 0.85 + vWorld.y * 0.22);
        rock *= 0.90 + 0.20 * crag;
        // Flat ledges gather dusty alpine scrub; high ridges catch snow
        float flatness = smoothstep(0.62, 0.94, N.y);
        vec3 scrub = mix(vec3(0.31, 0.37, 0.26), vec3(0.46, 0.45, 0.32), n2(vWorld.xz * 0.21));
        rock = mix(rock, scrub, flatness * 0.52 * smoothstep(-4.0, 18.0, y));
        float snow = smoothstep(34.0, 58.0, y + n * 8.0) * smoothstep(0.45, 0.85, N.y);
        rock = mix(rock, vec3(0.92, 0.94, 0.97), snow * 0.78);
        // Wet dark stone near river
        float wet = 1.0 - smoothstep(-16.5, -9.0, y);
        rock = mix(rock, vec3(0.16, 0.21, 0.22), wet * 0.72);
        vec3 col = litSurface(rock, N, V, 0.02, 0.88, 0.0, vShadow.xyz);
        col = applyHaze(col, vWorld, uEye);
        col = mix(col, col * vec3(0.42, 0.55, 0.75) + vec3(0.01, 0.02, 0.04), uXray * 0.78);
        frag = vec4(col, 1.0);
      }
    `, 'terrain');

    // --- TERRAIN DEPTH ---
    this.depthTerrain = program(gl, PREC + QUAKE_GLSL + `
      layout(location=0) in vec3 aPos;
      uniform mat4 uLightVP;
      void main(){ gl_Position = uLightVP * vec4(aPos + quakeDelta(aPos), 1.0); }
    `, PREC + `out vec4 frag; void main(){ frag = vec4(1.0); }`, 'depthTerrain');

    // --- WATER ---
    const waterVS = PREC + QUAKE_GLSL + `
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aNormal;
      layout(location=2) in vec2 aUv; // u across channel, z coordinate
      uniform mat4 uViewProj, uLightVP;
      out vec3 vWorld;
      out vec2 vUv;
      out vec4 vShadow;
      float wave(vec2 p, float t){
        return 0.24*sin(p.x*0.45 + t*2.0 + p.y*0.18)
             + 0.14*sin(p.x*0.92 - p.y*0.34 + t*3.1)
             + 0.08*sin(p.y*1.7 - t*4.3);
      }
      void main(){
        vec3 wp = aPos;
        wp.y += wave(wp.xz, uTime) * (1.0 - 0.35*abs(aUv.x));
        vWorld = wp;
        vUv = aUv;
        vShadow = uLightVP * vec4(wp, 1.0);
        gl_Position = uViewProj * vec4(wp, 1.0);
      }
    `;
    this.water = program(gl, waterVS, PREC + SHADOW_GLSL + FOG_GLSL + NOISE_GLSL + `
      in vec3 vWorld;
      in vec2 vUv;
      in vec4 vShadow;
      uniform vec3 uEye;
      uniform float uTime, uXray;
      uniform vec4 uSplashes[16]; // x, z, age, strength
      out vec4 frag;
      void main(){
        float t = uTime;
        vec2 p = vWorld.xz;
        // Flowing water normal from layered ripples
        float e = 0.22;
        float h0 = n2(p*0.42 + vec2(0.0, -t*1.6))*0.55 + n2(p*1.15 + vec2(t*0.3, -t*2.9))*0.28;
        float hx = n2((p+vec2(e,0))*0.42 + vec2(0.0, -t*1.6))*0.55 + n2((p+vec2(e,0))*1.15 + vec2(t*0.3, -t*2.9))*0.28;
        float hz = n2((p+vec2(0,e))*0.42 + vec2(0.0, -t*1.6))*0.55 + n2((p+vec2(0,e))*1.15 + vec2(t*0.3, -t*2.9))*0.28;
        vec3 N = normalize(vec3((h0-hx)*2.4, 1.0, (h0-hz)*2.4));
        vec3 V = normalize(uEye - vWorld);
        vec3 L = normalize(uSunDir);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        float bank = abs(vUv.x);
        vec3 deep = vec3(0.075, 0.21, 0.28);
        vec3 turq = vec3(0.14, 0.55, 0.56);
        vec3 col = mix(deep, turq, 0.35 + 0.55*(1.0 - bank*0.6) + (h0-0.4)*0.35);
        vec3 skyRefl = mix(vec3(0.45, 0.62, 0.74), vec3(1.0, 0.80, 0.60), pow(max(dot(reflect(-V,N), L),0.0), 4.0));
        col = mix(col, skyRefl, clamp(fres * 0.78 + 0.08, 0.0, 0.85));
        vec3 H = normalize(L + V);
        float glint = pow(max(dot(N, H), 0.0), 110.0) * shadowPCF(vWorld, max(dot(N,L),0.0));
        col += vec3(1.8, 1.36, 0.92) * glint * 1.5;
        // Bank foam + flowing streaks
        float foamBank = smoothstep(0.80, 0.99, bank) * (0.45 + 0.55*n2(p*1.4 + vec2(0,-t*2.4)));
        col = mix(col, vec3(0.86, 0.93, 0.94), foamBank * 0.7);
        float streak = smoothstep(0.72, 0.92, n2(vec2(p.x*0.9, p.y*0.16 + t*1.5)));
        col += vec3(0.12, 0.22, 0.22) * streak * 0.5;
        // Concentric splash rings
        for(int i=0;i<16;i++){
          vec4 s = uSplashes[i];
          if(s.w <= 0.0) continue;
          float d = length(p - s.xy);
          float radius = s.z * 13.0;
          float ring = exp(-pow((d - radius) / (0.55 + s.z*1.3), 2.0));
          float ring2 = exp(-pow((d - radius*0.62) / (0.45 + s.z*1.0), 2.0)) * 0.55;
          float fade = exp(-s.z * 1.15) * s.w;
          col = mix(col, vec3(0.93, 0.97, 0.98), clamp((ring + ring2) * fade, 0.0, 0.9));
        }
        col = applyHaze(col, vWorld, uEye);
        col = mix(col, col * vec3(0.45, 0.7, 1.0) + vec3(0.0,0.05,0.1), uXray * 0.65);
        frag = vec4(col, 0.97);
      }
    `, 'water');

    // --- PARTICLES ---
    this.particles = program(gl, PREC + `
      layout(location=0) in vec2 aCorner;
      layout(location=1) in vec4 aPosSize;
      layout(location=2) in vec4 aColor;
      layout(location=3) in vec2 aType;
      uniform mat4 uView;
      uniform mat4 uViewProj;
      uniform vec3 uCamRight, uCamUp;
      out vec2 vUv;
      out vec4 vColor;
      out vec2 vType;
      void main(){
        float type = aType.x;
        vec3 c = aPosSize.xyz;
        float sz = aPosSize.w;
        vec3 off;
        if(type > 2.5 && type < 3.5){
          // flat horizontal splash ring
          off = vec3(aCorner.x * sz, 0.0, aCorner.y * sz);
        } else if(type > 3.5){
          // vertical waterfall streak
          off = uCamRight * (aCorner.x * sz * 0.45) + vec3(0.0, aCorner.y * sz, 0.0);
        } else {
          off = uCamRight * (aCorner.x * sz) + uCamUp * (aCorner.y * sz);
        }
        vUv = aCorner;
        vColor = aColor;
        vType = aType;
        gl_Position = uViewProj * vec4(c + off, 1.0);
      }
    `, PREC + `
      in vec2 vUv;
      in vec4 vColor;
      in vec2 vType;
      uniform float uXray;
      out vec4 frag;
      void main(){
        float r = length(vUv);
        float a = 0.0;
        float type = vType.x;
        if(type < 0.5){
          a = pow(clamp(1.0 - r, 0.0, 1.0), 1.65);
        } else if(type < 1.5){
          a = exp(-r*r*7.0) + exp(-r*r*40.0)*0.8;
        } else if(type < 2.5){
          a = exp(-r*r*4.5);
        } else if(type < 3.5){
          float ring = exp(-pow((r - 0.72) / 0.14, 2.0));
          float froth = 0.72 + 0.28*sin(atan(vUv.y, vUv.x)*13.0 + vType.y);
          a = ring * froth;
        } else {
          a = exp(-pow(vUv.x*2.6, 2.0)) * clamp(1.0-abs(vUv.y), 0.0, 1.0);
        }
        a *= vColor.a;
        if(a < 0.004) discard;
        frag = vec4(vColor.rgb, a);
      }
    `, 'particles');

    // --- POST ---
    const postVS = PREC + `
      out vec2 vUv;
      void main(){
        vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        vUv = p;
        gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
      }
    `;
    this.bright = program(gl, postVS, PREC + `
      in vec2 vUv; uniform sampler2D uTex; out vec4 frag;
      void main(){
        vec3 c = texture(uTex, vUv).rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float k = smoothstep(0.82, 1.35, l);
        frag = vec4(c * k, 1.0);
      }
    `, 'bright');
    this.blur = program(gl, postVS, PREC + `
      in vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir; out vec4 frag;
      void main(){
        vec3 s = texture(uTex, vUv).rgb * 0.227027;
        s += texture(uTex, vUv + uDir*1.384615).rgb * 0.316216;
        s += texture(uTex, vUv - uDir*1.384615).rgb * 0.316216;
        s += texture(uTex, vUv + uDir*3.230769).rgb * 0.070270;
        s += texture(uTex, vUv - uDir*3.230769).rgb * 0.070270;
        frag = vec4(s, 1.0);
      }
    `, 'blur');
    this.composite = program(gl, postVS, PREC + `
      in vec2 vUv; uniform sampler2D uTex, uBloom; uniform float uExposure; out vec4 frag;
      vec3 aces(vec3 x){
        return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0);
      }
      void main(){
        vec3 c = texture(uTex, vUv).rgb + texture(uBloom, vUv).rgb * 0.48;
        c *= uExposure;
        c = aces(c);
        c = pow(c, vec3(0.95, 0.97, 1.03));
        c = mix(vec3(dot(c, vec3(0.299,0.587,0.114))), c, 1.10);
        vec2 q = vUv - 0.5;
        float vig = 1.0 - dot(q, q) * 0.55;
        c *= vig;
        frag = vec4(c, 1.0);
      }
    `, 'composite');
  }

  initTargets(w, h) {
    const gl = this.gl;
    const del = o => { if (o) gl.deleteFramebuffer(o); };
    if (this.scene) {
      del(this.scene.fbo); gl.deleteTexture(this.scene.color); gl.deleteRenderbuffer(this.scene.depth);
      del(this.ping.fbo); gl.deleteTexture(this.ping.color);
      del(this.pong.fbo); gl.deleteTexture(this.pong.color);
      del(this.shadowFbo); gl.deleteTexture(this.shadowTex);
      if (this.msaaFbo) {
        del(this.msaaFbo);
        gl.deleteRenderbuffer(this.msaaColor);
        gl.deleteRenderbuffer(this.msaaDepth);
      }
    }
    this.width = w; this.height = h;
    const fmt = this.floatColor ? gl.RGBA16F : gl.RGBA8;
    const type = this.floatColor ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const makeColor = (ww, hh) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt, ww, hh, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const makeFbo = (tex, depth = false) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (depth) {
        const rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
        return { fbo: f, color: tex, depth: rb };
      }
      return { fbo: f, color: tex };
    };
    this.scene = makeFbo(makeColor(w, h), true);
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
    if (samples >= 2) {
      this.msaaFbo = gl.createFramebuffer();
      this.msaaColor = gl.createRenderbuffer();
      this.msaaDepth = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFbo);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaColor);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, this.floatColor ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msaaColor);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaDepth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.msaaDepth);
    } else {
      this.msaaFbo = null;
    }
    const bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    this.ping = makeFbo(makeColor(bw, bh));
    this.pong = makeFbo(makeColor(bw, bh));

    const S = this.shadowSize;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  resize(w, h) {
    if (w === this.width && h === this.height) return;
    this.initTargets(w, h);
  }

  uploadTerrain(terrain) {
    const gl = this.gl;
    if (this.terrainVAO) {
      gl.deleteVertexArray(this.terrainVAO);
      gl.deleteBuffer(this.terrainVBO);
      gl.deleteBuffer(this.terrainIBO);
    }
    this.terrainVAO = gl.createVertexArray();
    gl.bindVertexArray(this.terrainVAO);
    this.terrainVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVBO);
    gl.bufferData(gl.ARRAY_BUFFER, terrain.vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    this.terrainIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, terrain.indices, gl.STATIC_DRAW);
    this.terrainCount = terrain.indices.length;
    gl.bindVertexArray(null);
  }

  uploadWater(water) {
    const gl = this.gl;
    if (this.waterVAO) {
      gl.deleteVertexArray(this.waterVAO);
      gl.deleteBuffer(this.waterVBO);
      gl.deleteBuffer(this.waterIBO);
    }
    this.waterVAO = gl.createVertexArray();
    gl.bindVertexArray(this.waterVAO);
    this.waterVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.waterVBO);
    gl.bufferData(gl.ARRAY_BUFFER, water.vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    this.waterIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.waterIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, water.indices, gl.STATIC_DRAW);
    this.waterCount = water.indices.length;
    gl.bindVertexArray(null);
  }

  setCommon(u, scene) {
    const gl = this.gl;
    if (u.uViewProj) gl.uniformMatrix4fv(u.uViewProj, false, scene.viewProj);
    if (u.uLightVP) gl.uniformMatrix4fv(u.uLightVP, false, scene.lightVP);
    if (u.uSunDir) gl.uniform3fv(u.uSunDir, scene.sunDir);
    if (u.uEye) gl.uniform3fv(u.uEye, scene.eye);
    if (u.uTime) gl.uniform1f(u.uTime, scene.time);
    if (u.uXray) gl.uniform1f(u.uXray, scene.xray);
    if (u.uQuake) gl.uniform3f(u.uQuake, scene.quake.sep, scene.quake.amp, scene.quake.shakePhase);
    if (u.uShadowMap) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.uniform1i(u.uShadowMap, 1); }
  }

  render(scene) {
    const gl = this.gl;
    const { width: w, height: h } = this;

    // 1. Shadow map
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    gl.useProgram(this.depthTerrain.p);
    gl.uniformMatrix4fv(this.depthTerrain.u.uLightVP, false, scene.lightVP);
    gl.uniform1f(this.depthTerrain.u.uTime, scene.time);
    gl.uniform3f(this.depthTerrain.u.uQuake, scene.quake.sep, scene.quake.amp, scene.quake.shakePhase);
    gl.bindVertexArray(this.terrainVAO);
    gl.drawElements(gl.TRIANGLES, this.terrainCount, gl.UNSIGNED_INT, 0);

    gl.useProgram(this.depthInst.p);
    gl.uniformMatrix4fv(this.depthInst.u.uLightVP, false, scene.lightVP);
    for (const key of ['box', 'cyl', 'sphere']) {
      const b = scene.batches[key];
      if (!b || b.count === 0) continue;
      gl.bindVertexArray(b.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, b.mesh.count, gl.UNSIGNED_SHORT, 0, b.count);
    }

    // 2. Main scene (4x MSAA resolve into scene color texture)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFbo || this.scene.fbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.15, 0.2, 0.28, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.sky.p);
    gl.uniform3fv(this.sky.u.uCamRight, scene.camRight);
    gl.uniform3fv(this.sky.u.uCamUp, scene.camUp);
    gl.uniform3fv(this.sky.u.uCamFwd, scene.camFwd);
    gl.uniform3fv(this.sky.u.uSunDir, scene.sunDir);
    gl.uniform1f(this.sky.u.uTanFov, scene.tanFov);
    gl.uniform1f(this.sky.u.uAspect, w / h);
    gl.uniform1f(this.sky.u.uTime, scene.time);
    gl.uniform1f(this.sky.u.uXray, scene.xray);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);

    // Terrain
    gl.useProgram(this.terrain.p);
    this.setCommon(this.terrain.u, scene);
    gl.bindVertexArray(this.terrainVAO);
    gl.drawElements(gl.TRIANGLES, this.terrainCount, gl.UNSIGNED_INT, 0);

    // River
    gl.useProgram(this.water.p);
    this.setCommon(this.water.u, scene);
    const spl = new Float32Array(64);
    for (let i = 0; i < Math.min(16, scene.splashes.length); i++) {
      const s = scene.splashes[i];
      spl.set([s.x, s.z, s.age, s.strength], i * 4);
    }
    gl.uniform4fv(this.water.u.uSplashes, spl);
    gl.bindVertexArray(this.waterVAO);
    gl.drawElements(gl.TRIANGLES, this.waterCount, gl.UNSIGNED_INT, 0);

    // Structure instances
    gl.useProgram(this.lit.p);
    this.setCommon(this.lit.u, scene);
    for (const key of ['box', 'cyl', 'sphere']) {
      const b = scene.batches[key];
      if (!b || b.count === 0) continue;
      gl.bindVertexArray(b.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, b.mesh.count, gl.UNSIGNED_SHORT, 0, b.count);
    }

    // Particles
    if (scene.particles.count > 0) {
      gl.useProgram(this.particles.p);
      gl.uniformMatrix4fv(this.particles.u.uView, false, scene.view);
      gl.uniformMatrix4fv(this.particles.u.uViewProj, false, scene.viewProj);
      gl.uniform3fv(this.particles.u.uCamRight, scene.camRight);
      gl.uniform3fv(this.particles.u.uCamUp, scene.camUp);
      gl.uniform1f(this.particles.u.uXray, scene.xray);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(scene.particles.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, scene.particles.count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    }

    if (this.msaaFbo) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fbo);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fbo);
    }

    // 3. Bloom bright + separable blur
    gl.disable(gl.DEPTH_TEST);
    const bw = this.ping.color ? (w >> 1) : 1, bh = h >> 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ping.fbo);
    gl.viewport(0, 0, Math.max(1, bw), Math.max(1, bh));
    gl.useProgram(this.bright.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.scene.color);
    gl.uniform1i(this.bright.u.uTex, 0);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(this.blur.p);
    gl.uniform1i(this.blur.u.uTex, 0);
    for (let pass = 0; pass < 2; pass++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pong.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.ping.color);
      gl.uniform2f(this.blur.u.uDir, 1.35 / Math.max(1, bw), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ping.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.pong.color);
      gl.uniform2f(this.blur.u.uDir, 0, 1.35 / Math.max(1, bh));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 4. Composite to default framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.composite.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.scene.color);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.ping.color);
    gl.uniform1i(this.composite.u.uTex, 0);
    gl.uniform1i(this.composite.u.uBloom, 2);
    gl.uniform1f(this.composite.u.uExposure, scene.exposure || 1.02);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export { m4identity, m4perspective, m4ortho, m4mul, clamp };
