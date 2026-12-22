/**
 * GLSL ES 3.00 shader suite for The Lantern Tide — Pass 2: rich velvet blue hour,
 * saturated amber/vermilion/honey lanterns, dark twilight canal silhouettes,
 * crisp broken water ribbons, and golden halation bloom.
 */

export const SKY_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}
`;

export const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform mat4 uInvViewProj;
uniform float uTime;
uniform float uClipY;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.03 + vec2(11.3, 7.1);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec4 nearP = uInvViewProj * vec4(vNdc, -1.0, 1.0);
  vec4 farP = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 ro = nearP.xyz / max(nearP.w, 1e-5);
  vec3 rd = normalize(farP.xyz / max(farP.w, 1e-5) - ro);

  float h = clamp(rd.y, -0.15, 1.0);

  // Authentic deep blue-hour linear palette (after 1/2.2 gamma -> rich midnight indigo to cobalt)
  vec3 zenith = vec3(0.0022, 0.0068, 0.026);
  vec3 midSky = vec3(0.0065, 0.024, 0.072);
  vec3 lowSky = vec3(0.022, 0.048, 0.105);
  vec3 col = mix(lowSky, midSky, smoothstep(-0.01, 0.24, h));
  col = mix(col, zenith, smoothstep(0.18, 0.72, h));

  // Subtle fading twilight amber-rose afterglow nestled low behind the stone arch (-Z)
  vec3 glowDir = normalize(vec3(-0.02, 0.05, -1.0));
  float archGlow = pow(max(0.0, dot(rd, glowDir)), 3.6);
  float band = exp(-pow((h - 0.028) / 0.092, 2.0));
  vec3 sunset = vec3(0.24, 0.095, 0.048);
  col += sunset * archGlow * band * 0.78;
  col += vec3(0.045, 0.032, 0.058) * band * 0.34;

  // Delicate blue-hour cirrus cloud ribbons
  if (rd.y > 0.015) {
    vec2 cloudUV = rd.xz / (rd.y + 0.18) * 1.15;
    cloudUV.x += uTime * 0.006;
    float c1 = fbm(cloudUV * vec2(0.95, 1.85));
    float c2 = fbm(cloudUV * 2.25 + vec2(3.4, -1.9));
    float cloud = smoothstep(0.49, 0.84, c1 * 0.72 + c2 * 0.34);
    cloud *= smoothstep(0.015, 0.16, rd.y) * (1.0 - smoothstep(0.48, 0.84, rd.y));
    vec3 cloudCol = mix(vec3(0.012, 0.026, 0.062), vec3(0.11, 0.058, 0.058), archGlow * 0.78);
    col = mix(col, cloudCol, cloud * 0.48);
  }

  // Delicate thin silver crescent moon nestled cleanly in upper-left negative space (desktop & mobile)
  vec3 moonDir = normalize(vec3(-0.14, 0.30, -0.94));
  float md = dot(rd, moonDir);
  if (md > 0.994) {
    vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir));
    vec3 mUp = cross(moonDir, mRight);
    vec2 mp = vec2(dot(rd - moonDir, mRight), dot(rd - moonDir, mUp));
    float rMain = length(mp);
    float disc = smoothstep(0.0155, 0.0132, rMain);
    float bite = smoothstep(0.0122, 0.0148, length(mp - vec2(0.0068, 0.0036)));
    float crescent = disc * bite;
    float moonGlow = exp(-rMain * 65.0) * 0.085;
    col += vec3(0.82, 0.88, 1.0) * (crescent * 0.95 + moonGlow);
  }

  // Crisp subtle twilight stars emerging high in the deep blue zenith
  if (rd.y > 0.14 && uClipY < 0.5) {
    vec2 sp = floor(rd.xz / (rd.y + 0.32) * 195.0);
    float hStar = hash21(sp);
    if (hStar > 0.9964) {
      float twinkle = 0.55 + 0.45 * sin(uTime * 1.6 + hStar * 900.0);
      vec2 fc = fract(rd.xz / (rd.y + 0.32) * 195.0) - 0.5;
      float st = smoothstep(0.24, 0.02, length(fc));
      col += vec3(0.68, 0.80, 1.0) * st * twinkle * 0.28 * smoothstep(0.14, 0.42, rd.y);
    }
  }

  // Horizon atmospheric dip
  col = mix(vec3(0.010, 0.024, 0.056), col, smoothstep(-0.08, 0.04, rd.y));
  fragColor = vec4(col, 1.0);
}
`;

