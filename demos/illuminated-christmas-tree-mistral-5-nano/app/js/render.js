'use strict';
/* WebGL2 renderer: scene pass (MSAA + HDR), glow sprites, snowfall, sky,
   bloom post-processing. Zero dependencies. */
(function (XT) {

  const canvas = document.getElementById('view');
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: true, stencil: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: true
  });
  if (!gl) { console.error('WebGL2 is not available in this browser.'); return; }

  // ---------------- shader helpers ----------------
  function compile(type, src, name) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(name + ' shader error: ' + gl.getShaderInfoLog(s) + '\n' + src);
      return null;
    }
    return s;
  }
  function makeProgram(vsSrc, fsSrc, name) {
    const vs = compile(gl.VERTEX_SHADER, vsSrc, name + '.vs');
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc, name + '.fs');
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error(name + ' link error: ' + gl.getProgramInfoLog(p));
      return null;
    }
    const cache = {};
    return {
      prog: p,
      use() { gl.useProgram(p); },
      loc(n) { if (!(n in cache)) cache[n] = gl.getUniformLocation(p, n); return cache[n]; }
    };
  }

  // ---------------- shaders ----------------
  const VS_MESH = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in vec2 aUV;
layout(location=4) in vec3 aBaked;
layout(location=5) in float aPhase;
uniform mat4 uView, uProj;
out vec3 vWorld; out vec3 vNormal; out vec4 vColor; out vec2 vUV; out vec3 vBaked; out float vPhase;
void main(){
  vWorld = aPos; vNormal = aNormal; vColor = aColor; vUV = aUV; vBaked = aBaked; vPhase = aPhase;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

  const COMMON_UNIFORMS = `
uniform vec3 uCamPos;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uTime;
uniform vec3 uLightPos[8];
uniform vec3 uLightColor[8];
uniform int uLightCount;
uniform vec3 uEnvSky;
uniform vec3 uEnvHorizon;
uniform float uBakedScale;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
`;

  const FS_SOLID = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in vec4 vColor; in vec2 vUV; in vec3 vBaked; in float vPhase;
uniform sampler2D uTex;
uniform float uUseTex;
uniform vec3 uEmissive;
uniform float uSpec, uShine, uEnv, uStripe, uPattern;
${COMMON_UNIFORMS}
out vec4 fragColor;

vec3 envColor(vec3 dir){
  float t = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  return mix(uEnvHorizon, uEnvSky, smoothstep(0.35, 0.9, t));
}

void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 albedo = vColor.rgb;
  if (uUseTex > 0.5) albedo *= texture(uTex, vUV).rgb;
  if (uStripe > 0.5){
    float s = step(0.5, fract(vUV.x * 7.0));
    albedo = mix(vec3(0.85, 0.85, 0.88), vec3(0.6, 0.03, 0.05), s);
  }
  if (uPattern > 0.5){
    vec2 g = fract(vUV * vec2(10.0, 14.0));
    float edge = smoothstep(0.0, 0.15, g.x) * smoothstep(1.0, 0.85, g.x) * smoothstep(0.0, 0.15, g.y) * smoothstep(1.0, 0.85, g.y);
    albedo *= 0.55 + 0.45 * edge;
  }
  float tw = 0.92 + 0.08 * sin(uTime * 2.3 + vPhase * 6.283);
  vec3 lit = albedo * (uAmbient + vBaked * uBakedScale * tw);
  lit += albedo * uMoonColor * max(0.0, dot(N, uMoonDir));
  vec3 spec = vec3(0.0);
  for (int i = 0; i < 8; i++){
    if (i >= uLightCount) break;
    vec3 L = uLightPos[i] - vWorld;
    float d2 = dot(L, L);
    vec3 Ln = L * inversesqrt(d2);
    float att = 1.0 / (1.0 + d2 * 0.8);
    float ndl = max(0.0, dot(N, Ln));
    vec3 lc = uLightColor[i] * att;
    lit += albedo * lc * ndl;
    vec3 H = normalize(Ln + V);
    spec += lc * (pow(max(0.0, dot(N, H)), uShine) * uSpec);
  }
  vec3 R = reflect(-V, N);
  float fres = pow(1.0 - max(0.0, dot(N, V)), 3.0);
  vec3 env = envColor(R) * uEnv * (0.12 + 0.88 * fres);
  vec3 Hm = normalize(uMoonDir + V);
  spec += uMoonColor * (pow(max(0.0, dot(N, Hm)), uShine) * uSpec * 2.5);
  vec3 color = lit + spec + env + uEmissive;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));
  fragColor = vec4(color, 1.0);
}`;

  const FS_FOLIAGE = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in vec4 vColor; in vec2 vUV; in vec3 vBaked; in float vPhase;
uniform sampler2D uTex;
uniform float uSpec, uShine, uEnv;
${COMMON_UNIFORMS}
out vec4 fragColor;

void main(){
  vec4 tex = texture(uTex, vUV);
  if (tex.a < 0.35) discard;
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 albedo = tex.rgb * vColor.rgb;
  albedo = mix(albedo, vec3(0.80, 0.86, 0.95), clamp(vColor.a, 0.0, 1.0));
  float tw = 0.92 + 0.08 * sin(uTime * 2.3 + vPhase * 6.283);
  vec3 lit = albedo * (uAmbient + vBaked * uBakedScale * tw);
  lit += albedo * uMoonColor * max(0.0, dot(N, uMoonDir));
  vec3 spec = vec3(0.0);
  for (int i = 0; i < 8; i++){
    if (i >= uLightCount) break;
    vec3 L = uLightPos[i] - vWorld;
    float d2 = dot(L, L);
    vec3 Ln = L * inversesqrt(d2);
    float att = 1.0 / (1.0 + d2 * 0.8);
    float ndl = 0.45 + 0.55 * max(0.0, dot(N, Ln)); // wrapped, soft foliage response
    vec3 lc = uLightColor[i] * att;
    lit += albedo * lc * ndl;
    vec3 H = normalize(Ln + V);
    spec += lc * (pow(max(0.0, dot(N, H)), uShine) * uSpec);
  }
  vec3 R = reflect(-V, N);
  float fres = pow(1.0 - max(0.0, dot(N, V)), 3.0);
  vec3 env = mix(uEnvHorizon, uEnvSky, smoothstep(0.35, 0.9, clamp(R.y * 0.5 + 0.5, 0.0, 1.0))) * uEnv * (0.25 + 0.75 * fres);
  vec3 color = lit + spec + env;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));
  fragColor = vec4(color, 1.0);
}`;

  const FS_GROUND = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in vec4 vColor; in vec2 vUV; in vec3 vBaked; in float vPhase;
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uBakedScale;
out vec4 fragColor;
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1,0)), u.x), mix(hash12(i + vec2(0,1)), hash12(i + vec2(1,1)), u.x), u.y);
}
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float mott = vnoise(vWorld.xz * 1.7) * 0.5 + vnoise(vWorld.xz * 5.3) * 0.5;
  vec3 albedo = vColor.rgb * (0.90 + 0.18 * mott);
  float tw = 0.94 + 0.06 * sin(uTime * 1.7 + vPhase * 6.283);
  vec3 lit = albedo * (uAmbient * 0.55 + vBaked * uBakedScale * tw);
  // soft wide warm bounce from the tree, smoothing the light pool edge
  float r2 = dot(vWorld.xz, vWorld.xz);
  lit += albedo * vec3(1.0, 0.72, 0.42) * exp(-r2 * 0.035) * 0.16;
  // diamond snow sparkles
  vec2 cell = floor(vWorld.xz * 26.0);
  float h = hash12(cell);
  vec3 sparkle = vec3(0.0);
  if (h > 0.982){
    float tw2 = pow(max(0.0, sin(uTime * 2.0 + h * 137.0)), 6.0);
    vec3 rndDir = normalize(vec3(hash12(cell + 3.1) * 2.0 - 1.0, 1.0, hash12(cell + 7.7) * 2.0 - 1.0));
    float glint = pow(max(0.0, dot(reflect(-V, N), rndDir)), 24.0);
    sparkle = vec3(1.0, 0.95, 0.85) * tw2 * (0.25 + glint * 1.6);
  }
  vec3 color = lit + sparkle;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));
  fragColor = vec4(color, 1.0);
}`;

  const VS_SKY = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vNdc;
void main(){ vNdc = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FS_SKY = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform float uTanHalfFov, uAspect, uTime;
out vec4 fragColor;
float hash13(vec3 p3){
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main(){
  vec3 dir = normalize(uCamFwd + uCamRight * (vNdc.x * uTanHalfFov * uAspect) + uCamUp * (vNdc.y * uTanHalfFov));
  float y = dir.y;
  vec3 fog = vec3(0.052, 0.062, 0.112);
  vec3 mid = vec3(0.008, 0.014, 0.038);
  vec3 zenith = vec3(0.003, 0.006, 0.020);
  vec3 col = fog;
  if (y > 0.0) {
    col = mix(fog, mid, smoothstep(0.0, 0.25, y));
    col = mix(col, zenith, smoothstep(0.2, 0.8, y));
    float band = exp(-y * 14.0) * smoothstep(0.0, 0.08, y);
    col += vec3(0.10, 0.12, 0.20) * band * 0.12;
    col += vec3(0.12, 0.07, 0.05) * exp(-y * 30.0) * smoothstep(0.0, 0.05, y) * 0.12;
  }
  // crisp stars
  vec3 p = dir * 180.0;
  vec3 cell = floor(p);
  float h = hash13(cell);
  if (h > 0.9955){
    vec3 sp = vec3(hash13(cell + 1.3), hash13(cell + 2.7), hash13(cell + 5.1));
    float d = length(fract(p) - sp);
    float bright = (h - 0.9955) / 0.0045;
    float tw = 0.65 + 0.35 * sin(uTime * 1.7 + h * 90.0);
    float star = smoothstep(0.09, 0.0, d) * bright * tw;
    star *= smoothstep(0.02, 0.2, y);
    vec3 sc = mix(vec3(0.8, 0.85, 1.0), vec3(1.0, 0.95, 0.85), hash13(cell + 9.9));
    col += sc * star * 1.2;
  }
  fragColor = vec4(col, 1.0);
}`;

  const VS_GLOW = `#version 300 es
layout(location=0) in vec3 aCenter;
layout(location=1) in vec3 aColor;
layout(location=2) in vec2 aParams; // size, phase
layout(location=3) in vec2 aCorner;
uniform mat4 uView, uProj;
uniform float uTime;
out vec2 vCorner; out vec3 vColor; out float vTw;
void main(){
  vec4 vp = uView * vec4(aCenter, 1.0);
  vp.xy += aCorner * aParams.x;
  gl_Position = uProj * vp;
  vCorner = aCorner; vColor = aColor;
  float sp = 0.82 + 0.18 * sin(uTime * (0.8 + aParams.y * 2.5) + aParams.y * 6.283);
  float flash = pow(max(0.0, sin(uTime * 0.9 + aParams.y * 20.0)), 24.0);
  vTw = sp + flash * 0.9;
}`;

  const FS_GLOW = `#version 300 es
precision highp float;
in vec2 vCorner; in vec3 vColor; in float vTw;
out vec4 fragColor;
void main(){
  float d = length(vCorner);
  float core = exp(-d * d * 40.0);
  float halo = exp(-d * d * 8.0) * 0.10;
  vec3 c = vColor * (core * 1.4 + halo) * vTw;
  fragColor = vec4(c, 1.0);
}`;

  const VS_SNOW = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aSeed;
