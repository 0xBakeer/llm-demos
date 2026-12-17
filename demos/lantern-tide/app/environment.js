// environment.js — blue-hour sky, canal architecture, water and the skiff.
// The sky is a single full-screen triangle; the water is a displaced grid.

import { makeProgram, makeBuffer } from './gl.js';

const SKY_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p*2.0 - 1.0, 0.9999, 1.0);
}
`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform mat4 uInvVP;
uniform vec3 uCam;
uniform float uTime;
uniform vec2 uRes;
out vec4 outColor;

float hash(float n){ return fract(sin(n)*43758.5453); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }

float roofline(float x, float layer){
  float f = x*(11.0 + layer*3.0) + layer*2.3;
  float n = floor(f), fx = fract(f);
  float base = 0.255 + 0.060*hash(n + layer*17.0) + 0.018*sin(n*1.7 + layer);
  float pitch = 0.022*(1.0 - abs(fx*2.0 - 1.0));
  return base + pitch;
}

float archShape(vec2 q, float r){
  float rect = max(abs(q.x)-r, max(-0.025-q.y, q.y-0.070));
  float circle = length(q-vec2(0.0, 0.070))-r;
  return min(rect, circle);
}

void main(){
  vec2 uv = vUv;
  vec4 p0 = uInvVP*vec4(uv*2.0 - 1.0, -1.0, 1.0); p0 /= p0.w;
  vec4 p1 = uInvVP*vec4(uv*2.0 - 1.0,  1.0, 1.0); p1 /= p1.w;
  vec3 rd = normalize(p1.xyz - p0.xyz);
  float h = rd.y;

  vec3 top = vec3(0.022, 0.042, 0.100);
  vec3 mid = vec3(0.065, 0.120, 0.220);
  vec3 hor = vec3(0.135, 0.205, 0.315);
  vec3 col = mix(hor, mid, smoothstep(-0.03, 0.24, h));
  col = mix(col, top, smoothstep(0.18, 0.78, h));

  vec3 moonDir = normalize(vec3(0.42, 0.52, -1.0));
  float md = max(dot(rd, moonDir), 0.0);
  col += vec3(0.28, 0.38, 0.60)*pow(md, 34.0)*0.30;
  col += vec3(0.85, 0.90, 1.00)*pow(md, 1600.0)*0.54;

  vec2 sc = floor(uv*vec2(uRes.x/uRes.y, 1.0)*95.0);
  float st = hash2(sc);
  if (st > 0.9965 && h > 0.06) {
    float tw = 0.6 + 0.4*sin(uTime*2.0 + st*100.0);
    col += vec3(0.60, 0.70, 0.90)*(st - 0.9965)*280.0*tw;
  }

  float rf = roofline(uv.x, 0.0) + 0.055;
  float farMask = step(uv.y, rf)*step(0.20, uv.y);
  col = mix(col, vec3(0.075, 0.125, 0.215), farMask*0.78);

  float rm = roofline(uv.x + 0.03, 1.0) + 0.012;
  float midMask = step(uv.y, rm)*step(0.20, uv.y);
  col = mix(col, vec3(0.030, 0.058, 0.120), midMask*0.95);

  float tiles = 0.88 + 0.12*step(0.5, fract(uv.x*170.0 + uv.y*105.0));
  float tileRows = 0.94 + 0.06*step(0.5, fract(uv.y*150.0));
  float wallSeams = step(0.965, fract(uv.x*52.0));
  col *= mix(1.0, tiles*tileRows*(1.0 - 0.22*wallSeams), midMask*0.65);

  vec2 wg = vec2(floor(uv.x*80.0), floor(uv.y*54.0));
  float wh = hash2(wg + 3.0);
  if (wh > 0.982 && uv.y < rm && uv.y > 0.235) {
    vec2 wf = fract(vec2(uv.x*80.0, uv.y*54.0));
    float win = step(0.22, wf.x)*step(wf.x, 0.78)*step(0.28, wf.y)*step(wf.y, 0.72);
    float flick = 0.78 + 0.22*sin(uTime*1.3 + wh*80.0);
    vec2 wc = wf - 0.5;
    float windowGlow = exp(-dot(wc, wc)*18.0)*0.055;
    col += vec3(1.00, 0.62, 0.26)*(win*flick*0.72 + windowGlow);
  }

  // A stone arch with an open, dark center, drawn in screen-height units.
  float aspect = uRes.x/uRes.y;
  vec2 aq = vec2((uv.x-0.17)*aspect, uv.y-0.245);
  float outer = archShape(aq, 0.105);
  float inner = archShape(aq, 0.060);
  float hole = step(inner, 0.0)*step(0.20, uv.y);
  float arch = step(outer, 0.0)*(1.0-step(inner, 0.0))*step(0.20, uv.y);
  col = mix(col, vec3(0.012, 0.025, 0.055), hole*0.90);
  float blocks = 0.78 + 0.22*step(0.5, fract(aq.y*38.0 + floor((aq.x+0.2)*24.0)*0.5));
  col = mix(col, vec3(0.115, 0.155, 0.215)*blocks, arch*0.96);

  float tower = step(abs(uv.x - 0.88), 0.018)*step(uv.y, 0.46)*step(0.20, uv.y);
  col = mix(col, vec3(0.030, 0.052, 0.105), tower*0.88);
  float spire = step(abs(uv.x - 0.88), 0.008)*step(uv.y, 0.52)*step(0.46, uv.y);
  col = mix(col, vec3(0.030, 0.052, 0.105), spire*0.88);

  float vig = 1.0 - 0.38*pow(length((uv - 0.5)*vec2(1.12, 1.0)), 2.0);
  col *= vig;
  outColor = vec4(col, 1.0);
}
`;