export const CANAL_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aColor;
layout(location = 4) in float aMat;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform float uClipY;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out vec3 vColor;
out float vMat;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vUv = aUv;
  vColor = aColor;
  vMat = aMat;
  gl_Position = uViewProj * wp;
}
`;

export const CANAL_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in float vMat;

uniform vec3 uCamPos;
uniform float uTime;
uniform float uClipY;
uniform float uPatientWarmth;
uniform vec4 uWhaleLights[16];

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.08) discard;

  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  // Push architectural albedo down into authentic dark twilight linear range
  vec3 base = vColor * 0.24;
  float matId = vMat;

  if (matId < 0.5) {
    // Weathered dark ashlar stone masonry + dark wet moss near waterline
    vec2 su = vUv * vec2(2.6, 3.8);
    float row = floor(su.y);
    su.x += mod(row, 2.0) * 0.5;
    vec2 f = fract(su);
    float mortar = smoothstep(0.0, 0.08, f.x) * smoothstep(1.0, 0.92, f.x) *
                   smoothstep(0.0, 0.09, f.y) * smoothstep(1.0, 0.91, f.y);
    float blockVar = 0.78 + 0.36 * hash21(floor(su));
    base *= blockVar * (0.48 + 0.52 * mortar);
    float wet = 1.0 - smoothstep(0.0, 0.95, vWorldPos.y);
    base *= mix(1.0, 0.42, wet);
    N = normalize(N + vec3((f.x - 0.5) * 0.16, (f.y - 0.5) * 0.16, 0.0));
  } else if (matId < 1.5) {
    // Dark lacquered/weathered timber grain (aligned lengthwise along planks!)
    float grain = 0.88 + 0.16 * sin(vUv.x * 16.0 + sin(vUv.y * 6.0));
    base *= grain * 0.78;
  } else if (matId < 2.5) {
    // Curved overlapping dark clay roof tiles catching subtle blue-hour sky sheen
    float rib = 0.5 + 0.5 * cos(vUv.x * 26.0);
    float course = fract(vUv.y * 5.2);
    float shade = 0.60 + 0.40 * rib * (0.55 + 0.45 * course);
    base *= shade * 0.82;
    float specRidge = pow(rib, 7.0) * smoothstep(0.15, 0.92, course);
    base += vec3(0.014, 0.032, 0.068) * specRidge;
  } else if (matId < 3.5) {
    // Aged twilight stucco walls with subtle vertical wood slat shadows
    float mott = 0.82 + 0.24 * hash21(floor(vWorldPos.zy * 2.2));
    float seam = 0.92 + 0.08 * sin(vWorldPos.z * 9.5);
    base *= mott * seam * 0.72;
  } else if (matId > 4.5) {
    // Dark silhouette cloak / hat / weeping willows
    base *= 0.52;
  }

  // Warm lit shoji / casement windows with dark wooden lattice mullions
  if (matId > 3.5 && matId < 4.5) {
    vec2 wu = vUv;
    float frame = step(0.07, wu.x) * step(wu.x, 0.93) * step(0.07, wu.y) * step(wu.y, 0.93);
    float mullV = step(0.05, abs(fract(wu.x * 3.0) - 0.5));
    float mullH = step(0.05, abs(fract(wu.y * 2.0) - 0.5));
    float glowGrad = 0.72 + 0.48 * (1.0 - abs(wu.x - 0.5) * 1.45) * (1.0 - wu.y * 0.48);
    float pulse = 1.0 + uPatientWarmth * 0.85 + 0.05 * sin(uTime * 1.7 + vWorldPos.z * 1.3);
    // Rich warm amber shoji glow instead of bleached white
    vec3 winEmissive = vec3(1.0, 0.46, 0.13) * vColor * glowGrad * pulse * 0.96;
    vec3 frameCol = vec3(0.008, 0.012, 0.022);
    vec3 winCol = mix(frameCol, winEmissive, frame * mullV * mullH);
    float dFog = length(vWorldPos - uCamPos);
    float fog = 1.0 - exp(-pow(dFog * 0.016, 1.45));
    vec3 fogCol = vec3(0.009, 0.022, 0.054);
    fragColor = vec4(mix(winCol, fogCol, fog * 0.35), 1.0);
    return;
  }

  // Deep blue-hour hemisphere fill + delicate moonlight grazing from upper-left
  vec3 hemi = mix(vec3(0.005, 0.011, 0.028), vec3(0.024, 0.054, 0.118), N.y * 0.5 + 0.5);
  vec3 moonDir = normalize(vec3(-0.35, 0.52, -0.78));
  float moonDiff = max(0.0, dot(N, moonDir));
  vec3 lit = base * (hemi * 2.1 + vec3(0.042, 0.088, 0.18) * moonDiff * 1.3);

  // Dynamic warm amber bounce lighting cast by the colossal lantern whale overhead!
  vec3 whaleBounce = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    vec4 lp = uWhaleLights[i * 2];
    vec3 lc = uWhaleLights[i * 2 + 1].rgb;
    vec3 toL = lp.xyz - vWorldPos;
    float d2 = dot(toL, toL) + 4.0;
    float invD = inversesqrt(d2);
    float atten = lp.w * invD * invD * 20.0;
    float wrap = max(0.0, dot(N, toL * invD) * 0.72 + 0.28);
    whaleBounce += lc * vec3(1.0, 0.62, 0.24) * wrap * atten;
  }
  lit += base * whaleBounce * 0.75;

  // Crisp subtle wet moonlight / amber grazing rim on roof tiles & wet quay masonry
  vec3 H = normalize(moonDir + V);
  float wetSpec = pow(max(0.0, dot(N, H)), 26.0) * (matId < 0.5 && vWorldPos.y < 1.1 ? 0.35 : matId > 1.5 && matId < 2.5 ? 0.22 : 0.05);
  lit += vec3(0.04, 0.08, 0.16) * wetSpec;

  // Deep Prussian atmospheric perspective haze softening receding roofs & stone arch
  float dist = length(vWorldPos - uCamPos);
  float fogAmt = 1.0 - exp(-pow(max(0.0, dist - 9.0) * 0.025, 1.35));
  float heightMist = exp(-max(0.0, vWorldPos.y) * 0.24);
  vec3 fogCol = mix(vec3(0.008, 0.020, 0.052), vec3(0.022, 0.042, 0.085), heightMist * 0.7);
  lit = mix(lit, fogCol, clamp(fogAmt, 0.0, 0.85));

  fragColor = vec4(lit, 1.0);
}
`;