uniform mat4 uView, uProj;
uniform float uTime, uProjScale;
out vec3 vColor; out float vAlpha;
void main(){
  float fall = mod(aPos.y - uTime * (0.30 + aSeed.x * 0.45), 11.0);
  vec3 p = vec3(
    aPos.x + sin(uTime * 0.55 + aSeed.y * 6.283) * 0.45,
    fall,
    aPos.z + cos(uTime * 0.45 + aSeed.z * 6.283) * 0.45
  );
  vec4 vp = uView * vec4(p, 1.0);
  gl_Position = uProj * vp;
  float dist = max(0.1, -vp.z);
  gl_PointSize = clamp((0.010 + aSeed.x * 0.018) * uProjScale / dist, 1.0, 4.0);
  float dr = length(p.xz);
  vec3 cool = vec3(0.75, 0.82, 1.0);
  vec3 warm = vec3(1.0, 0.82, 0.55);
  vColor = mix(cool, warm, smoothstep(4.5, 1.2, dr) * smoothstep(10.0, 2.0, p.y));
  vAlpha = 0.22;
}`;

  const FS_SNOW = `#version 300 es
precision highp float;
in vec3 vColor; in float vAlpha;
out vec4 fragColor;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.3, d) * vAlpha;
  fragColor = vec4(vColor, a);
}`;

  const VS_FULL = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUV;
void main(){ vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FS_BRIGHT = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
uniform float uThreshold;
out vec4 fragColor;
void main(){
  vec3 c = texture(uScene, vUV).rgb;
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(uThreshold, uThreshold + 0.6, l);
  fragColor = vec4(c * k, 1.0);
}`;

  const FS_BLUR = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 fragColor;
