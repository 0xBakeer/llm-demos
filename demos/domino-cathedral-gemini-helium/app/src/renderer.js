// Pure WebGL2 renderer: shadow mapping, instanced beveled dominoes, procedural PBR-lite lighting,
// analytic cathedral reflections, translucent crystal glass, volumetric sunbeams, dynamic golden
// floor mosaic glow trails, half-res bloom, and ACES filmic tone mapping.

import {
  createArchRib,
  createBeveledBox,
  createBeveledDomino,
  createCrystalPillar,
  createCrystalShard,
  createCylinder,
  createFlutedColumn,
  createLightShaft,
  createPlane,
  createSparkGem,
  createSphere,
  createSweptDeck,
  createTorus,
} from './geometry.js';
import {
  m4Create,
  m4FromTRS,
  m4Invert,
  m4LookAt,
  m4Mul,
  m4Ortho,
  m4Perspective,
  qFromAxisAngle,
  qFromYaw,
  qMul,
  v3Norm,
} from './math.js';
import { DOMINO_D, DOMINO_H, DOMINO_W } from './physics.js';
import { createProceduralTextures } from './textures.js';
import { THEMES } from './themes.js';

const SHADOW_SIZE = 2048;

function compileShader(gl, type, src, label) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    console.error(`Shader compile error [${label}]:`, log);
    throw new Error(`Shader error [${label}]: ${log}`);
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}.vs`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}.fs`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    console.error(`Program link error [${label}]:`, log);
    throw new Error(`Program link error [${label}]: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  const uniforms = {};
  const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(prog, i);
    uniforms[info.name] = gl.getUniformLocation(prog, info.name);
  }
  return { prog, u: uniforms };
}

function makeMeshGPU(gl, mesh) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  const uvBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return {
    vao,
    count: mesh.indices.length,
    indexType: mesh.indexType === 'uint32' ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    posBuf,
    normBuf,
    uvBuf,
    idxBuf,
  };
}

// =============================================================================
// GLSL 300 ES Shaders
// =============================================================================

const COMMON_LIGHTING_GLSL = /* glsl */ `
  vec3 toLin(vec3 c) {
    return pow(max(c, vec3(0.0)), vec3(2.2));
  }

  vec3 evalCathedralEnv(vec3 R, vec3 skyTop, vec3 skyHorizon, vec3 skyBottom, vec3 sunDir, vec3 sunColor) {
    float up = clamp(R.y, -1.0, 1.0);
    vec3 sky = up >= 0.0
      ? mix(skyHorizon, skyTop, pow(up, 0.55))
      : mix(skyHorizon * 0.55, skyBottom * 0.45, pow(-up, 0.65));

    // High-contrast cathedral colonnade & tall sunlit clerestory window softboxes for liquid-chrome spheres!
    float winAz = sin(atan(R.z, R.x) * 4.0);
    float winBand = smoothstep(0.06, 0.24, R.y) * smoothstep(0.76, 0.40, R.y);
    float archRib = smoothstep(-0.2, 0.35, -abs(winAz)) * smoothstep(-0.05, 0.35, R.y);
    float winGlow = smoothstep(0.58, 0.88, abs(winAz)) * winBand;
    sky *= mix(1.0, 0.38, archRib * 0.72);
    sky += sunColor * winGlow * 0.72;

    // Crisp sun specular lobe in reflection
    float sunDot = max(dot(R, sunDir), 0.0);
    sky += sunColor * (pow(sunDot, 64.0) * 1.5 + pow(sunDot, 360.0) * 5.2);
    return sky;
  }

  float ggxDist(float ndh, float rough) {
    float a = max(rough * rough, 0.02);
    float a2 = a * a;
    float d = ndh * ndh * (a2 - 1.0) + 1.0;
    return a2 / max(3.14159265 * d * d, 0.0001);
  }

  float sampleShadowPCF(sampler2D shadowMap, vec4 lightClip, float ndl) {
    vec3 proj = lightClip.xyz / max(lightClip.w, 0.0001);
    proj = proj * 0.5 + 0.5;
    if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 1.0 || proj.z < 0.0) {
      return 1.0;
    }
    float bias = max(0.0014 * (1.0 - ndl), 0.0005);
    vec2 texel = vec2(1.0 / 2048.0);
    float sum = 0.0;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        float d = texture(shadowMap, proj.xy + vec2(float(x), float(y)) * texel * 1.25).r;
        sum += (proj.z - bias <= d) ? 1.0 : 0.0;
      }
    }
    return sum / 9.0;
  }

  vec3 computePBR(
    vec3 N, vec3 V, vec3 albedo, float metallic, float roughness,
    float shadow, vec3 sunDir, vec3 sunColor, float sunInt,
    vec3 ambSky, vec3 ambGround, vec3 rimColor, float rimInt,
    vec3 skyTop, vec3 skyHorizon, vec3 skyBottom
  ) {
    vec3 H = normalize(sunDir + V);
    float ndl = max(dot(N, sunDir), 0.0);
    float ndv = max(dot(N, V), 0.001);
    float ndh = max(dot(N, H), 0.0);
    float hdv = max(dot(H, V), 0.0);

    vec3 F0 = mix(vec3(0.04), albedo, metallic);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - hdv, 5.0);
    float D = ggxDist(ndh, roughness);
    float k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
    float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
    vec3 spec = (D * G * F) / max(4.0 * ndv * ndl, 0.001);

    vec3 kd = (1.0 - F) * (1.0 - metallic);
    vec3 direct = (kd * albedo / 3.14159265 + spec) * sunColor * sunInt * ndl * shadow;

    // Rich hemisphere sky/ground ambient bounce (balanced so shadows hold sumptuous depth!)
    float hemi = N.y * 0.5 + 0.5;
    vec3 ambDiff = mix(ambGround, ambSky, hemi) * albedo * (1.0 - metallic * 0.85) * 0.58;

    // Crisp environment reflection (wet clearcoat glaze + liquid chrome steel!)
    vec3 R = reflect(-V, N);
    vec3 env = evalCathedralEnv(R, skyTop, skyHorizon, skyBottom, sunDir, sunColor);
    float fres = pow(1.0 - ndv, 4.0);
    vec3 Fenv = F0 + (max(vec3(1.0 - roughness), F0) - F0) * fres;
    vec3 ambSpec = env * Fenv * mix(0.42, 1.15, metallic);

    // Subtle warm silhouette rim light separating dark obsidian edges
    float rim = pow(1.0 - ndv, 3.4) * (0.35 + 0.65 * max(dot(N, normalize(vec3(-sunDir.x, 0.35, -sunDir.z))), 0.0));
    vec3 rimCol = rimColor * rim * rimInt * 0.55;

    return direct + ambDiff + ambSpec + rimCol;
  }
`;

const SHADOW_VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}`;