/**
 * Translucent dark-indigo inner whale ghost veil inset slightly behind the lantern shell.
 * Gives crisp 3D depth separation between near-side eye/pleats/fin and far-side lanterns,
 * while carving completely clean sky holes wherever the pointer sweeps!
 */
export const CORE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aMeta;

uniform mat4 uViewProj;
out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vMeta;

void main() {
  vWorldPos = aPos;
  vNormal = aNormal;
  vMeta = aMeta;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const CORE_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vMeta;

uniform vec3 uCamPos;
uniform float uClipY;
uniform vec4 uCarveSpheres[12];
uniform float uPatientWarmth;

out vec4 fragColor;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.05) discard;

  // Dissolve inner veil smoothly and completely across swept openings so sky shines through!
  float carve = 1.0;
  for (int i = 0; i < 12; i++) {
    vec4 cs = uCarveSpheres[i];
    if (cs.w > 0.01) {
      float d = length(vWorldPos - cs.xyz);
      carve *= smoothstep(cs.w * 0.72, cs.w * 1.38, d);
    }
  }
  if (carve < 0.03) discard;

  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  float ndv = abs(dot(N, V));
  float rim = pow(1.0 - ndv, 2.5);

  // Dark velvety Prussian interior + faint warm ember glow under throat pleats
  vec3 darkCore = vec3(0.004, 0.010, 0.026);
  vec3 warmBelly = vec3(0.095, 0.032, 0.008);
  vec3 col = mix(darkCore, warmBelly, vMeta.y * 0.52 * (1.0 - vMeta.x * 0.45));
  col += vec3(0.025, 0.048, 0.095) * rim * 0.42;
  col += vec3(0.065, 0.025, 0.008) * uPatientWarmth * 0.35;

  float alpha = mix(0.28, 0.62, pow(ndv, 0.75)) * (1.0 - smoothstep(0.70, 0.99, vMeta.x) * 0.38) * carve;
  fragColor = vec4(col * alpha, alpha);
}
`;

/**
 * Analytic 3D Paper Lantern Shader — saturated honey/amber/vermilion/ivory shades,
 * razor-crisp horizontal bamboo hoop ribs, dark lacquer top/bottom collars, hanging
 * bail wire & swaying crimson silk tassel, internal flickering candle hot core,
 * cool blue-hour sky rim, and exact gl_FragDepth.
 */
export const LANTERN_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPosScale;
layout(location = 2) in vec4 aColorInt;
layout(location = 3) in vec4 aShapePend;
layout(location = 4) in vec4 aSeedPhase;

uniform mat4 uViewProj;
uniform mat4 uView;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uViewportH;
uniform float uProjScaleY;
uniform float uReflectPass;

out vec3 vLocalRayDir;
out vec3 vLocalRayOri;
out vec3 vCenterWorld;
out vec3 vAxisRight;
out vec3 vAxisUp;
out vec3 vAxisFwd;
out vec3 vColor;
out float vIntensity;
out float vRadius;
out float vShape;
out float vRibs;
out float vSeed;
out float vPhase;
out float vFlash;
out float vAlpha;
out float vHalfH;
out float vPxRadius;

void main() {
  vec3 center = aPosScale.xyz;
  float rad = aPosScale.w;

  if (uReflectPass > 0.5 && center.y < -0.05) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec3 toC = center - uCamPos;
  float dist = max(0.3, length(toC));
  float pxRad = rad * uProjScaleY * uViewportH * 0.5 / dist;
  vPxRadius = pxRad;

  vec3 lUp = normalize(vec3(aShapePend.z, 1.0, aShapePend.w));
  vec3 refVec = abs(lUp.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 lRight = normalize(cross(lUp, refVec));
  vec3 lFwd = cross(lRight, lUp);

  float shape = aShapePend.x;
  float aspectH = shape < 0.5 ? 1.32 : shape < 1.5 ? 0.96 : shape < 2.5 ? 1.24 : shape < 3.5 ? 0.78 : 1.48;
  float halfH = rad * aspectH;

  float pad = pxRad > 3.0 ? 2.15 : 2.3;
  float quadR = max(rad * aspectH * pad, dist * (1.7 / max(1.0, uViewportH * uProjScaleY)));
  vec3 worldPos = center + uCamRight * (aCorner.x * quadR) + uCamUp * (aCorner.y * quadR);

  vec3 roW = uCamPos - center;
  vec3 rdW = worldPos - uCamPos;
  vLocalRayOri = vec3(dot(roW, lRight), dot(roW, lUp), dot(roW, lFwd));
  vLocalRayDir = vec3(dot(rdW, lRight), dot(rdW, lUp), dot(rdW, lFwd));

  vCenterWorld = center;
  vAxisRight = lRight;
  vAxisUp = lUp;
  vAxisFwd = lFwd;
  vColor = aColorInt.rgb;
  vIntensity = aColorInt.w;
  vRadius = rad;
  vShape = shape;
  vRibs = aShapePend.y;
  vSeed = aSeedPhase.x;
  vPhase = aSeedPhase.y;
  vFlash = aSeedPhase.z;
  vAlpha = aSeedPhase.w;
  vHalfH = halfH;

  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

export const LANTERN_FRAG = `#version 300 es
precision highp float;