void main(){
  vec3 sum = texture(uTex, vUV).rgb * 0.227027;
  sum += (texture(uTex, vUV + uDir * 1.3846).rgb + texture(uTex, vUV - uDir * 1.3846).rgb) * 0.316216;
  sum += (texture(uTex, vUV + uDir * 3.2308).rgb + texture(uTex, vUV - uDir * 3.2308).rgb) * 0.070270;
  fragColor = vec4(sum, 1.0);
}`;

  const FS_COMPOSITE = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene, uBloom;
uniform float uExposure, uBloomStrength, uTime;
uniform vec2 uRes;
out vec4 fragColor;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main(){
  vec3 scene = texture(uScene, vUV).rgb;
  vec3 bloom = texture(uBloom, vUV).rgb;
  vec3 c = scene + bloom * uBloomStrength;
  c *= uExposure;
  c = aces(c);
  c = pow(c, vec3(1.0 / 2.2));
  float vig = smoothstep(1.3, 0.4, length(vUV - 0.5) * 1.35);
  c *= mix(0.85, 1.0, vig);
  float d = hash12(vUV * uRes + fract(uTime)) - 0.5;
  c += d / 255.0;
  fragColor = vec4(c, 1.0);
}`;

  // ---------------- programs ----------------
  const progSolid = makeProgram(VS_MESH, FS_SOLID, 'solid');
  const progFoliage = makeProgram(VS_MESH, FS_FOLIAGE, 'foliage');
  const progGround = makeProgram(VS_MESH, FS_GROUND, 'ground');
  const progSky = makeProgram(VS_SKY, FS_SKY, 'sky');
  const progGlow = makeProgram(VS_GLOW, FS_GLOW, 'glow');
  const progSnow = makeProgram(VS_SNOW, FS_SNOW, 'snow');
  const progBright = makeProgram(VS_FULL, FS_BRIGHT, 'bright');
  const progBlur = makeProgram(VS_FULL, FS_BLUR, 'blur');
  const progComposite = makeProgram(VS_FULL, FS_COMPOSITE, 'composite');
  for (const [n, p] of Object.entries({ solid: progSolid, foliage: progFoliage, ground: progGround, sky: progSky, glow: progGlow, snow: progSnow, bright: progBright, blur: progBlur, composite: progComposite })) {
    if (!p) console.error('Failed to create program: ' + n);
  }

  // ---------------- textures ----------------
  function makeTexture(source, { srgb = true, flipY = true, repeat = false, mipmap = true } = {}) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return tex;
  }

  // ---------------- scene ----------------
  const scene = XT.buildScene();
  const textures = {
    bark: makeTexture(XT.barkTexture(13), { repeat: true }),
    wrap: makeTexture(scene.wrapAtlas.canvas, { flipY: false, repeat: false })
  };

  // ---------------- mesh upload ----------------
  function uploadMesh(built) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.STATIC_DRAW);
    const stride = 16 * 4;
    const attrs = [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 2, 40], [4, 3, 48], [5, 1, 60]];
    for (const [loc, size, off] of attrs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
    }
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, built.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: built.count };
  }
  for (const m of scene.meshes) {
    const up = uploadMesh(m.built);
    m.vao = up.vao; m.count = up.count;
  }

  // glow sprites
  const glowVerts = new Float32Array(scene.glowData.length * 6 * 10);
  {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    let o = 0;
    for (const g of scene.glowData) {
      for (const c of corners) {
        glowVerts[o++] = g.c[0]; glowVerts[o++] = g.c[1]; glowVerts[o++] = g.c[2];
        glowVerts[o++] = g.col[0]; glowVerts[o++] = g.col[1]; glowVerts[o++] = g.col[2];
        glowVerts[o++] = g.size; glowVerts[o++] = g.phase;
        glowVerts[o++] = c[0]; glowVerts[o++] = c[1];
      }
    }
  }
  const glowVAO = gl.createVertexArray();
  gl.bindVertexArray(glowVAO);
  const glowVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, glowVBO);
  gl.bufferData(gl.ARRAY_BUFFER, glowVerts, gl.STATIC_DRAW);
  {
    const stride = 10 * 4;
    const attrs = [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 2, 32]];
    for (const [loc, size, off] of attrs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
    }
  }
  gl.bindVertexArray(null);
  const glowCount = scene.glowData.length * 6;

  // snow points
  const snowVAO = gl.createVertexArray();
  gl.bindVertexArray(snowVAO);
  const snowVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, snowVBO);
  gl.bufferData(gl.ARRAY_BUFFER, scene.snow.data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);

  // fullscreen triangle
  const fullVAO = gl.createVertexArray();
  gl.bindVertexArray(fullVAO);
  const fullVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fullVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // ---------------- render targets ----------------
  const floatOK = !!gl.getExtension('EXT_color_buffer_float');
  let W = 0, H = 0;
  let msaa = null, sceneRT = null, bloomA = null, bloomB = null;

  function createTexRT(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (floatOK) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fbo, tex, w, h };
  }

  function recreateRTs() {
    W = canvas.width; H = canvas.height;
    if (W === 0 || H === 0) return;
    msaa = null;
    const samples = 4;
    try {
      const colorRB = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, colorRB);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, floatOK ? gl.RGBA16F : gl.RGBA8, W, H);
      const depthRB = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorRB);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) msaa = { fbo };
    } catch (e) { msaa = null; }
    sceneRT = createTexRT(W, H);
    {
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneRT.fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    bloomA = createTexRT(Math.max(1, W >> 1), Math.max(1, H >> 1));
    bloomB = createTexRT(Math.max(1, W >> 1), Math.max(1, H >> 1));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w; canvas.height = h;
      recreateRTs();
    }
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------- camera ----------------
  const FOV = 42 * Math.PI / 180;
  const targetYBase = scene.treeHeight * 0.47;
  let manual = false;
  const view = { theta: 0, elev: 0.17, dist: 0, targetY: targetYBase };
  const params = new URLSearchParams(location.search);
  if (params.has('view')) {
    const v = params.get('view').split(',').map(Number);
    manual = true;
    view.theta = v[0] || 0;
    view.elev = (v[1] !== undefined && !isNaN(v[1])) ? v[1] : 0.17;
    view.dist = v[2] || 0;
    if (v[3] !== undefined && !isNaN(v[3])) view.targetY = v[3];
  }
  window.__setView = o => { manual = true; Object.assign(view, o); };
  window.__auto = () => { manual = false; };
  window.__dbg = { sky: true, meshes: true, snow: true, glow: true, bloom: true };

  const viewMat = new Float32Array(16);
  const projMat = new Float32Array(16);
  let eye = [0, 0, 0], camTarget = [0, 0, 0];

  function fitDist() {
    const aspect = canvas.width / Math.max(1, canvas.height);
    const tanV = Math.tan(FOV / 2);
    const halfH = 6.3, halfW = 4.7;
    const dv = halfH / tanV, dh = halfW / (tanV * aspect);
    return Math.max(dv, dh) * 1.10;
  }

  function updateCamera(t) {
    let theta, elev, dist, ty;
    if (manual) {
      theta = view.theta; elev = view.elev; ty = view.targetY;
      dist = view.dist > 0 ? view.dist : fitDist();
    } else {
      theta = t * 0.055;
      elev = 0.17 + 0.07 * Math.sin(t * 0.13 + 1.2);
      ty = targetYBase + 0.25 * Math.sin(t * 0.09);
      dist = fitDist();
    }
    const ce = Math.cos(elev), se = Math.sin(elev);
    eye = [ce * Math.sin(theta) * dist, ty + se * dist, ce * Math.cos(theta) * dist];
    camTarget = [0, ty, 0];
    XT.mat4.lookAt(viewMat, eye, camTarget, [0, 1, 0]);
    XT.mat4.perspective(projMat, FOV, canvas.width / Math.max(1, canvas.height), 0.1, 300);
  }

  // ---------------- shared uniforms ----------------
  const ambient = [0.060, 0.070, 0.110];
  const fogColor = [0.052, 0.062, 0.112];
  const fogDensity = 0.017;
  const envSky = [0.030, 0.045, 0.100];
  const envHorizon = [0.240, 0.170, 0.080];
  const moonDir = [0.35, 0.75, 0.55];
  const moonColor = [0.10, 0.12, 0.18];
  const lightPos = new Float32Array(24);
  const lightColor = new Float32Array(24);
  scene.heroLights.forEach((l, i) => {
    lightPos[i * 3] = l.pos[0]; lightPos[i * 3 + 1] = l.pos[1]; lightPos[i * 3 + 2] = l.pos[2];
    lightColor[i * 3] = l.color[0]; lightColor[i * 3 + 1] = l.color[1]; lightColor[i * 3 + 2] = l.color[2];
  });

  function setCommon(p, t) {
    gl.uniformMatrix4fv(p.loc('uView'), false, viewMat);
    gl.uniformMatrix4fv(p.loc('uProj'), false, projMat);
    gl.uniform3fv(p.loc('uCamPos'), eye);
    gl.uniform3fv(p.loc('uAmbient'), ambient);
    gl.uniform3fv(p.loc('uFogColor'), fogColor);
    gl.uniform1f(p.loc('uFogDensity'), fogDensity);
    gl.uniform1f(p.loc('uTime'), t);
    gl.uniform3fv(p.loc('uLightPos'), lightPos);
    gl.uniform3fv(p.loc('uLightColor'), lightColor);
    gl.uniform1i(p.loc('uLightCount'), scene.heroLights.length);
    gl.uniform3fv(p.loc('uEnvSky'), envSky);
    gl.uniform3fv(p.loc('uEnvHorizon'), envHorizon);
    gl.uniform3fv(p.loc('uMoonDir'), moonDir);
    gl.uniform3fv(p.loc('uMoonColor'), moonColor);
  }

  function bindTex(unit, tex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  function drawMesh(m, t) {
    const p = m.program === 'foliage' ? progFoliage : m.program === 'ground' ? progGround : progSolid;
    p.use();
    setCommon(p, t);
    const mat = m.material;
    gl.uniform1f(p.loc('uBakedScale'), mat.bakedScale !== undefined ? mat.bakedScale : 1.0);
    if (m.program !== 'ground') {
      gl.uniform1f(p.loc('uUseTex'), mat.tex ? 1 : 0);
      if (mat.tex) { bindTex(0, textures[mat.tex]); gl.uniform1i(p.loc('uTex'), 0); }
      gl.uniform3fv(p.loc('uEmissive'), mat.emissive || [0, 0, 0]);
      gl.uniform1f(p.loc('uSpec'), mat.spec !== undefined ? mat.spec : 0.3);
      gl.uniform1f(p.loc('uShine'), mat.shine !== undefined ? mat.shine : 30);
      gl.uniform1f(p.loc('uEnv'), mat.env !== undefined ? mat.env : 0.2);
      gl.uniform1f(p.loc('uStripe'), mat.stripe ? 1 : 0);
      gl.uniform1f(p.loc('uPattern'), mat.pattern ? 1 : 0);
    }
    gl.bindVertexArray(m.vao);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
  }

  // ---------------- render ----------------
  function fullscreen(prog) {
    prog.use();
    gl.bindVertexArray(fullVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function render(t) {
    const dbg = window.__dbg;
    // ---- scene pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa ? msaa.fbo : sceneRT.fbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.004, 0.006, 0.015, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);

    // sky
    if (dbg.sky !== false) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      progSky.use();
      const fwd = XT.v3.norm(XT.v3.sub(camTarget, eye));
      const right = XT.v3.norm(XT.v3.cross(fwd, [0, 1, 0]));
      const up = XT.v3.cross(right, fwd);
      gl.uniform3fv(progSky.loc('uCamRight'), right);
      gl.uniform3fv(progSky.loc('uCamUp'), up);
      gl.uniform3fv(progSky.loc('uCamFwd'), fwd);
      gl.uniform1f(progSky.loc('uTanHalfFov'), Math.tan(FOV / 2));
      gl.uniform1f(progSky.loc('uAspect'), W / Math.max(1, H));
      gl.uniform1f(progSky.loc('uTime'), t);
      fullscreen(progSky);
    }

    // opaque meshes
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (dbg.meshes !== false) for (const m of scene.meshes) drawMesh(m, t);

    // falling snow (alpha)
    if (dbg.snow !== false) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      progSnow.use();
      gl.uniformMatrix4fv(progSnow.loc('uView'), false, viewMat);
      gl.uniformMatrix4fv(progSnow.loc('uProj'), false, projMat);
      gl.uniform1f(progSnow.loc('uTime'), t);
      gl.uniform1f(progSnow.loc('uProjScale'), H / (2 * Math.tan(FOV / 2)));
      gl.bindVertexArray(snowVAO);
      gl.drawArrays(gl.POINTS, 0, scene.snow.count);
    }

    // glow sprites (additive)
    if (dbg.glow !== false) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      progGlow.use();
      gl.uniformMatrix4fv(progGlow.loc('uView'), false, viewMat);
      gl.uniformMatrix4fv(progGlow.loc('uProj'), false, projMat);
      gl.uniform1f(progGlow.loc('uTime'), t);
      gl.bindVertexArray(glowVAO);
      gl.drawArrays(gl.TRIANGLES, 0, glowCount);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // ---- resolve MSAA ----
    if (msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneRT.fbo);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }

    // ---- bloom ----
    if (dbg.bloom !== false) {
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      gl.viewport(0, 0, bloomA.w, bloomA.h);
      progBright.use();
      bindTex(0, sceneRT.tex);
      gl.uniform1i(progBright.loc('uScene'), 0);
      gl.uniform1f(progBright.loc('uThreshold'), floatOK ? 1.3 : 1.0);
      fullscreen(progBright);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fbo);
      progBlur.use();
      bindTex(0, bloomA.tex);
      gl.uniform1i(progBlur.loc('uTex'), 0);
      gl.uniform2f(progBlur.loc('uDir'), 1 / bloomA.w, 0);
      fullscreen(progBlur);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      bindTex(0, bloomB.tex);
      gl.uniform2f(progBlur.loc('uDir'), 0, 1 / bloomA.h);
      fullscreen(progBlur);
    }

    // ---- composite to screen ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    progComposite.use();
    bindTex(0, sceneRT.tex);
    gl.uniform1i(progComposite.loc('uScene'), 0);
    bindTex(1, bloomA.tex);
    gl.uniform1i(progComposite.loc('uBloom'), 1);
    gl.uniform1f(progComposite.loc('uExposure'), 1.05);
    gl.uniform1f(progComposite.loc('uBloomStrength'), dbg.bloom === false ? 0.0 : 0.45);
    gl.uniform1f(progComposite.loc('uTime'), t);
    gl.uniform2f(progComposite.loc('uRes'), W, H);
    fullscreen(progComposite);
  }

  // ---------------- main loop ----------------
  window.__ready = false;
  window.__frameCount = 0;
  const t0 = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    resize();
    const t = (now - t0) / 1000;
    updateCamera(t);
    render(t);
    window.__frameCount++;
    if (!window.__ready) window.__ready = true;
  }
  requestAnimationFrame(frame);

})(window.XT);