const SHADOW_INST_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=3) in vec4 aCol0;
layout(location=4) in vec4 aCol1;
layout(location=5) in vec4 aCol2;
layout(location=6) in vec4 aCol3;
uniform mat4 uLightVP;
void main() {
  mat4 model = mat4(aCol0, aCol1, aCol2, aCol3);
  gl_Position = uLightVP * model * vec4(aPos, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
void main() {}`;

const SKY_VS = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform mat4 uInvVP;
uniform vec3 uCamPos;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyBottom;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
out vec4 fragColor;

void main() {
  vec4 pFar = uInvVP * vec4(vNdc, 1.0, 1.0);
  vec3 rd = normalize(pFar.xyz / pFar.w - uCamPos);
  float up = clamp(rd.y, -1.0, 1.0);
  vec3 skyT = pow(uSkyTop, vec3(2.2));
  vec3 skyH = pow(uSkyHorizon, vec3(2.2));
  vec3 skyB = pow(uSkyBottom, vec3(2.2));
  vec3 sunC = pow(uSunColor, vec3(2.2));
  vec3 col = up >= 0.0
    ? mix(skyH, skyT, pow(up, 0.56))
    : mix(skyH, skyB, pow(-up, 0.72));

  // Subtle sunlit atmospheric halo around solar zenith
  float sd = max(dot(rd, uSunDir), 0.0);
  col += sunC * (pow(sd, 16.0) * 0.20 + pow(sd, 110.0) * 0.45 + pow(sd, 700.0) * 1.4);

  // Subtle cathedral vaulted ceiling arch bands in far upper sky
  float ring = smoothstep(0.32, 0.36, abs(sin(atan(rd.z, rd.x) * 4.0))) * smoothstep(0.05, 0.45, up);
  col *= mix(1.0, 0.90, ring);

  fragColor = vec4(col, 1.0);
}`;

const SCENE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;

uniform mat4 uVP;
uniform mat4 uModel;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out vec4 vLightClip;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vUv = aUv;
  vLightClip = uLightVP * wp;
  gl_Position = uVP * wp;
}`;

const SCENE_INST_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 aCol0;
layout(location=4) in vec4 aCol1;
layout(location=5) in vec4 aCol2;
layout(location=6) in vec4 aCol3;
layout(location=7) in vec4 aColor;
layout(location=8) in vec4 aMeta; // glow, metallic, roughness, gemSheen

uniform mat4 uVP;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out vec4 vLightClip;
out vec3 vAlbedo;
out vec4 vMeta;

void main() {
  mat4 model = mat4(aCol0, aCol1, aCol2, aCol3);
  vec4 wp = model * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(model) * aNormal);
  vUv = aUv;
  vLightClip = uLightVP * wp;
  vAlbedo = aColor.rgb;
  vMeta = aMeta;
  gl_Position = uVP * wp;
}`;

const SCENE_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in vec4 vLightClip;

uniform vec3 uCamPos;
uniform vec3 uBaseColor;
uniform vec3 uMetalAccent;
uniform float uMetallic;
uniform float uRoughness;
uniform float uTexMode; // 0: marbleLight, 1: marbleDark, 2: brushed, 3: floor, 4: solid/chrome
uniform float uGlowBoost;
uniform float uWorldScale;

uniform sampler2D uTexMarbleLight;
uniform sampler2D uTexMarbleDark;
uniform sampler2D uTexBrushed;
uniform sampler2D uTexMandala;
uniform sampler2D uTexGlow;
uniform sampler2D uShadowMap;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunInt;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uRimColor;
uniform float uRimInt;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyBottom;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uRippleColor;
uniform vec3 uRippleCore;
uniform float uInlayStrength;
uniform vec2 uMandalaCenter;
uniform float uMandalaRadius;
uniform float uGlowBounds;

out vec4 fragColor;
${COMMON_LIGHTING_GLSL}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 albedo = toLin(uBaseColor);
  vec3 metalAcc = toLin(uMetalAccent);
  vec3 sunC = toLin(uSunColor);
  vec3 ambS = toLin(uAmbSky);
  vec3 ambG = toLin(uAmbGround);
  vec3 rimC = toLin(uRimColor);
  vec3 skyT = toLin(uSkyTop);
  vec3 skyH = toLin(uSkyHorizon);
  vec3 skyB = toLin(uSkyBottom);
  vec3 fogC = toLin(uFogColor);
  vec3 ripC = toLin(uRippleColor);
  vec3 ripCore = toLin(uRippleCore);
  float metallic = uMetallic;
  float rough = uRoughness;
  vec3 emissive = vec3(0.0);

  if (uTexMode < 0.5) {
    vec4 s = texture(uTexMarbleLight, vUv);
    albedo *= toLin(s.rgb);
    rough = mix(rough, s.a, 0.55);
  } else if (uTexMode < 1.5) {
    vec4 s = texture(uTexMarbleDark, vUv);
    albedo *= mix(vec3(1.0), toLin(s.rgb) * 1.55, 0.72);
    rough = mix(rough, s.a, 0.50);
  } else if (uTexMode < 2.5) {
    vec4 s = texture(uTexBrushed, vUv);
    albedo *= toLin(s.rgb);
    rough = mix(rough, s.a, 0.65);
  } else if (uTexMode < 3.5) {
    // Architectural Marble Cathedral Floor + Brass Mandala Inlay + Dynamic Kinetic Glow Ripples!
    vec2 tileUv = vWorldPos.xz * 0.14;
    vec4 stone = texture(uTexMarbleLight, tileUv);
    vec2 grid = abs(fract(vWorldPos.xz * 0.25 + 0.5) - 0.5);
    float seam = 1.0 - smoothstep(0.0, 0.015, min(grid.x, grid.y));
    albedo = mix(albedo * toLin(stone.rgb), metalAcc * 0.45, seam * 0.34);
    rough = mix(0.11, 0.28, stone.a * 0.75 + seam * 0.45);

    // Sacred-geometry brass/gold/cobalt mandala inlay map
    vec2 mUv = (vWorldPos.xz - uMandalaCenter) / (uMandalaRadius * 2.0) + 0.5;
    float inlayMask = 0.0;
    if (mUv.x > 0.0 && mUv.x < 1.0 && mUv.y > 0.0 && mUv.y < 1.0) {
      inlayMask = texture(uTexMandala, mUv).a;
      albedo = mix(albedo, metalAcc * 1.15, inlayMask * 0.72 * uInlayStrength);
      metallic = mix(metallic, 0.84, inlayMask * 0.78);
      rough = mix(rough, 0.14, inlayMask * 0.8);
    }

    // Dynamic glowing kinetic ripple mosaic trail left by every fallen domino & rolling sphere!
    vec2 gUv = vWorldPos.xz / (uGlowBounds * 2.0) + 0.5;
    if (gUv.x > 0.0 && gUv.x < 1.0 && gUv.y > 0.0 && gUv.y < 1.0) {
      float gVal = texture(uTexGlow, gUv).r;
      float geomGlow = gVal * (0.62 + inlayMask * 2.45);
      vec3 trailCol = mix(ripC, ripCore, clamp(gVal * 1.25, 0.0, 1.0));
      emissive += trailCol * geomGlow * 1.65;
      albedo += trailCol * gVal * 0.08;
    }

    // Soft radial fade far out beyond the monumental hall floor
    float edgeR = length(vWorldPos.xz);
    float outerFade = smoothstep(28.0, 50.0, edgeR);
    albedo = mix(albedo, fogC, outerFade * 0.85);
    rough = mix(rough, 0.65, outerFade);
  }

  float ndl = max(dot(N, uSunDir), 0.0);
  float shadow = mix(0.18, 1.0, sampleShadowPCF(uShadowMap, vLightClip, ndl));
  vec3 col = computePBR(
    N, V, albedo, metallic, rough, shadow,
    uSunDir, sunC, uSunInt,
    ambS, ambG, rimC, uRimInt,
    skyT, skyH, skyB
  );

  // Subtle grounded contact ambient occlusion near floor plane
  float floorAO = smoothstep(0.0, 0.55, vWorldPos.y);
  col *= mix(0.68, 1.0, floorAO);
  col += emissive + ripC * uGlowBoost * 0.85;

  float dist = length(uCamPos - vWorldPos);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
  col = mix(col, fogC, clamp(fog, 0.0, 0.88));

  fragColor = vec4(col, 1.0);
}`;

const DOMINO_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in vec4 vLightClip;
in vec3 vAlbedo;
in vec4 vMeta; // glow, metallic, roughness, gemSheen

uniform vec3 uCamPos;
uniform sampler2D uTexEmblem;
uniform sampler2D uTexBrushed;
uniform sampler2D uShadowMap;
uniform vec3 uGoldColor;
uniform vec3 uRippleColor;
uniform vec3 uRippleCore;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunInt;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uRimColor;
uniform float uRimInt;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyBottom;
uniform vec3 uFogColor;
uniform float uFogDensity;

out vec4 fragColor;
${COMMON_LIGHTING_GLSL}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);

  float glow = vMeta.x;
  float metallic = vMeta.y;
  float rough = vMeta.z;
  float gemSheen = vMeta.w;

  vec3 domLin = toLin(vAlbedo);
  vec3 goldLin = toLin(uGoldColor);
  vec3 sunC = toLin(uSunColor);
  vec3 ambS = toLin(uAmbSky);
  vec3 ambG = toLin(uAmbGround);
  vec3 rimC = toLin(uRimColor);
  vec3 skyT = toLin(uSkyTop);
  vec3 skyH = toLin(uSkyHorizon);
  vec3 skyB = toLin(uSkyBottom);
  vec3 fogC = toLin(uFogColor);
  vec3 ripC = toLin(uRippleColor);
  vec3 ripCore = toLin(uRippleCore);

  // Delicate architectural cathedral filigree inlay on front/back domino faces!
  float emblem = texture(uTexEmblem, vUv).a;
  vec3 albedo = mix(domLin, goldLin * 1.15, emblem * 0.80);
  metallic = mix(metallic, 0.92, emblem * 0.86);
  rough = mix(rough, 0.18, emblem * 0.8);

  if (metallic > 0.5) {
    float brush = texture(uTexBrushed, vUv * 2.2).r;
    albedo *= (0.86 + brush * 0.22);
  }

  float ndl = max(dot(N, uSunDir), 0.0);
  float shadow = mix(0.22, 1.0, sampleShadowPCF(uShadowMap, vLightClip, ndl));
  vec3 col = computePBR(
    N, V, albedo, metallic, rough, shadow,
    uSunDir, sunC, uSunInt,
    ambS, ambG, rimC, uRimInt,
    skyT, skyH, skyB
  );

  // Subtle translucent jewel edge sheen on ruby & emerald accent dominoes
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += domLin * fres * gemSheen * 0.72;

  // Porcelain clearcoat razor specular sparkle
  vec3 H = normalize(uSunDir + V);
  float cc = pow(max(dot(N, H), 0.0), 160.0) * shadow * 0.52;
  col += sunC * cc;

  // Warm kinetic edge glow when freshly struck or rebuilding!
  col += mix(ripC, ripCore, 0.45) * glow * (0.28 + fres * 0.85);

  float dist = length(uCamPos - vWorldPos);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
  col = mix(col, fogC, clamp(fog, 0.0, 0.88));

  fragColor = vec4(col, 1.0);
}`;