in vec3 vLocalRayDir;
in vec3 vLocalRayOri;
in vec3 vCenterWorld;
in vec3 vAxisRight;
in vec3 vAxisUp;
in vec3 vAxisFwd;
in vec3 vColor;
in float vIntensity;
in float vRadius;
in float vShape;
in float vRibs;
in float vSeed;
in float vPhase;
in float vFlash;
in float vAlpha;
in float vHalfH;
in float vPxRadius;

uniform mat4 uViewProj;
uniform float uTime;
uniform float uReflectPass;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 39.2);
  return fract(p.x * p.y);
}

float lanternProfile(float u, float shape) {
  float au = abs(u);
  if (shape < 0.5) {
    return 0.94 - 0.20 * pow(au, 2.3);
  } else if (shape < 1.5) {
    return sqrt(max(0.0, 1.0 - au * au * 0.96));
  } else if (shape < 2.5) {
    return sqrt(max(0.0, 1.0 - au * au * 0.92)) * (0.94 + 0.08 * u);
  } else if (shape < 3.5) {
    return 1.04 - 0.28 * pow(au, 1.9);
  } else {
    float t = clamp((u + 1.0) * 0.5, 0.0, 1.0);
    return sqrt(max(0.0, 1.0 - pow(au, 1.85))) * (0.68 + 0.42 * sin(t * 2.5));
  }
}

float sdLanternBody(vec3 p, float rad, float halfH, float shape, float ribs) {
  float u = clamp(p.y / halfH, -1.0, 1.0);
  float baseR = rad * lanternProfile(u, shape);
  float ribMask = smoothstep(0.90, 0.72, abs(u));
  float ribIndent = (0.5 - 0.5 * abs(sin(u * ribs * 3.14159))) * 0.085 * rad * ribMask;
  float rTarget = baseR - ribIndent;
  float dR = length(p.xz) - rTarget;
  float dY = abs(p.y) - halfH;
  return max(dR, dY);
}

void writeClipDepth(vec3 worldPos) {
  vec4 clip = uViewProj * vec4(worldPos, 1.0);
  float ndcZ = clip.z / max(clip.w, 1e-5);
  gl_FragDepth = clamp(ndcZ * 0.5 + 0.5, 0.0, 1.0);
}