const WATER_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aXZ;
uniform mat4 uView;
uniform mat4 uProj;
uniform float uTime;
out vec3 vWorld;
out float vWave;
float wave(vec2 p){
  return 0.075*sin(p.x*0.75 + uTime*1.05)
       + 0.050*sin(p.y*0.55 - uTime*0.85 + p.x*0.25)
       + 0.028*sin(p.x*2.0 + p.y*1.6 + uTime*1.7);
}
void main(){
  float y = wave(aXZ);
  vWorld = vec3(aXZ.x, y, aXZ.y);
  vWave = y;
  gl_Position = uProj*uView*vec4(vWorld, 1.0);
}
`;

const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in float vWave;
uniform float uTime;
uniform vec3 uCam;
out vec4 outColor;
void main(){
  vec3 base = mix(vec3(0.025, 0.060, 0.120), vec3(0.065, 0.125, 0.215), clamp(vWorld.z/20.0, 0.0, 1.0));
  vec3 V = normalize(uCam - vWorld);
  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
  base += vec3(0.05, 0.09, 0.16)*fres*0.5;

  float rx = 1.0 - smoothstep(2.0, 8.0, abs(vWorld.x));
  float rz = exp(-pow((vWorld.z - 1.5)/5.0, 2.0));
  float ribbonWave = 0.5 + 0.5*sin(vWorld.z*3.2 - uTime*2.0 + sin(vWorld.x*1.10)*2.2);
  float ribbons = pow(ribbonWave, 12.0);
  float broken = smoothstep(0.15, 0.75, sin(vWorld.x*3.0 + sin(vWorld.z*1.7) + uTime*0.8));
  float refl = rx*rz*ribbons*(0.25 + 0.75*broken);
  base += vec3(1.00, 0.50, 0.14)*refl*0.65;

  float streak = pow(0.5 + 0.5*sin(vWorld.z*8.0 + sin(vWorld.x*2.0)*2.0 - uTime*2.0), 12.0);
  base += vec3(0.85, 0.38, 0.09)*streak*rx*rz*0.06;
  float g = pow(max(0.0, sin(vWorld.x*5.0 + vWorld.z*3.0 + uTime*3.0)), 36.0)*rx*rz*ribbons;
  base += vec3(1.00, 0.72, 0.32)*g*0.48;
  float blueGlint = pow(0.5 + 0.5*sin(vWorld.x*3.0 + vWorld.z*4.0 + uTime*1.4), 18.0);
  base += vec3(0.10, 0.20, 0.35)*blueGlint*0.035;

  float fog = smoothstep(8.0, 26.0, vWorld.z);
  base = mix(base, vec3(0.10, 0.16, 0.26), fog*0.85);
  outColor = vec4(base, 1.0);
}
`;