const GLASS_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in vec4 vLightClip;

uniform vec3 uCamPos;
uniform vec3 uGlassTint;
uniform vec3 uGlassRim;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyBottom;
uniform float uOpacity;
uniform float uGlowBoost;

out vec4 fragColor;
${COMMON_LIGHTING_GLSL}

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);
  float ndv = max(dot(N, V), 0.0);
  float fres = pow(1.0 - ndv, 2.2);

  vec3 gTint = toLin(uGlassTint);
  vec3 gRim = toLin(uGlassRim);
  vec3 sunC = toLin(uSunColor);
  vec3 R = reflect(-V, N);
  vec3 env = evalCathedralEnv(R, toLin(uSkyTop), toLin(uSkyHorizon), toLin(uSkyBottom), uSunDir, sunC);
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 120.0) * 2.8;

  vec3 col = mix(gTint * 0.78, gRim, fres * 0.70) * 0.9 + env * (0.40 + fres * 0.65) + sunC * spec;
  col += gRim * uGlowBoost * 0.75;
  float alpha = clamp(uOpacity + fres * 0.54 + spec * 0.25, 0.24, 0.96);
  fragColor = vec4(col, alpha);
}`;

const BEAM_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;

uniform vec3 uCamPos;
uniform vec3 uBeamColor;
uniform float uBeamIntensity;
uniform float uTime;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  // Silky edge falloff so volumetric cones never show sharp edges
  float fres = pow(abs(dot(N, V)), 2.2);
  float vertFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.32, vUv.y);
  float pulse = 0.88 + 0.12 * sin(uTime * 0.65 + vWorldPos.z * 0.22);
  float alpha = fres * vertFade * uBeamIntensity * pulse;
  vec3 bc = pow(max(uBeamColor, vec3(0.0)), vec3(2.2));
  fragColor = vec4(bc * alpha * 1.45, alpha);
}`;

const SPARK_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=3) in vec4 aInstPosScale;
layout(location=4) in vec4 aInstColorAlpha;

uniform mat4 uVP;
out vec4 vColor;