void main() {
  vec3 ro = vLocalRayOri;
  vec3 rd = normalize(vLocalRayDir);

  if (vAlpha < 0.03) discard;

  // Crisp saturated distant orb path (< 2.4 px radius)
  if (vPxRadius < 2.4) {
    float tProj = max(0.0, dot(-ro, rd));
    vec3 closest = ro + rd * tProj;
    float dNorm = length(closest.xz) / max(vRadius * 1.15, 1e-4);
    float dY = abs(closest.y) / max(vHalfH * 1.15, 1e-4);
    float dEll = length(vec2(dNorm, dY));
    if (dEll > 1.05) discard;
    float core = exp(-dEll * dEll * 3.6);
    float flick = 0.92 + 0.08 * sin(uTime * 5.0 + vPhase);
    vec3 hotCore = vColor * vec3(1.55, 1.18, 0.72);
    vec3 col = mix(vColor * 0.55, hotCore, core * 0.65) * vIntensity * 0.68 * flick;
    writeClipDepth(vCenterWorld);
    fragColor = vec4(col, 1.0);
    return;
  }

  float maxBoundR = vHalfH * 1.9;
  float bProj = dot(-ro, rd);
  vec3 closestBound = ro + rd * max(0.0, bProj);
  if (dot(closestBound, closestBound) > maxBoundR * maxBoundR) discard;

  float tStart = max(0.0, bProj - vHalfH * 1.45);
  float tEnd = bProj + vHalfH * 1.45;
  float t = tStart;
  bool hit = false;
  vec3 pHit = vec3(0.0);

  for (int i = 0; i < 16; i++) {
    vec3 p = ro + rd * t;
    float d = sdLanternBody(p, vRadius, vHalfH, vShape, vRibs);
    if (d < vRadius * 0.012) {
      hit = true;
      pHit = p;
      break;
    }
    t += d * 0.88;
    if (t > tEnd) break;
  }

  if (hit) {
    float e = max(vRadius * 0.015, 0.0015);
    float d0 = sdLanternBody(pHit, vRadius, vHalfH, vShape, vRibs);
    vec3 nLocal = normalize(vec3(
      sdLanternBody(pHit + vec3(e, 0.0, 0.0), vRadius, vHalfH, vShape, vRibs) - d0,
      sdLanternBody(pHit + vec3(0.0, e, 0.0), vRadius, vHalfH, vShape, vRibs) - d0,
      sdLanternBody(pHit + vec3(0.0, 0.0, e), vRadius, vHalfH, vShape, vRibs) - d0
    ));
    vec3 nWorld = normalize(vAxisRight * nLocal.x + vAxisUp * nLocal.y + vAxisFwd * nLocal.z);
    vec3 hitWorld = vCenterWorld + vAxisRight * pHit.x + vAxisUp * pHit.y + vAxisFwd * pHit.z;

    float u = clamp(pHit.y / vHalfH, -1.0, 1.0);
    float ang = atan(pHit.z, pHit.x);
    float facing = max(0.0, dot(nLocal, -rd));
    float fresnel = pow(1.0 - facing, 2.3);

    // Dark espresso/lacquer top & bottom wood collars
    float collarMask = smoothstep(0.785, 0.83, abs(u));
    if (collarMask > 0.5) {
      vec3 lacquer = vec3(0.014, 0.009, 0.007);
      float rimBlue = pow(max(0.0, nWorld.y * 0.65 + 0.35), 1.8) * fresnel;
      vec3 capCol = lacquer + vec3(0.04, 0.09, 0.19) * rimBlue;
      capCol += vColor * 0.08 * (1.0 - smoothstep(0.83, 0.96, abs(u)));
      writeClipDepth(hitWorld);
      fragColor = vec4(capCol, 1.0);
      return;
    }

    // Handmade washi paper grain & faint vertical bamboo struts
    float fiber = 0.88 + 0.18 * hash21(vec2(floor(ang * 30.0 + vSeed * 19.0), floor(u * 15.0)));
    float vertRib = 0.93 + 0.07 * abs(sin(ang * 4.0 + vSeed * 6.28));

    // Crisp warm-dark horizontal bamboo hoop ribs!
    float ribWave = abs(sin(u * vRibs * 3.14159));
    float hoopDark = smoothstep(0.0, 0.22, ribWave);
    float ribLine = mix(0.24, 1.06, hoopDark);

    // Hot flickering internal candle flame concentrated at center core
    float flick = 0.92 + 0.09 * sin(uTime * 6.2 + vPhase) + 0.05 * sin(uTime * 13.7 + vPhase * 1.9);
    vec3 flamePos = vec3(
      sin(uTime * 4.4 + vPhase) * vRadius * 0.08,
      -vHalfH * 0.08 + sin(uTime * 7.1 + vPhase) * vHalfH * 0.03,
      cos(uTime * 3.9 + vPhase) * vRadius * 0.08
    );
    float flameDist = length((pHit - flamePos) / vec3(vRadius, vHalfH * 0.72, vRadius));
    float trans = exp(-flameDist * flameDist * 2.25);

    // Rich saturated paper gradient: deep ember-vermilion rim -> glowing amber paper -> molten gold flame heart!
    float coreMask = pow(facing, 2.15) * (0.28 + 0.92 * trans);
    vec3 edgeColor = vColor * vec3(0.46, 0.16, 0.055);
    vec3 midColor = vColor * vec3(0.88, 0.56, 0.26);
    vec3 hotCore = mix(vColor * 1.45, vec3(1.55, 1.12, 0.52), 0.55) * (1.0 + vFlash * 0.45);

    vec3 paperCol = mix(edgeColor, midColor, smoothstep(0.08, 0.74, facing));
    paperCol = mix(paperCol, hotCore, clamp(coreMask * 0.85 * flick, 0.0, 0.88));
    paperCol *= ribLine * fiber * vertRib * vIntensity * 0.62 * (0.94 + 0.08 * flick);

    // Delicate twilight cerulean rim light along top edges
    float skyRim = fresnel * smoothstep(-0.15, 0.85, nWorld.y) * 0.24;
    paperCol += vec3(0.045, 0.095, 0.20) * skyRim;

    // Warm shadow band beneath the wooden lacquer collars
    float seam = 1.0 - 0.52 * smoothstep(0.66, 0.80, abs(u));
    paperCol *= seam;

    writeClipDepth(hitWorld);
    fragColor = vec4(paperCol, 1.0);
    return;
  }

  // Delicate bail wire & swaying crimson-amber silk tassel (visible up close!)
  if (vPxRadius > 3.6 && uReflectPass < 0.5) {
    float tCord = max(0.0, dot(-ro, rd));
    vec3 pc = ro + rd * tCord;
    float swayX = sin(uTime * 2.1 + vPhase) * vRadius * 0.15;
    float rDist = abs(pc.x - swayX * clamp(-(pc.y + vHalfH) / max(vHalfH, 1e-4), 0.0, 1.0));
    float dAxis = length(vec2(rDist, pc.z * 0.65));

    if (pc.y > vHalfH * 0.95 && pc.y < vHalfH * 1.50 && dAxis < vRadius * 0.06) {
      vec3 wireCol = vec3(0.025, 0.032, 0.055);
      writeClipDepth(vCenterWorld + vAxisUp * pc.y);
      fragColor = vec4(wireCol, 1.0);
      return;
    }
    float tLen = vHalfH * 1.65;
    if (pc.y < -vHalfH * 0.95 && pc.y > -tLen) {
      float tf = (-pc.y - vHalfH) / (tLen - vHalfH);
      float tasselW = vRadius * mix(0.085, 0.175, smoothstep(0.15, 0.85, tf));
      if (dAxis < tasselW) {
        vec3 tasselCol = mix(vec3(0.14, 0.024, 0.012), vec3(0.28, 0.072, 0.022), tf);
        writeClipDepth(vCenterWorld + vAxisUp * pc.y);
        fragColor = vec4(tasselCol, 1.0);
        return;
      }
    }
  }

  discard;
}
`;

export const GLOW_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPosSize;
layout(location = 2) in vec4 aColAlpha;

uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uReflectPass;

out vec2 vUv;
out vec3 vColor;
out float vAlpha;

void main() {
  if (uReflectPass > 0.5 && aPosSize.y < -0.05) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 pos = aPosSize.xyz + (uCamRight * aCorner.x + uCamUp * aCorner.y) * aPosSize.w;
  vUv = aCorner;
  vColor = aColAlpha.rgb;
  vAlpha = aColAlpha.a;
  gl_Position = uViewProj * vec4(pos, 1.0);
}
`;