const SKIFF_VS = SKY_VS;
const SKIFF_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uTime;
uniform vec2 uRes;
out vec4 outColor;

float segment(vec2 p, vec2 a, vec2 b){
  vec2 pa = p-a, ba = b-a;
  float h = clamp(dot(pa, ba)/max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa-ba*h);
}
float lineMask(float d, float width){ return 1.0-smoothstep(width, width+0.003, d); }

void main(){
  vec2 uv = vUv;
  float bob = 0.0035*sin(uTime*0.8);
  vec2 p = vec2((uv.x-0.72)*uRes.x/uRes.y, uv.y-0.16-bob);
  float hull = 1.0-smoothstep(0.82, 1.0, length(vec2(p.x/0.12, p.y/0.025)));
  float head = 1.0-smoothstep(0.010, 0.014, length(p-vec2(-0.018, 0.072)));
  float torso = 1.0-smoothstep(0.008, 0.013, length((p-vec2(-0.018, 0.047))*vec2(1.15, 1.0)));
  float arms = lineMask(segment(p, vec2(-0.018, 0.050), vec2(0.025, 0.035)), 0.004);
  float legs = lineMask(segment(p, vec2(-0.018, 0.035), vec2(-0.025, 0.010)), 0.004);
  float oar = lineMask(segment(p, vec2(-0.010, 0.040), vec2(0.105, -0.026)), 0.003);
  float dark = max(max(hull, head), max(max(torso, arms), max(legs, oar)));
  vec2 lp = p-vec2(0.035, 0.052);
  float lamp = 1.0-smoothstep(0.006, 0.010, length(lp));
  float halo = exp(-dot(lp, lp)*1100.0)*0.14;
  vec2 reflectionP = (p-vec2(0.0, -0.038))/vec2(0.11, 0.018);
  float reflection = exp(-dot(reflectionP, reflectionP)*2.0)*0.055;
  vec3 col = vec3(0.035, 0.055, 0.085)*dark;
  col += vec3(0.10, 0.14, 0.18)*dark*0.35;
  col += vec3(1.00, 0.60, 0.24)*(lamp*0.95 + halo + reflection);
  float a = clamp(dark*0.95 + lamp + halo + reflection, 0.0, 1.0);
  outColor = vec4(col, a);
}
`;

export function createEnvironment(gl) {
  const sky = makeProgram(gl, SKY_VS, SKY_FS);
  const water = makeProgram(gl, WATER_VS, WATER_FS);
  const skiff = makeProgram(gl, SKIFF_VS, SKIFF_FS);

  const N = 96;
  const verts = [];
  for (let j = 0; j <= N; j++) {
    const z = -8 + (38*j)/N;
    for (let i = 0; i <= N; i++) {
      const x = -30 + (60*i)/N;
      verts.push(x, z);
    }
  }
  const indices = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j*(N+1) + i;
      const b = a + 1;
      const c = a + (N+1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const waterVAO = gl.createVertexArray();
  gl.bindVertexArray(waterVAO);
  makeBuffer(gl, new Float32Array(verts));
  makeBuffer(gl, new Uint16Array(indices), gl.ELEMENT_ARRAY_BUFFER);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const emptyVAO = gl.createVertexArray();

  function drawSky(state) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(sky.program);
    gl.uniformMatrix4fv(sky.u.uInvVP, false, state.invVP);
    gl.uniform3fv(sky.u.uCam, state.cam);
    gl.uniform1f(sky.u.uTime, state.time);
    gl.uniform2f(sky.u.uRes, state.width, state.height);
    gl.bindVertexArray(emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  function drawWater(state) {
    gl.enable(gl.DEPTH_TEST);
    // The whale is airborne; do not let the water plane erase its low flukes.
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(water.program);
    gl.uniformMatrix4fv(water.u.uView, false, state.view);
    gl.uniformMatrix4fv(water.u.uProj, false, state.proj);
    gl.uniform1f(water.u.uTime, state.time);
    gl.uniform3fv(water.u.uCam, state.cam);
    gl.bindVertexArray(waterVAO);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }

  function drawSkiff(state) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(skiff.program);
    gl.uniform1f(skiff.u.uTime, state.time);
    gl.uniform2f(skiff.u.uRes, state.width, state.height);
    gl.bindVertexArray(emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  return { drawSky, drawWater, drawSkiff };
}