void main() {
  vec3 wp = aPos * aInstPosScale.w + aInstPosScale.xyz;
  vColor = aInstColorAlpha;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const SPARK_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main() {
  fragColor = vec4(vColor.rgb * vColor.a, vColor.a);
}`;

const SHOCK_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
uniform vec3 uRippleColor;
uniform vec3 uRippleCore;
uniform float uAlpha;
out vec4 fragColor;
void main() {
  vec3 col = mix(uRippleColor, uRippleCore, 0.65) * 2.2 * uAlpha;
  fragColor = vec4(col, uAlpha);
}`;

const FULLSCREEN_VS = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
out vec4 fragColor;
void main() {
  vec3 c = texture(uSrc, vUv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = smoothstep(0.92, 1.55, lum);
  fragColor = vec4(c * soft * 0.55, 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uDir;
out vec4 fragColor;
void main() {
  vec3 sum = texture(uSrc, vUv).rgb * 0.227027;
  sum += texture(uSrc, vUv + uDir * 1.3846).rgb * 0.316216;
  sum += texture(uSrc, vUv - uDir * 1.3846).rgb * 0.316216;
  sum += texture(uSrc, vUv + uDir * 3.2307).rgb * 0.070270;
  sum += texture(uSrc, vUv - uDir * 3.2307).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure;
out vec4 fragColor;

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 col = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * 0.52;
  col *= uExposure;
  col = acesFilm(col);
  // Subtle museum lens vignette
  vec2 d = vUv - 0.5;
  float vig = 1.0 - dot(d, d) * 0.36;
  col *= clamp(vig, 0.76, 1.0);
  // Linear -> sRGB gamma
  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}`;

// =============================================================================
// Renderer Class
// =============================================================================

export class CathedralRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    if (!gl) {
      throw new Error('WebGL2 unavailable');
    }
    this.gl = gl;
    this.theme = THEMES.marble;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    this.textures = createProceduralTextures(gl);
    this._initPrograms();
    this._initMeshes();
    this._initShadowFBO();
    this._initPostFBOs(640, 360);

    this.staticItems = [];
    this.dynamicDeckMeshes = [];
    this.beams = [];
    this.mandalaCenter = [0, 6.2];
    this.mandalaRadius = 8.4;

    this.viewMat = m4Create();
    this.projMat = m4Create();
    this.vpMat = m4Create();
    this.invVpMat = m4Create();
    this.lightViewMat = m4Create();
    this.lightProjMat = m4Create();
    this.lightVpMat = m4Create();
    this.tmpMat = m4Create();

    // Instanced buffer capacities
    this.maxDominoInst = 1024;
    this.maxSparkInst = 520;
    this.sparkData = new Float32Array(this.maxSparkInst * 8);
    this.colorUpload = new Float32Array(this.maxDominoInst * 4);
    this._initDominoInstancedVAO();
    this._initSparkInstancedVAO();
  }

  _initPrograms() {
    const gl = this.gl;
    this.pShadow = createProgram(gl, SHADOW_VS, SHADOW_FS, 'shadow');
    this.pShadowInst = createProgram(gl, SHADOW_INST_VS, SHADOW_FS, 'shadowInst');
    this.pSky = createProgram(gl, SKY_VS, SKY_FS, 'sky');
    this.pScene = createProgram(gl, SCENE_VS, SCENE_FS, 'scene');
    this.pDomino = createProgram(gl, SCENE_INST_VS, DOMINO_FS, 'domino');
    this.pGlass = createProgram(gl, SCENE_VS, GLASS_FS, 'glass');
    this.pBeam = createProgram(gl, SCENE_VS, BEAM_FS, 'beam');
    this.pShock = createProgram(gl, SCENE_VS, SHOCK_FS, 'shock');
    this.pSpark = createProgram(gl, SPARK_VS, SPARK_FS, 'spark');
    this.pBright = createProgram(gl, FULLSCREEN_VS, BRIGHT_FS, 'bright');
    this.pBlur = createProgram(gl, FULLSCREEN_VS, BLUR_FS, 'blur');
    this.pComp = createProgram(gl, FULLSCREEN_VS, COMPOSITE_FS, 'comp');
  }

  _initMeshes() {
    const gl = this.gl;
    this.mDomino = makeMeshGPU(gl, createBeveledDomino(DOMINO_W, DOMINO_H, DOMINO_D));
    this.mBox = makeMeshGPU(gl, createBeveledBox(1, 1, 1, 0.028, 1, false));
    this.mColumn = makeMeshGPU(gl, createFlutedColumn(1, 1, 14));
    this.mArch = makeMeshGPU(gl, createArchRib(4.2, 0.56, 0.72, 22));
    this.mSphere = makeMeshGPU(gl, createSphere(1, 22, 28));
    this.mCylinder = makeMeshGPU(gl, createCylinder(1, 1, 1, 18, true));
    this.mTorus = makeMeshGPU(gl, createTorus(1.0, 0.045, 56, 12));
    this.mPillar = makeMeshGPU(gl, createCrystalPillar(1.0, 1.0, 6));
    this.mShards = [
      makeMeshGPU(gl, createCrystalShard(11, 0.28)),
      makeMeshGPU(gl, createCrystalShard(29, 0.24)),
      makeMeshGPU(gl, createCrystalShard(47, 0.30)),
    ];
    this.mFloor = makeMeshGPU(gl, createPlane(130));
    this.mBeam = makeMeshGPU(gl, createLightShaft(1.05, 3.8, 22.0, 20));
    this.mSpark = makeMeshGPU(gl, createSparkGem());

    // Fullscreen triangle/quad for sky & post-processing
    const qVao = gl.createVertexArray();
    gl.bindVertexArray(qVao);
    const qBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.quadVao = qVao;
  }

  _initDominoInstancedVAO() {
    const gl = this.gl;
    gl.bindVertexArray(this.mDomino.vao);

    this.domMatBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.domMatBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.maxDominoInst * 16 * 4, gl.DYNAMIC_DRAW);
    for (let c = 0; c < 4; c++) {
      const loc = 3 + c;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 64, c * 16);
      gl.vertexAttribDivisor(loc, 1);
    }

    this.domColBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.domColBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.maxDominoInst * 4 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(7, 1);

    this.domMetaBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.domMetaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.maxDominoInst * 4 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(8, 1);

    gl.bindVertexArray(null);
  }

  _initSparkInstancedVAO() {
    const gl = this.gl;
    gl.bindVertexArray(this.mSpark.vao);
    this.sparkBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.maxSparkInst * 8 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(null);
  }

  _initShadowFBO() {
    const gl = this.gl;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _makeColorFBO(w, h, withDepth = false) {
    const gl = this.gl;
    if (this.useHalfFloat === undefined) {
      this.useHalfFloat = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.useHalfFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let depthRb = null;
    if (withDepth) {
      depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    }
    if (this.useHalfFloat && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      this.useHalfFloat = false;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, depthRb, w, h };
  }

  _initPostFBOs(w, h) {
    const gl = this.gl;
    const cleanup = (obj) => {
      if (!obj) return;
      gl.deleteFramebuffer(obj.fbo);
      gl.deleteTexture(obj.tex);
      if (obj.depthRb) gl.deleteRenderbuffer(obj.depthRb);
    };
    cleanup(this.sceneFBO);
    cleanup(this.bloomA);
    cleanup(this.bloomB);

    this.sceneFBO = this._makeColorFBO(w, h, true);
    const bw = Math.max(2, w >> 1);
    const bh = Math.max(2, h >> 1);
    this.bloomA = this._makeColorFBO(bw, bh, false);
    this.bloomB = this._makeColorFBO(bw, bh, false);
  }

  resize(cssWidth, cssHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(cssWidth * dpr));
    const h = Math.max(2, Math.floor(cssHeight * dpr));
    if (w === this.width && h === this.height && dpr === this.dpr) return;
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = w;
    this.canvas.height = h;
    this._initPostFBOs(w, h);
  }

  setTheme(themeObj) {
    this.theme = themeObj;
  }

  loadScene(sceneData) {
    const gl = this.gl;
    // Free any previously built custom swept viaduct buffers
    for (const dm of this.dynamicDeckMeshes) {
      gl.deleteVertexArray(dm.vao);
      gl.deleteBuffer(dm.posBuf);
      gl.deleteBuffer(dm.normBuf);
      gl.deleteBuffer(dm.uvBuf);
      gl.deleteBuffer(dm.idxBuf);
    }
    this.dynamicDeckMeshes = [];
    this.staticItems = [];
    this.beams = sceneData.beams || [];

    if (sceneData.id === 'cathedral') {
      this.mandalaCenter = [0, 6.2];
      this.mandalaRadius = 8.4;
    } else if (sceneData.id === 'bridges') {
      this.mandalaCenter = [0, 0];
      this.mandalaRadius = 9.8;
    } else {
      this.mandalaCenter = [0, 0];
      this.mandalaRadius = 11.4;
    }

    for (const m of sceneData.staticMeshes) {
      if (m.kind === 'sweptDeck') {
        const meshGPU = makeMeshGPU(gl, createSweptDeck(m.samples, m.width, m.thickness, m.curbH, m.curbW));
        this.dynamicDeckMeshes.push(meshGPU);
        this.staticItems.push({
          mesh: meshGPU,
          mat: m.mat,
          model: m4Create(),
        });
      } else {
        let mesh = this.mBox;
        if (m.kind === 'column') mesh = this.mColumn;
        else if (m.kind === 'arch') mesh = this.mArch;
        else if (m.kind === 'torus') mesh = this.mTorus;
        else if (m.kind === 'sphere') mesh = this.mSphere;

        let q = qFromYaw(m.yaw || 0);
        if (m.rotX) q = qMul(q, qFromAxisAngle([1, 0, 0], m.rotX));
        const model = m4Create();
        m4FromTRS(m.pos, q, m.scale || [1, 1, 1], model);
        this.staticItems.push({ mesh, mat: m.mat, model });
      }
    }
  }

  _updateGlowCanvas(world) {
    const ctx = this.textures.glowCtx;
    const size = this.textures.glowCanvas.width;
    const bounds = world.sceneBounds;

    if (world.clearGlowRequested) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, size, size);
      world.clearGlowRequested = false;
      world.dirtyGlow = true;
    }

    if (world.rebuildActive) {
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, 0, size, size);
      world.dirtyGlow = true;
    }

    if (world.ripples.length > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const r of world.ripples) {
        const u = ((r.x / (bounds * 2)) + 0.5) * size;
        const v = ((r.z / (bounds * 2)) + 0.5) * size;
        const rad = (r.radius / (bounds * 2)) * size;
        const t = r.age / r.duration;
        const alpha = (1.0 - t) * 0.14 * r.intensity;
        if (alpha <= 0.005 || rad < 0.5) continue;
        const grad = ctx.createRadialGradient(u, v, rad * 0.15, u, v, rad);
        const aStr = Math.min(0.45, alpha).toFixed(3);
        grad.addColorStop(0.0, `rgba(255,255,255,${aStr})`);
        grad.addColorStop(0.55, `rgba(180,180,180,${(alpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1.0, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(u, v, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      world.dirtyGlow = true;
    }

    if (world.dirtyGlow) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.textures.glowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.textures.glowCanvas);
      gl.bindTexture(gl.TEXTURE_2D, null);
      world.dirtyGlow = false;
    }
  }

  _bindLightingUniforms(u, sunDir, camPos) {
    const gl = this.gl;
    const th = this.theme;
    gl.uniform3fv(u.uCamPos, camPos);
    gl.uniform3fv(u.uSunDir, sunDir);
    gl.uniform3fv(u.uSunColor, th.sunColor);
    if (u.uSunInt) gl.uniform1f(u.uSunInt, th.sunIntensity);
    if (u.uAmbSky) gl.uniform3fv(u.uAmbSky, th.ambientSky);
    if (u.uAmbGround) gl.uniform3fv(u.uAmbGround, th.ambientGround);
    if (u.uRimColor) gl.uniform3fv(u.uRimColor, th.rimColor);
    if (u.uRimInt) gl.uniform1f(u.uRimInt, th.rimIntensity);
    gl.uniform3fv(u.uSkyTop, th.skyTop);
    gl.uniform3fv(u.uSkyHorizon, th.skyHorizon);
    gl.uniform3fv(u.uSkyBottom, th.skyBottom);
    if (u.uFogColor) gl.uniform3fv(u.uFogColor, th.fogColor);
    if (u.uFogDensity) gl.uniform1f(u.uFogDensity, th.fogDensity);
  }

  _materialProps(matName) {
    const th = this.theme;
    if (matName === 'stoneLight') return { color: th.stoneLight, metal: 0.04, rough: 0.22, texMode: 0.0 };
    if (matName === 'stoneDark') return { color: th.stoneDark, metal: 0.08, rough: 0.14, texMode: 1.0 };
    if (matName === 'stoneMid') return { color: th.stoneMid, metal: 0.05, rough: 0.28, texMode: 0.0 };
    if (matName === 'metalPrimary') return { color: th.metalPrimary, metal: 0.94, rough: 0.22, texMode: 2.0 };
    if (matName === 'metalSecondary') return { color: th.metalSecondary, metal: 0.88, rough: 0.25, texMode: 2.0 };
    return { color: th.stoneLight, metal: 0.04, rough: 0.22, texMode: 0.0 };
  }

  render(world, camera, realTime) {
    const gl = this.gl;
    const th = this.theme;
    const sunDir = v3Norm(th.sunDir);

    this._updateGlowCanvas(world);

    // Ensure instanced GPU capacity grows if user draws lots of dominoes
    const nDom = world.dominoes.length;
    if (nDom > this.maxDominoInst) {
      this.maxDominoInst = Math.max(nDom + 256, this.maxDominoInst * 2);
      this.colorUpload = new Float32Array(this.maxDominoInst * 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.domMatBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.maxDominoInst * 64, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.domColBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.maxDominoInst * 16, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.domMetaBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.maxDominoInst * 16, gl.DYNAMIC_DRAW);
    }

    // Upload active domino instance matrices, colors & glow meta
    const pal = th.dominoPalette;
    for (let i = 0; i < nDom; i++) {
      const c = pal[world.dominoes[i].colorKey] || pal.ivory;
      this.colorUpload[i * 4 + 0] = c[0];
      this.colorUpload[i * 4 + 1] = c[1];
      this.colorUpload[i * 4 + 2] = c[2];
      this.colorUpload[i * 4 + 3] = 1.0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.domMatBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, world.dominoMatrices.subarray(0, nDom * 16));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.domColBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.colorUpload.subarray(0, nDom * 4));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.domMetaBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, world.dominoMeta.subarray(0, nDom * 4));

    // Camera matrices
    const aspect = this.width / Math.max(1, this.height);
    m4Perspective((44 * Math.PI) / 180, aspect, 0.3, 180, this.projMat);
    m4LookAt(camera.eye, camera.target, [0, 1, 0], this.viewMat);
    m4Mul(this.projMat, this.viewMat, this.vpMat);
    m4Invert(this.vpMat, this.invVpMat);

    // Light shadow matrices tightly framing the monument
    const lightEye = [sunDir[0] * 38, sunDir[1] * 38 + 2, sunDir[2] * 38];
    m4LookAt(lightEye, [0, 1.2, 0.5], [0, 1, 0], this.lightViewMat);
    m4Ortho(-20, 20, -21, 21, 6, 82, this.lightProjMat);
    m4Mul(this.lightProjMat, this.lightViewMat, this.lightVpMat);

    // =========================================================================
    // PASS 1: Real-Time Shadow Map
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.pShadow.prog);
    gl.uniformMatrix4fv(this.pShadow.u.uLightVP, false, this.lightVpMat);

    for (const item of this.staticItems) {
      if (item.mat === 'glass') continue;
      gl.uniformMatrix4fv(this.pShadow.u.uModel, false, item.model);
      gl.bindVertexArray(item.mesh.vao);
      gl.drawElements(gl.TRIANGLES, item.mesh.count, item.mesh.indexType, 0);
    }

    // Dynamic spheres
    gl.bindVertexArray(this.mSphere.vao);
    for (const sp of world.spheres) {
      if (!sp.active) continue;
      m4FromTRS(sp.pos, sp.quat, [sp.radius, sp.radius, sp.radius], this.tmpMat);
      gl.uniformMatrix4fv(this.pShadow.u.uModel, false, this.tmpMat);
      gl.drawElements(gl.TRIANGLES, this.mSphere.count, this.mSphere.indexType, 0);
    }

    // Dynamic levers
    gl.bindVertexArray(this.mBox.vao);
    for (const lv of world.levers) {
      const q = qMul(qFromYaw(lv.yaw), qFromAxisAngle([1, 0, 0], lv.angle));
      m4FromTRS(lv.pivot, q, [lv.width, lv.thickness, lv.length], this.tmpMat);
      gl.uniformMatrix4fv(this.pShadow.u.uModel, false, this.tmpMat);
      gl.drawElements(gl.TRIANGLES, this.mBox.count, this.mBox.indexType, 0);
    }

    // Dynamic pendulums (bob)
    gl.bindVertexArray(this.mSphere.vao);
    for (const p of world.pendulums) {
      m4FromTRS(p.bobPos, [0, 0, 0, 1], [p.bobRadius, p.bobRadius, p.bobRadius], this.tmpMat);
      gl.uniformMatrix4fv(this.pShadow.u.uModel, false, this.tmpMat);
      gl.drawElements(gl.TRIANGLES, this.mSphere.count, this.mSphere.indexType, 0);
    }

    // Instanced dominoes shadow pass
    if (nDom > 0) {
      gl.useProgram(this.pShadowInst.prog);
      gl.uniformMatrix4fv(this.pShadowInst.u.uLightVP, false, this.lightVpMat);
      gl.bindVertexArray(this.mDomino.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.mDomino.count, this.mDomino.indexType, 0, nDom);
    }

    // =========================================================================
    // PASS 2: Full Lit Cathedral Scene -> sceneFBO
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(th.fogColor[0], th.fogColor[1], th.fogColor[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 2a. Atmospheric Sky Dome
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.pSky.prog);
    gl.uniformMatrix4fv(this.pSky.u.uInvVP, false, this.invVpMat);
    gl.uniform3fv(this.pSky.u.uCamPos, camera.eye);
    gl.uniform3fv(this.pSky.u.uSkyTop, th.skyTop);
    gl.uniform3fv(this.pSky.u.uSkyHorizon, th.skyHorizon);
    gl.uniform3fv(this.pSky.u.uSkyBottom, th.skyBottom);
    gl.uniform3fv(this.pSky.u.uSunDir, sunDir);
    gl.uniform3fv(this.pSky.u.uSunColor, th.sunColor);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Bind shared textures for scene
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.textures.marbleLight);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.textures.marbleDark);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.textures.brushed);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.textures.mandala);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.textures.glowTex);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.textures.dominoEmblem);

    // 2b. Cathedral Marble Floor + Architecture + Chrome Spheres + Levers + Pendulums
    gl.useProgram(this.pScene.prog);
    const u = this.pScene.u;
    gl.uniformMatrix4fv(u.uVP, false, this.vpMat);
    gl.uniformMatrix4fv(u.uLightVP, false, this.lightVpMat);
    gl.uniform1i(u.uTexMarbleLight, 0);
    gl.uniform1i(u.uTexMarbleDark, 1);
    gl.uniform1i(u.uTexBrushed, 2);
    gl.uniform1i(u.uTexMandala, 3);
    gl.uniform1i(u.uTexGlow, 4);
    gl.uniform1i(u.uShadowMap, 5);
    gl.uniform3fv(u.uMetalAccent, th.floorAccent);
    gl.uniform3fv(u.uRippleColor, th.rippleColor);
    gl.uniform3fv(u.uRippleCore, th.rippleCore);
    gl.uniform1f(u.uInlayStrength, th.inlayStrength);
    gl.uniform2fv(u.uMandalaCenter, this.mandalaCenter);
    gl.uniform1f(u.uMandalaRadius, this.mandalaRadius);
    gl.uniform1f(u.uGlowBounds, world.sceneBounds);
    this._bindLightingUniforms(u, sunDir, camera.eye);

    // Floor plane
    m4FromTRS([0, 0, 0], [0, 0, 0, 1], [1, 1, 1], this.tmpMat);
    gl.uniformMatrix4fv(u.uModel, false, this.tmpMat);
    gl.uniform3fv(u.uBaseColor, th.floorBase);
    gl.uniform1f(u.uMetallic, 0.04);
    gl.uniform1f(u.uRoughness, 0.16);
    gl.uniform1f(u.uTexMode, 3.0);
    gl.uniform1f(u.uGlowBoost, 0.0);
    gl.bindVertexArray(this.mFloor.vao);
    gl.drawElements(gl.TRIANGLES, this.mFloor.count, this.mFloor.indexType, 0);

    // Opaque static monument architecture
    for (const item of this.staticItems) {
      if (item.mat === 'glass') continue;
      const p = this._materialProps(item.mat);
      gl.uniformMatrix4fv(u.uModel, false, item.model);
      gl.uniform3fv(u.uBaseColor, p.color);
      gl.uniform1f(u.uMetallic, p.metal);
      gl.uniform1f(u.uRoughness, p.rough);
      gl.uniform1f(u.uTexMode, p.texMode);
      gl.uniform1f(u.uGlowBoost, 0.0);
      gl.bindVertexArray(item.mesh.vao);
      gl.drawElements(gl.TRIANGLES, item.mesh.count, item.mesh.indexType, 0);
    }

    // Gleaming mirror-chrome steel spheres
    gl.bindVertexArray(this.mSphere.vao);
    for (const sp of world.spheres) {
      if (!sp.active) continue;
      m4FromTRS(sp.pos, sp.quat, [sp.radius, sp.radius, sp.radius], this.tmpMat);
      gl.uniformMatrix4fv(u.uModel, false, this.tmpMat);
      gl.uniform3fv(u.uBaseColor, th.steelSphere);
      gl.uniform1f(u.uMetallic, 0.99);
      gl.uniform1f(u.uRoughness, 0.07);
      gl.uniform1f(u.uTexMode, 4.0);
      gl.uniform1f(u.uGlowBoost, sp.glow * 0.5);
      gl.drawElements(gl.TRIANGLES, this.mSphere.count, this.mSphere.indexType, 0);
    }

    // Seesaw / Catapult levers
    gl.bindVertexArray(this.mBox.vao);
    for (const lv of world.levers) {
      const q = qMul(qFromYaw(lv.yaw), qFromAxisAngle([1, 0, 0], lv.angle));
      m4FromTRS(lv.pivot, q, [lv.width, lv.thickness, lv.length], this.tmpMat);
      gl.uniformMatrix4fv(u.uModel, false, this.tmpMat);
      gl.uniform3fv(u.uBaseColor, th.metalPrimary);
      gl.uniform1f(u.uMetallic, 0.90);
      gl.uniform1f(u.uRoughness, 0.24);
      gl.uniform1f(u.uTexMode, 2.0);
      gl.uniform1f(u.uGlowBoost, lv.glow * 0.65);
      gl.drawElements(gl.TRIANGLES, this.mBox.count, this.mBox.indexType, 0);
    }

    // Ornate swinging pendulums (rod + bob + halo ring)
    for (const p of world.pendulums) {
      // Rod midpoint
      const mid = [
        (p.pivot[0] + p.bobPos[0]) * 0.5,
        (p.pivot[1] + p.bobPos[1]) * 0.5,
        (p.pivot[2] + p.bobPos[2]) * 0.5,
      ];
      const rq = qMul(qFromYaw(p.yaw), qFromAxisAngle([0, 0, 1], p.angle));
      m4FromTRS(mid, rq, [0.055, p.length, 0.055], this.tmpMat);
      gl.uniformMatrix4fv(u.uModel, false, this.tmpMat);
      gl.uniform3fv(u.uBaseColor, th.metalPrimary);
      gl.uniform1f(u.uMetallic, 0.94);
      gl.uniform1f(u.uRoughness, 0.2);
      gl.uniform1f(u.uTexMode, 2.0);
      gl.uniform1f(u.uGlowBoost, 0.0);
      gl.bindVertexArray(this.mCylinder.vao);
      gl.drawElements(gl.TRIANGLES, this.mCylinder.count, this.mCylinder.indexType, 0);

      // Ornate gold bob sphere
      m4FromTRS(p.bobPos, rq, [p.bobRadius, p.bobRadius * 0.85, p.bobRadius], this.tmpMat);
      gl.uniformMatrix4fv(u.uModel, false, this.tmpMat);
      gl.uniform3fv(u.uBaseColor, th.metalPrimary);
      gl.uniform1f(u.uMetallic, 0.98);
      gl.uniform1f(u.uRoughness, 0.11);
      gl.uniform1f(u.uTexMode, 4.0);
      gl.bindVertexArray(this.mSphere.vao);
      gl.drawElements(gl.TRIANGLES, this.mSphere.count, this.mSphere.indexType, 0);

      // Decorative halo ring around bob
      m4FromTRS(p.bobPos, qMul(rq, qFromAxisAngle([1, 0, 0], Math.PI * 0.5)), [p.bobRadius * 1.48, p.bobRadius * 1.48, p.bobRadius * 1.48], this.tmpMat);
      gl.uniformMatrix4fv(u.uModel, false, this.tmpMat);
      gl.bindVertexArray(this.mTorus.vao);
      gl.drawElements(gl.TRIANGLES, this.mTorus.count, this.mTorus.indexType, 0);
    }

    // 2c. Instanced Precision-Beveled Dominoes (single draw call!)
    if (nDom > 0) {
      gl.useProgram(this.pDomino.prog);
      const ud = this.pDomino.u;
      gl.uniformMatrix4fv(ud.uVP, false, this.vpMat);
      gl.uniformMatrix4fv(ud.uLightVP, false, this.lightVpMat);
      gl.uniform1i(ud.uTexEmblem, 6);
      gl.uniform1i(ud.uTexBrushed, 2);
      gl.uniform1i(ud.uShadowMap, 5);
      gl.uniform3fv(ud.uGoldColor, th.metalPrimary);
      gl.uniform3fv(ud.uRippleColor, th.rippleColor);
      gl.uniform3fv(ud.uRippleCore, th.rippleCore);
      this._bindLightingUniforms(ud, sunDir, camera.eye);
      gl.bindVertexArray(this.mDomino.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.mDomino.count, this.mDomino.indexType, 0, nDom);
    }

    // 2d. Translucent Glass Elements (Crystal Pillars, Shattered Shards, Glass Chutes)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.pGlass.prog);
    const ug = this.pGlass.u;
    gl.uniformMatrix4fv(ug.uVP, false, this.vpMat);
    gl.uniformMatrix4fv(ug.uLightVP, false, this.lightVpMat);
    gl.uniform3fv(ug.uCamPos, camera.eye);
    gl.uniform3fv(ug.uGlassTint, th.glassTint);
    gl.uniform3fv(ug.uGlassRim, th.glassRim);
    gl.uniform3fv(ug.uSunDir, sunDir);
    gl.uniform3fv(ug.uSunColor, th.sunColor);
    gl.uniform3fv(ug.uSkyTop, th.skyTop);
    gl.uniform3fv(ug.uSkyHorizon, th.skyHorizon);
    gl.uniform3fv(ug.uSkyBottom, th.skyBottom);

    // Glass static items (chutes, halo rings)
    gl.uniform1f(ug.uOpacity, 0.34);
    gl.uniform1f(ug.uGlowBoost, 0.08);
    for (const item of this.staticItems) {
      if (item.mat !== 'glass') continue;
      gl.uniformMatrix4fv(ug.uModel, false, item.model);
      gl.bindVertexArray(item.mesh.vao);
      gl.drawElements(gl.TRIANGLES, item.mesh.count, item.mesh.indexType, 0);
    }

    // Intact Crystal Pillars
    gl.bindVertexArray(this.mPillar.vao);
    for (const pl of world.pillars) {
      if (!pl.intact) continue;
      m4FromTRS([pl.basePos[0], pl.basePos[1] + pl.height * 0.5, pl.basePos[2]], qFromYaw(pl.yaw), [pl.radius, pl.height, pl.radius], this.tmpMat);
      gl.uniformMatrix4fv(ug.uModel, false, this.tmpMat);
      gl.uniform1f(ug.uOpacity, 0.42);
      gl.uniform1f(ug.uGlowBoost, 0.16 + pl.glow * 0.6);
      gl.drawElements(gl.TRIANGLES, this.mPillar.count, this.mPillar.indexType, 0);
    }

    // Tumbling Shattered Crystal Shards
    for (const sh of world.shards) {
      const m = this.mShards[sh.variant % this.mShards.length];
      m4FromTRS(sh.pos, sh.quat, [sh.scale, sh.scale, sh.scale], this.tmpMat);
      gl.uniformMatrix4fv(ug.uModel, false, this.tmpMat);
      gl.uniform1f(ug.uOpacity, 0.58);
      gl.uniform1f(ug.uGlowBoost, 0.42);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, m.indexType, 0);
    }

    // 2e. Additive Volumetric Golden Sunbeams, Shockwave Ring & Sparkle Motes
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(this.pBeam.prog);
    gl.uniformMatrix4fv(this.pBeam.u.uVP, false, this.vpMat);
    gl.uniformMatrix4fv(this.pBeam.u.uLightVP, false, this.lightVpMat);
    gl.uniform3fv(this.pBeam.u.uCamPos, camera.eye);
    gl.uniform3fv(this.pBeam.u.uBeamColor, th.beamColor);
    gl.uniform1f(this.pBeam.u.uBeamIntensity, th.beamIntensity);
    gl.uniform1f(this.pBeam.u.uTime, realTime);
    gl.bindVertexArray(this.mBeam.vao);
    for (const b of this.beams) {
      let q = qFromAxisAngle([0, 0, 1], b.rot[2] || 0);
      q = qMul(q, qFromAxisAngle([1, 0, 0], b.rot[0] || 0));
      m4FromTRS(b.pos, q, b.scale || [1, 1, 1], this.tmpMat);
      gl.uniformMatrix4fv(this.pBeam.u.uModel, false, this.tmpMat);
      gl.drawElements(gl.TRIANGLES, this.mBeam.count, this.mBeam.indexType, 0);
    }

    // Expanding radial kinetic Shockwave ring
    if (world.shockwave && world.shockwave.active) {
      const sw = world.shockwave;
      const t = sw.age / sw.duration;
      const alpha = Math.pow(1.0 - t, 1.4) * 0.95;
      gl.useProgram(this.pShock.prog);
      gl.uniformMatrix4fv(this.pShock.u.uVP, false, this.vpMat);
      gl.uniformMatrix4fv(this.pShock.u.uLightVP, false, this.lightVpMat);
      gl.uniform3fv(this.pShock.u.uRippleColor, th.rippleColor);
      gl.uniform3fv(this.pShock.u.uRippleCore, th.rippleCore);
      gl.uniform1f(this.pShock.u.uAlpha, alpha);
      m4FromTRS([sw.center[0], 0.42, sw.center[2]], [0, 0, 0, 1], [sw.radius, 0.8 + t * 2.5, sw.radius], this.tmpMat);
      gl.uniformMatrix4fv(this.pShock.u.uModel, false, this.tmpMat);
      gl.bindVertexArray(this.mTorus.vao);
      gl.drawElements(gl.TRIANGLES, this.mTorus.count, this.mTorus.indexType, 0);
    }

    // Ambient sunlit dust motes + burst sparkle particles (single instanced call)
    let sc = 0;
    const scColor = th.sparkColor;
    for (const m of world.ambientDust) {
      if (sc >= this.maxSparkInst) break;
      const o = sc * 8;
      this.sparkData[o + 0] = m.x;
      this.sparkData[o + 1] = m.y;
      this.sparkData[o + 2] = m.z;
      this.sparkData[o + 3] = m.size;
      this.sparkData[o + 4] = th.beamColor[0];
      this.sparkData[o + 5] = th.beamColor[1];
      this.sparkData[o + 6] = th.beamColor[2];
      this.sparkData[o + 7] = 0.25 + 0.25 * Math.sin(m.phase * 1.4);
      sc++;
    }
    for (const p of world.particles) {
      if (sc >= this.maxSparkInst) break;
      const lifeFade = Math.max(0, 1.0 - p.life / p.maxLife);
      const o = sc * 8;
      this.sparkData[o + 0] = p.pos[0];
      this.sparkData[o + 1] = p.pos[1];
      this.sparkData[o + 2] = p.pos[2];
      this.sparkData[o + 3] = p.size * (0.4 + 0.9 * lifeFade);
      this.sparkData[o + 4] = scColor[0] * 1.6;
      this.sparkData[o + 5] = scColor[1] * 1.6;
      this.sparkData[o + 6] = scColor[2] * 1.6;
      this.sparkData[o + 7] = lifeFade * 0.95;
      sc++;
    }
    if (sc > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sparkData.subarray(0, sc * 8));
      gl.useProgram(this.pSpark.prog);
      gl.uniformMatrix4fv(this.pSpark.u.uVP, false, this.vpMat);
      gl.bindVertexArray(this.mSpark.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.mSpark.count, this.mSpark.indexType, 0, sc);
    }

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    // =========================================================================
    // PASS 3: Half-Res Bright Pass + Separable Gaussian Bloom
    // =========================================================================
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.quadVao);

    // Bright extract -> bloomA
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
    gl.viewport(0, 0, this.bloomA.w, this.bloomA.h);
    gl.useProgram(this.pBright.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
    gl.uniform1i(this.pBright.u.uSrc, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Horizontal blur: bloomA -> bloomB
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB.fbo);
    gl.useProgram(this.pBlur.prog);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.uniform1i(this.pBlur.u.uSrc, 0);
    gl.uniform2f(this.pBlur.u.uDir, 1.5 / this.bloomA.w, 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Vertical blur: bloomB -> bloomA
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomB.tex);
    gl.uniform2f(this.pBlur.u.uDir, 0.0, 1.5 / this.bloomA.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // =========================================================================
    // PASS 4: Composite + ACES Filmic Tone Map + Gamma -> Screen
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.pComp.prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.uniform1i(this.pComp.u.uScene, 0);
    gl.uniform1i(this.pComp.u.uBloom, 1);
    gl.uniform1f(this.pComp.u.uExposure, th.exposure);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