export const GLOW_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vColor;
in float vAlpha;
out vec4 fragColor;

void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  float falloff = pow(1.0 - d, 3.0);
  float intensity = falloff * vAlpha;
  fragColor = vec4(vColor * intensity, intensity);
}
`;

export const WATER_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uViewProj;
uniform float uTime;
uniform vec4 uRipples[12];

out vec3 vWorldPos;
out vec4 vClipPos;

float waveHeight(vec2 p, float t) {
  float h = 0.0;
  h += sin(dot(p, vec2(0.24, 0.97)) * 0.92 + t * 1.15) * 0.048;
  h += sin(dot(p, vec2(-0.35, 0.94)) * 1.48 + t * 1.48) * 0.032;
  h += sin(dot(p, vec2(0.68, 0.73)) * 2.35 + t * 1.92) * 0.019;
  h += sin(dot(p, vec2(-0.78, 0.62)) * 3.12 + t * 2.25) * 0.012;
  h += sin(dot(p, vec2(0.95, 0.30)) * 1.85 + t * 1.32) * 0.020;
  h += sin(dot(p, vec2(-0.15, 0.99)) * 4.30 + t * 2.65) * 0.008;
  return h;
}

void main() {
  vec3 wp = aPos;
  wp.y = waveHeight(wp.xz, uTime);

  for (int i = 0; i < 12; i++) {
    vec4 rp = uRipples[i];
    float age = uTime - rp.z;
    if (age > 0.0 && age < 6.5 && rp.w > 0.01) {
      float dist = length(wp.xz - rp.xy);
      float ringR = age * 2.85;
      float env = exp(-pow((dist - ringR) * 0.95, 2.0)) * exp(-age * 0.58) * rp.w;
      wp.y += sin((dist - ringR) * 5.2) * env * 0.06;
    }
  }

  vWorldPos = wp;
  vClipPos = uViewProj * vec4(wp, 1.0);
  gl_Position = vClipPos;
}
`;

export const WATER_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec4 vClipPos;

uniform sampler2D uReflectTex;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec4 uRipples[12];
uniform vec4 uWhaleLights[16];
uniform vec3 uBowLantern;
uniform float uPatientWarmth;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.9);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

vec3 computeWaterNormal(vec2 p, float t, float distFade) {
  vec2 g = vec2(0.0);
  float ph;
  ph = dot(p, vec2(0.24, 0.97)) * 0.92 + t * 1.15;
  g += vec2(0.24, 0.97) * cos(ph) * 0.048 * 0.92;
  ph = dot(p, vec2(-0.35, 0.94)) * 1.48 + t * 1.48;
  g += vec2(-0.35, 0.94) * cos(ph) * 0.032 * 1.48;
  ph = dot(p, vec2(0.68, 0.73)) * 2.35 + t * 1.92;
  g += vec2(0.68, 0.73) * cos(ph) * 0.019 * 2.35;
  ph = dot(p, vec2(-0.78, 0.62)) * 3.12 + t * 2.25;
  g += vec2(-0.78, 0.62) * cos(ph) * 0.012 * 3.12;
  ph = dot(p, vec2(0.95, 0.30)) * 1.85 + t * 1.32;
  g += vec2(0.95, 0.30) * cos(ph) * 0.020 * 1.85;
  ph = dot(p, vec2(-0.15, 0.99)) * 4.30 + t * 2.65;
  g += vec2(-0.15, 0.99) * cos(ph) * 0.008 * 4.30;

  // Fine shimmering horizontal capillary wavelets for crisp broken ribbons!
  float c1 = noise(p * vec2(1.15, 4.2) + vec2(t * 0.28, -t * 0.42));
  float c2 = noise(p * vec2(2.4, 8.8) + vec2(-t * 0.40, t * 0.34));
  float capAmp = 0.25 * distFade;
  g += vec2((c1 - 0.5) * 0.42 + (c2 - 0.5) * 0.22, (c1 - 0.5) * 1.45 + (c2 - 0.5) * 0.95) * capAmp;

  for (int i = 0; i < 12; i++) {
    vec4 rp = uRipples[i];
    float age = t - rp.z;
    if (age > 0.0 && age < 6.5 && rp.w > 0.01) {
      vec2 d = p - rp.xy;
      float r = length(d) + 1e-4;
      float ringR = age * 2.85;
      float diff = r - ringR;
      float env = exp(-diff * diff * 1.15) * exp(-age * 0.55) * rp.w;
      float slope = cos(diff * 5.8) * env * 0.78;
      g += (d / r) * slope;
    }
  }

  return normalize(vec3(-g.x, 1.0, -g.y));
}

void main() {
  vec2 p = vWorldPos.xz;
  vec3 toCam = uCamPos - vWorldPos;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-4);
  float distFade = 1.0 - smoothstep(14.0, 56.0, dist);

  vec3 N = computeWaterNormal(p, uTime, distFade);
  float ndv = max(0.0, dot(N, V));

  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 3.8);
  fresnel = clamp(fresnel * 1.08, 0.05, 0.94);

  // Distorted planar reflection UV carving broken horizontal ribbons of amber
  vec2 ndc = (vClipPos.xy / max(vClipPos.w, 1e-5)) * 0.5 + 0.5;
  vec2 reflUv = vec2(ndc.x, 1.0 - ndc.y);
  vec2 disp = vec2(N.x * 0.042, N.z * 0.145) * (0.48 + 0.68 * distFade);
  vec2 uv0 = clamp(reflUv + disp, vec2(0.002), vec2(0.998));
  vec2 uv1 = clamp(reflUv + disp * 1.55 + vec2(0.003, 0.004), vec2(0.002), vec2(0.998));
  vec2 uv2 = clamp(reflUv + disp * 0.62 - vec2(0.002, 0.004), vec2(0.002), vec2(0.998));

  vec3 reflCol = texture(uReflectTex, uv0).rgb * 0.52 +
                 texture(uReflectTex, uv1).rgb * 0.24 +
                 texture(uReflectTex, uv2).rgb * 0.24;

  // Deep velvety midnight Prussian-teal troughs
  vec3 deepWater = vec3(0.0018, 0.0065, 0.020);
  vec3 shallowTeal = vec3(0.004, 0.015, 0.036);
  float troughMask = smoothstep(-0.04, 0.05, vWorldPos.y);
  vec3 waterBody = mix(deepWater, shallowTeal, troughMask * 0.5);

  vec3 col = mix(waterBody, reflCol * 0.88, fresnel);

  // Razor-crisp broken amber ribbons dancing along tilted wave crests!
  vec3 ribbons = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    vec4 lp = uWhaleLights[i * 2];
    vec3 lc = uWhaleLights[i * 2 + 1].rgb * vec3(1.0, 0.58, 0.22);
    vec3 toL = lp.xyz - vWorldPos;
    float d2 = dot(toL, toL) + 2.5;
    vec3 L = normalize(toL);
    vec3 H = normalize(L + V);
    float specSharp = pow(max(0.0, dot(N, H)), 78.0);
    float specBroad = pow(max(0.0, dot(N, H)), 18.0);
    float atten = lp.w / (1.0 + d2 * 0.042);
    ribbons += lc * (specSharp * 1.95 + specBroad * 0.14) * atten;
  }
  col += ribbons * (0.45 + 0.55 * fresnel);

  // Warm intimate amber shimmer under the skiff's bow lantern
  {
    vec3 toB = uBowLantern - vWorldPos;
    float bd2 = dot(toB, toB) + 0.35;
    vec3 Lb = normalize(toB);
    vec3 Hb = normalize(Lb + V);
    float bs = pow(max(0.0, dot(N, Hb)), 56.0);
    col += vec3(1.0, 0.54, 0.18) * (bs * 1.15 + 0.08 / (1.0 + bd2 * 1.1)) * (0.55 / (1.0 + bd2 * 0.28));
  }

  // Subtle moonlight glint rim on expanding tap / fluke ripples
  for (int i = 0; i < 12; i++) {
    vec4 rp = uRipples[i];
    float age = uTime - rp.z;
    if (age > 0.0 && age < 6.5 && rp.w > 0.01) {
      float distR = length(p - rp.xy);
      float ringR = age * 2.85;
      float band = exp(-pow((distR - ringR) * 3.4, 2.0)) * exp(-age * 0.62) * rp.w;
      col += vec3(0.18, 0.28, 0.48) * band * 0.42;
    }
  }

  // Dark wet AO near canal walls & bridge piers
  float wallX = mix(10.8, 8.6, clamp((12.0 - p.y) / 43.0, 0.0, 1.0));
  float edgeAO = smoothstep(0.0, 1.85, wallX - abs(p.x));
  col *= mix(0.32, 1.0, edgeAO);

  // Far horizon mist blend matching sky & canal fog
  float fogAmt = 1.0 - exp(-pow(max(0.0, dist - 14.0) * 0.025, 1.35));
  vec3 fogCol = vec3(0.010, 0.024, 0.056);
  col = mix(col, fogCol, clamp(fogAmt, 0.0, 0.85));

  fragColor = vec4(col, 1.0);
}
`;

export const POST_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 fragColor;

void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Extract only hot glowing amber lantern hearts & windows — keep sky crisp dark indigo!
  float knee = smoothstep(0.42, 1.15, lum);
  vec3 warmBias = vec3(1.16, 0.76, 0.42);
  fragColor = vec4(c * knee * warmBias, 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 fragColor;

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSceneTex;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform float uTime;
uniform float uHasBloom;

out vec4 fragColor;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 hdr = texture(uSceneTex, vUv).rgb;
  if (uHasBloom > 0.5) {
    vec3 b1 = texture(uBloom1, vUv).rgb;
    vec3 b2 = texture(uBloom2, vUv).rgb;
    vec3 b3 = texture(uBloom3, vUv).rgb;
    vec3 bloom = b1 * 0.28 + b2 * 0.36 + b3 * 0.36;
    hdr += bloom * vec3(1.18, 0.72, 0.34) * 0.42;
  }

  hdr *= 1.05;
  vec3 col = acesFilm(hdr);

  // Rich blue-hour cinema split tone: deep indigo shadows, molten honey highlights
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += vec3(-0.004, 0.002, 0.016) * (1.0 - lum);
  col += vec3(0.018, 0.006, -0.012) * smoothstep(0.35, 0.90, lum);

  // Subtle print-edge vignette focusing straight onto the whale & skiff
  vec2 centered = vUv * 2.0 - 1.0;
  centered.x *= 0.80;
  float vig = 1.0 - smoothstep(0.62, 1.48, dot(centered, centered));
  col *= mix(0.66, 1.0, vig);

  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  float grain = (hash12(gl_FragCoord.xy + fract(uTime * 0.73) * 100.0) - 0.5) * (1.5 / 255.0);
  col = clamp(col + grain, 0.0, 1.0);

  fragColor = vec4(col, 1.0);
}
`;
