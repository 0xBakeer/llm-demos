/* Native WebGL2 renderer: voxel AO, directional shadows, atmospheric sky, soft clouds. */
(function (global) {
  'use strict';
  const P = global.SM.PAL;
  const M4 = P.M4;

  const VOX_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;    // fixed-point 1/8 voxel
  layout(location=1) in vec4 aCol;    // rgb + ao
  layout(location=2) in vec4 aInfo;   // normal.xyz + material
  uniform mat4 uModel;
  uniform mat4 uViewProj;
  uniform mat4 uLightVP;
  uniform float uTime;
  out vec3 vColor;
  out vec3 vNormal;
  out vec3 vWorld;
  out vec4 vShadowCoord;
  out float vAO;
  out float vMat;
  void main() {
    vec3 local = aPos;
    float mat = aInfo.w;
    if (mat > 2.5 && mat < 3.5) {
      // Cloth pennants & sailcloth ripple gently in the wind.
      float wave = sin(uTime * 3.1 + aPos.x * 0.11 + aPos.y * 0.09) * 0.9;
      local.x += wave * (0.5 + 0.5 * sin(aPos.y * 0.05 + aPos.z * 0.07));
      local.z += wave * 0.35;
    }
    vec4 world = uModel * vec4(local, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(uModel) * aInfo.xyz);
    vColor = aCol.rgb;
    vAO = aCol.a;
    vMat = mat;
    vShadowCoord = uLightVP * world;
    gl_Position = uViewProj * world;
  }`;

  const VOX_FS = `#version 300 es
  precision highp float;
  precision highp sampler2DShadow;
  in vec3 vColor;
  in vec3 vNormal;
  in vec3 vWorld;
  in vec4 vShadowCoord;
  in float vAO;
  in float vMat;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyAmbient;
  uniform vec3 uGroundAmbient;
  uniform vec3 uFogColor;
  uniform vec3 uFogSunColor;
  uniform vec3 uCamPos;
  uniform float uFogDensity;
  uniform float uNight;
  uniform float uTime;
  uniform float uShadowsOn;
  uniform sampler2DShadow uShadowMap;
  out vec4 fragColor;

  float shadowFactor(vec4 sc, float ndl) {
    if (uShadowsOn < 0.5) return 1.0;
    vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
    if (p.x < 0.01 || p.x > 0.99 || p.y < 0.01 || p.y > 0.99 || p.z > 1.0) return 1.0;
    float bias = mix(0.0028, 0.0009, ndl);
    float s = 0.0;
    vec2 texel = vec2(1.0 / 1024.0);
    s += texture(uShadowMap, vec3(p.xy + vec2(-1.0, -1.0) * texel, p.z - bias));
    s += texture(uShadowMap, vec3(p.xy + vec2( 1.0, -1.0) * texel, p.z - bias));
    s += texture(uShadowMap, vec3(p.xy + vec2(-1.0,  1.0) * texel, p.z - bias));
    s += texture(uShadowMap, vec3(p.xy + vec2( 1.0,  1.0) * texel, p.z - bias));
    return mix(0.34, 1.0, s * 0.25);
  }

  vec3 tonemap(vec3 x) {
    // Filmic ACES-like curve with a touch of warmth.
    x *= 0.74;
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  void main() {
    vec3 N = normalize(vNormal);
    float ndl = max(dot(N, uSunDir), 0.0);
    float hemi = 0.5 + 0.5 * N.y;
    float sh = shadowFactor(vShadowCoord, ndl);
    vec3 aoAmb = mix(uGroundAmbient, uSkyAmbient, hemi) * mix(0.38, 1.0, vAO);
    // Cool skylight bouncing up from the luminous cumulus sea lifts underside shadows.
    float underBounce = (1.0 - smoothstep(-85.0, 10.0, vWorld.y)) * (1.0 - hemi);
    aoAmb += vec3(0.12, 0.20, 0.34) * underBounce * (0.65 + uNight * 0.55);
    vec3 col = vColor * (aoAmb + uSunColor * ndl * sh);

    // Water shimmer, downward-scrolling white foam and sun glint.
    if (vMat > 1.5 && vMat < 2.5) {
      float ripple = sin(vWorld.y * 1.7 + uTime * 4.2 + vWorld.x * 0.7)
                   * cos(vWorld.z * 1.3 - uTime * 2.7);
      float flow = fract(vWorld.y * 0.09 + uTime * 1.25 + sin(vWorld.z * 0.35) * 0.07);
      float foamBand = smoothstep(0.52, 0.86, flow);
      col += vec3(0.05, 0.09, 0.12) * (0.5 + 0.5 * ripple);
      col += vec3(0.30, 0.33, 0.34) * foamBand;
      vec3 V = normalize(uCamPos - vWorld);
      vec3 H = normalize(uSunDir + V);
      col += uSunColor * pow(max(dot(N, H), 0.0), 28.0) * 0.35 * sh;
    }
    // Warm glowing windows and vivid underworld aether crystals.
    if (vMat > 0.5 && vMat < 1.5) {
      col += vColor * (0.16 + uNight * 1.75);
    } else if (vMat > 3.5) {
      col += vColor * (0.62 + uNight * 0.65);
    }

    // Height + distance atmospheric perspective.
    float dist = length(vWorld - uCamPos);
    float heightFade = exp(-max(0.0, vWorld.y + 55.0) * 0.0022);
    float fog = 1.0 - exp(-dist * uFogDensity * mix(0.68, 1.25, 1.0 - heightFade));
    float sunAlign = max(dot(normalize(vWorld - uCamPos), uSunDir), 0.0);
    vec3 fogCol = mix(uFogColor, uFogSunColor, pow(sunAlign, 5.0) * 0.55);
    col = mix(col, fogCol, clamp(fog, 0.0, 0.94));

    fragColor = vec4(pow(tonemap(col), vec3(1.0 / 2.2)), 1.0);
  }`;

  const SHADOW_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  uniform mat4 uModel;
  uniform mat4 uLightVP;
  void main() { gl_Position = uLightVP * uModel * vec4(aPos, 1.0); }`;
  const SHADOW_FS = `#version 300 es
  precision highp float;
  void main() {}`;

  const SKY_VS = `#version 300 es
  precision highp float;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
  }`;

  const SKY_FS = `#version 300 es
  precision highp float;
  out vec4 fragColor;
  uniform vec3 uCamRight, uCamUp, uCamFwd;
  uniform vec3 uSunDir, uSkyTop, uSkyHorizon, uSkyLow, uSunColor, uFogColor;
  uniform float uAspect, uTanHalf, uTime, uNight;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float hash1(float p) { return fract(sin(p * 127.1) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
               mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += noise(p) * a; p *= 2.04; a *= 0.5; }
    return v;
  }
  vec3 tonemap(vec3 x) {
    x *= 0.74;
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }
  void main() {
    vec2 ndc = gl_FragCoord.xy / vec2(textureSize(uDummy, 0));
    vec2 q = (ndc * 2.0 - 1.0) * vec2(uAspect, 1.0) * uTanHalf;
    vec3 dir = normalize(uCamFwd + uCamRight * q.x + uCamUp * q.y);
    float h = dir.y;
    vec3 sky = mix(uSkyLow, uSkyTop, smoothstep(-0.08, 0.62, h));
    float horizonGlow = exp(-abs(h) * 8.5);
    sky = mix(sky, uSkyHorizon, horizonGlow * 0.72);
    float sun = max(dot(dir, uSunDir), 0.0);
    sky += uSunColor * pow(sun, 12.0) * 0.34;
    sky += uSunColor * pow(sun, 140.0) * 1.5;
    sky += uSunColor * smoothstep(0.9985, 0.9996, sun) * 5.0;
    // Soft high cirrus wisps.
    vec2 uv = dir.xz / (abs(dir.y) + 0.35) * 1.4 + vec2(uTime * 0.004, 0.0);
    float cirrus = smoothstep(0.56, 0.84, fbm(uv * 1.6)) * smoothstep(0.0, 0.35, h) * (1.0 - uNight * 0.8);
    sky = mix(sky, mix(uFogColor, uSunColor, 0.35), cirrus * 0.28);
    // Blue-hour surprise: stars, flowing turquoise aurora curtains and occasional shooting stars.
    if (uNight > 0.05) {
      vec2 su = dir.xz / (abs(dir.y) + 0.4) * 48.0;
      float st = step(0.9965, hash(floor(su))) * smoothstep(0.05, 0.35, h);
      sky += vec3(0.75, 0.85, 1.0) * st * uNight;
      float az = atan(dir.x, -dir.z);
      float ribbon = sin(az * 2.6 + uTime * 0.16 + sin(az * 1.3 - uTime * 0.09) * 1.6);
      float bandY = 0.12 + 0.09 * ribbon + 0.03 * sin(az * 5.0 + uTime * 0.3);
      float veil = exp(-pow((h - bandY) * 4.2, 2.0)) * smoothstep(-0.02, 0.10, h);
      float folds = smoothstep(0.22, 0.74, fbm(vec2(az * 2.3 + ribbon * 0.45 + uTime * 0.045, h * 2.0 - uTime * 0.06)));
      float rays = 0.45 + 0.55 * sin(az * 28.0 + uTime * 1.1 + ribbon * 3.0);
      vec3 aur = mix(vec3(0.08, 0.95, 0.74), vec3(0.34, 0.74, 1.0), clamp(h * 2.2, 0.0, 1.0));
      sky += aur * veil * folds * rays * min(1.0, uNight * 2.2) * 1.45;
      vec2 skyUV = vec2(dir.x / (abs(dir.y) + 0.45), dir.y);
      for (int k = 0; k < 2; k++) {
        float fk = float(k);
        float slot = floor(uTime / 9.0 + fk * 0.41);
        float ph = fract(uTime / 9.0 + fk * 0.41);
        if (ph < 0.13 && h > 0.08) {
          vec2 start = vec2(hash1(slot + fk * 19.0) * 2.4 - 1.2,
                            0.45 + 0.45 * hash1(slot + fk * 7.0 + 3.0));
          vec2 sd = normalize(vec2(0.82, -0.5));
          vec2 head = start + sd * (ph / 0.13) * 0.85;
          vec2 rel = skyUV - head;
          float along = dot(rel, sd), across = abs(dot(rel, vec2(-sd.y, sd.x)));
          float streak = smoothstep(0.018, 0.0, across) * smoothstep(0.0, 0.03, along)
                       * smoothstep(-0.32, 0.0, along);
          sky += vec3(1.0, 0.96, 0.82) * streak * uNight * 2.6
               * (1.0 - smoothstep(0.75, 1.0, ph / 0.13));
        }
      }
    }
    fragColor = vec4(pow(tonemap(sky), vec3(1.0 / 2.2)), 1.0);
  }`;
  // sky uses uResolution instead of a dummy texture; patched below via string replacement.
  const SKY_FS_FINAL = SKY_FS.replace('textureSize(uDummy, 0)', 'uResolution').replace('uniform float uAspect', 'uniform vec2 uResolution;\n  uniform float uAspect');

  const CLOUD_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec2 aCorner;
  layout(location=1) in vec3 aCenter;
  layout(location=2) in vec4 aParams; // size, tone, seed, kind
  uniform mat4 uViewProj;
  uniform vec3 uCamRight, uCamUp;
  uniform float uTime;
  out vec2 vUv;
  out float vTone, vSeed, vKind;
  out vec3 vWorld;
  void main() {
    vec3 c = aCenter + vec3(uTime * 0.55, sin(uTime * 0.12 + aParams.z) * 0.6, uTime * 0.14);
    if (aParams.w > 2.5) {
      // Fireflies wander gently around the hanging gardens.
      c.x += sin(uTime * 0.83 + aParams.z * 3.1) * 2.6;
      c.y += sin(uTime * 1.27 + aParams.z * 5.3) * 1.7;
      c.z += cos(uTime * 0.71 + aParams.z * 2.2) * 2.6;
    }
    float s = aParams.x;
    float flatness = aParams.w > 2.5 ? 1.0 : 0.58;
    vec2 cr = aCorner;
    if (aParams.w > 4.5) {
      float ang = uTime * 4.2 + aParams.z * 6.28;
      cr = vec2(aCorner.x * cos(ang) - aCorner.y * sin(ang),
                aCorner.x * sin(ang) + aCorner.y * cos(ang));
    }
    vec3 w = c + uCamRight * cr.x * s + uCamUp * cr.y * s * flatness;
    vWorld = w;
    vUv = aCorner;
    vTone = aParams.y;
    vSeed = aParams.z;
    vKind = aParams.w;
    gl_Position = uViewProj * vec4(w, 1.0);
  }`;

  const CLOUD_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  in float vTone, vSeed, vKind;
  in vec3 vWorld;
  uniform vec3 uSunDir, uSunColor, uFogColor, uCamPos, uCloudLight, uCloudShade;
  uniform float uFogDensity, uTime;
  out vec4 fragColor;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
               mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
  }
  vec3 tonemap(vec3 x) {
    x *= 0.74;
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }
  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    if (vKind > 2.5 && vKind < 3.5) {
      // Drifting fireflies around the underside gardens.
      float g = smoothstep(1.0, 0.0, r);
      vec3 fc = mix(vec3(0.55, 1.0, 0.90), vec3(1.0, 0.78, 0.36), vTone);
      fragColor = vec4(pow(tonemap(fc * 2.6), vec3(1.0 / 2.2)), g * g * 0.92);
      return;
    }
    if (vKind > 3.5 && vKind < 4.5) {
      // Dragon boost wake: luminous streaks in warm emerald and gold.
      float g = smoothstep(1.0, 0.0, r);
      vec3 wc = mix(vec3(0.45, 1.0, 0.80), vec3(1.0, 0.86, 0.52), vTone);
      fragColor = vec4(pow(tonemap(wc * 1.9), vec3(1.0 / 2.2)), g * g * 0.55);
      return;
    }
    if (vKind > 4.5) {
      // Celebration: fluttering colored voxel streamers.
      vec3 sc = vTone < 0.2 ? vec3(1.0, 0.82, 0.35) :
                vTone < 0.4 ? vec3(0.98, 0.38, 0.36) :
                vTone < 0.6 ? vec3(0.35, 0.72, 1.0) :
                vTone < 0.8 ? vec3(0.45, 0.95, 0.72) : vec3(1.0, 0.96, 0.88);
      float fade = smoothstep(1.0, 0.25, r);
      fragColor = vec4(pow(tonemap(sc * 1.5), vec3(1.0 / 2.2)), fade * 0.95);
      return;
    }
    vec2 nuv = vUv * 2.1 + vec2(vSeed, vSeed * 0.7);
    float n = noise(nuv) * 0.6 + noise(nuv * 2.3 + 17.0) * 0.4;
    float edge = smoothstep(1.0, 0.22, r + (n - 0.5) * 0.40);
    bool isMist = vKind > 0.5 && vKind < 1.5;
    float alpha = edge * (isMist ? 0.38 : 0.56);
    // Golden sunlit crowns, cool blue shadow pockets.
    float topLight = clamp(0.24 + vUv.y * 0.42 + vTone * 0.44 + n * 0.22, 0.0, 1.0);
    vec3 col = mix(uCloudShade, uCloudLight, topLight);
    col += uSunColor * pow(max(vUv.y, 0.0), 2.0) * (0.10 + vTone * 0.24);
    if (isMist) {
      col = mix(uCloudLight, vec3(1.15, 1.20, 1.24), 0.42);
      alpha = edge * 0.42;
    }
    if (vKind > 1.5) {
      col = mix(vec3(0.30, 0.92, 0.86), vec3(1.0, 0.88, 0.58), vTone) * 1.35;
      alpha = edge * 0.30;
    }
    float dist = length(vWorld - uCamPos);
    float fog = 1.0 - exp(-dist * uFogDensity * 0.78);
    col = mix(col, uFogColor, clamp(fog, 0.0, 0.88));
    fragColor = vec4(pow(tonemap(col), vec3(1.0 / 2.2)), alpha);
  }`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', gl.getShaderInfoLog(s), src.slice(0, 400));
      throw new Error('Shader compile failed');
    }
    return s;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
    return p;
  }
  function uniforms(gl, p, names) {
    const u = {};
    for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return u;
  }

  const DAYLIGHT = {
    golden: {
      sunDir: [-0.68, 0.50, 0.54],
      sunColor: [1.28, 0.94, 0.64], skyAmbient: [0.28, 0.39, 0.62], groundAmbient: [0.20, 0.24, 0.34],
      skyTop: [0.03, 0.16, 0.56], skyHorizon: [0.92, 0.56, 0.34], skyLow: [0.13, 0.30, 0.60],
      fogColor: [0.20, 0.38, 0.66], fogSunColor: [1.15, 0.78, 0.50],
      cloudLight: [1.16, 1.00, 0.86], cloudShade: [0.36, 0.46, 0.68], night: 0.0, fogDensity: 0.00038
    },
    noon: {
      sunDir: [-0.36, 0.86, 0.36],
      sunColor: [1.32, 1.28, 1.12], skyAmbient: [0.36, 0.48, 0.72], groundAmbient: [0.26, 0.32, 0.42],
      skyTop: [0.05, 0.28, 0.78], skyHorizon: [0.52, 0.74, 0.96], skyLow: [0.36, 0.60, 0.88],
      fogColor: [0.40, 0.62, 0.86], fogSunColor: [1.00, 1.00, 0.92],
      cloudLight: [1.24, 1.26, 1.28], cloudShade: [0.58, 0.68, 0.86], night: 0.0, fogDensity: 0.00042
    },
    dusk: {
      sunDir: [-0.86, 0.22, -0.46],
      sunColor: [1.65, 0.78, 0.50], skyAmbient: [0.26, 0.28, 0.54], groundAmbient: [0.22, 0.24, 0.36],
      skyTop: [0.06, 0.12, 0.38], skyHorizon: [1.06, 0.48, 0.36], skyLow: [0.28, 0.22, 0.38],
      fogColor: [0.52, 0.36, 0.46], fogSunColor: [1.30, 0.68, 0.44],
      cloudLight: [1.22, 0.78, 0.64], cloudShade: [0.34, 0.30, 0.50], night: 0.25, fogDensity: 0.00072
    },
    night: {
      sunDir: [-0.62, 0.44, -0.64],
      sunColor: [0.22, 0.34, 0.64], skyAmbient: [0.14, 0.22, 0.42], groundAmbient: [0.14, 0.20, 0.34],
      skyTop: [0.015, 0.04, 0.13], skyHorizon: [0.09, 0.14, 0.30], skyLow: [0.04, 0.07, 0.16],
      fogColor: [0.06, 0.11, 0.22], fogSunColor: [0.20, 0.28, 0.48],
      cloudLight: [0.32, 0.40, 0.60], cloudShade: [0.12, 0.16, 0.28], night: 1.0, fogDensity: 0.00068
    }
  };

  function mixLight(a, b, t) {
    const o = {};
    const keys = Object.keys(a);
    for (const k of keys) {
      if (typeof a[k] === 'number') o[k] = P.mix(a[k], b[k], t);
      else o[k] = a[k].map((v, i) => P.mix(v, b[k][i], t));
    }
    const l = Math.hypot(o.sunDir[0], o.sunDir[1], o.sunDir[2]) || 1;
    o.sunDir = o.sunDir.map(v => v / l);
    return o;
  }

  class Renderer {
    constructor(canvas, scene, opts) {
      opts = opts || {};
      this.canvas = canvas;
      this.scene = scene;
      this.gl = canvas.getContext('webgl2', {
        antialias: !!opts.antialias, alpha: false, depth: true, powerPreference: 'high-performance',
        preserveDrawingBuffer: false
      });
      if (!this.gl) throw new Error('WebGL2 is required');
      const gl = this.gl;
      this.useShadows = opts.shadows !== false;
      this.shadowSize = opts.shadowSize || 1024;

      this.voxProg = program(gl, VOX_VS, VOX_FS);
      this.voxU = uniforms(gl, this.voxProg, [
        'uModel', 'uViewProj', 'uLightVP', 'uTime', 'uSunDir', 'uSunColor',
        'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogSunColor', 'uCamPos',
        'uFogDensity', 'uNight', 'uShadowsOn', 'uShadowMap'
      ]);
      this.shProg = program(gl, SHADOW_VS, SHADOW_FS);
      this.shU = uniforms(gl, this.shProg, ['uModel', 'uLightVP']);
      this.skyProg = program(gl, SKY_VS, SKY_FS_FINAL);
      this.skyU = uniforms(gl, this.skyProg, [
        'uCamRight', 'uCamUp', 'uCamFwd', 'uSunDir', 'uSkyTop', 'uSkyHorizon', 'uSkyLow',
        'uSunColor', 'uFogColor', 'uAspect', 'uTanHalf', 'uTime', 'uNight', 'uResolution'
      ]);
      this.cloudProg = program(gl, CLOUD_VS, CLOUD_FS);
      this.cloudU = uniforms(gl, this.cloudProg, [
        'uViewProj', 'uCamRight', 'uCamUp', 'uTime', 'uSunDir', 'uSunColor',
        'uFogColor', 'uCamPos', 'uCloudLight', 'uCloudShade', 'uFogDensity'
      ]);

      // Upload all static chunk geometry.
      this.gpuChunks = [];
      let totalVerts = 0, totalTris = 0;
      for (const ch of scene.chunks) {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, ch.vbo, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, 6);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, gl.BYTE, false, 16, 10);
        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ch.ibo, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        const model = new Float32Array(16);
        M4.ident(model);
        model[0] = ch.scale; model[5] = ch.scale; model[10] = ch.scale;
        model[12] = ch.origin[0]; model[13] = ch.origin[1]; model[14] = ch.origin[2];
        this.gpuChunks.push({
          vao, indexCount: ch.indexCount, indexType: ch.indexType,
          center: ch.center, radius: ch.radius, shadows: ch.shadows, model
        });
        totalVerts += ch.vertexCount; totalTris += ch.indexCount / 3;
      }
      this.stats = { chunks: this.gpuChunks.length, vertices: totalVerts, triangles: totalTris };

      // Upload dynamic meshes.
      const uploadDynamic = (mesh) => {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vbo, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, 6);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, gl.BYTE, false, 16, 10);
        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        return { vao, indexCount: mesh.indexCount, indexType: mesh.indexType, mesh };
      };
      this.airshipGPU = scene.airships.map(a => uploadDynamic(a.mesh));
      this.propellerGPU = uploadDynamic(scene.propellerMesh);
      this.sailGPU = uploadDynamic(scene.sailMesh);
      this.birdGPU = uploadDynamic(scene.birdMesh);

      // Articulated sky dragon (same voxel shader, shared upload helper).
      const dragon = global.SM.DRAGON.build();
      this.dragonGPU = {
        body: uploadDynamic(dragon.body),
        neck: uploadDynamic(dragon.neck),
        wingInnerR: uploadDynamic(dragon.wingInnerR),
        wingInnerL: uploadDynamic(dragon.wingInnerL),
        wingOuterR: uploadDynamic(dragon.wingOuterR),
        wingOuterL: uploadDynamic(dragon.wingOuterL),
        tail: dragon.tail.map(uploadDynamic),
        fin: uploadDynamic(dragon.fin)
      };
      const courier = global.SM.COURIER;
      this.hoopGPU = uploadDynamic(courier.buildHoopMesh());
      this.chevronGPU = uploadDynamic(courier.buildChevronMesh());

      // Shadow map.
      if (this.useShadows) {
        this.shadowFBO = gl.createFramebuffer();
        this.shadowTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize,
                      0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
        gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      // Cloud billboard VBO (static puffs + a dynamic wake tail) + sorted index buffer.
      const puffs = scene.puffs;
      this.maxWake = 96;
      this.wakes = [];
      this.wakeAccum = 0;
      this.maxStreamers = 180;
      this.streamers = [];
      const cloudData = new Float32Array((puffs.length + this.maxWake + this.maxStreamers) * 4 * 9);
      let o = 0;
      this.puffOrder = [];
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        this.puffOrder.push(i);
        for (let k = 0; k < 4; k++) {
          const cx = (k === 0 || k === 3) ? -1 : 1;
          const cy = (k < 2) ? -1 : 1;
          cloudData[o++] = cx; cloudData[o++] = cy;
          cloudData[o++] = p.x; cloudData[o++] = p.y; cloudData[o++] = p.z;
          cloudData[o++] = p.size; cloudData[o++] = p.tone; cloudData[o++] = p.seed; cloudData[o++] = p.kind;
        }
      }
      this.cloudData = cloudData;
      this.wakeOffsetFloats = puffs.length * 4 * 9;
      this.streamerOffsetFloats = (puffs.length + this.maxWake) * 4 * 9;
      this.cloudVAO = gl.createVertexArray();
      gl.bindVertexArray(this.cloudVAO);
      const cb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cb);
      gl.bufferData(gl.ARRAY_BUFFER, cloudData, gl.DYNAMIC_DRAW);
      this.cloudVBO = cb;
      const stride = 9 * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 8);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 20);
      this.cloudIBO = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cloudIBO);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, (puffs.length + this.maxWake + this.maxStreamers) * 6 * 4, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(null);
      this.cloudIndices = new Uint32Array((puffs.length + this.maxWake + this.maxStreamers) * 6);
      this.cloudDepths = new Float32Array(puffs.length + this.maxWake + this.maxStreamers);

      this.view = new Float32Array(16);
      this.proj = new Float32Array(16);
      this.vp = new Float32Array(16);
      this.lightVP = new Float32Array(16);
      this.model = new Float32Array(16);
      this.day = Object.assign({}, DAYLIGHT.golden);
      this.targetDay = DAYLIGHT.golden;
      this.time = 0;
      this.frameStats = { drawnChunks: 0, drawnTris: 0 };
    }

    setDaylight(name) { this.targetDay = DAYLIGHT[name] || DAYLIGHT.golden; }

    resize(w, h) {
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
      }
    }

    // Frustum planes from a view-projection matrix (Gribb-Hartmann).
    extractFrustum(m) {
      const planes = [];
      for (let axis = 0; axis < 3; axis++) {
        for (const sign of [1, -1]) {
          const p = [
            m[3] + sign * m[axis], m[7] + sign * m[4 + axis],
            m[11] + sign * m[8 + axis], m[15] + sign * m[12 + axis]
          ];
          const l = Math.hypot(p[0], p[1], p[2]) || 1;
          planes.push([p[0] / l, p[1] / l, p[2] / l, p[3] / l]);
        }
      }
      return planes;
    }
    inFrustum(planes, c, r) {
      for (let i = 0; i < 6; i++) {
        const p = planes[i];
        if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -r) return false;
      }
      return true;
    }

    render(cam, dt, opts) {
      const gl = this.gl;
      this.time += dt;
      // Smoothly interpolate daylight.
      const t = 1 - Math.exp(-dt * 2.2);
      this.day = mixLight(this.day, this.targetDay, Math.min(1, t));
      const L = this.day;
      const w = this.canvas.width, h = this.canvas.height;
      gl.viewport(0, 0, w, h);

      // Camera matrices.
      const eye = cam.pos, target = cam.target;
      const fov = cam.fov || 0.88;
      let fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
      const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      let rx = -fz, ry = 0, rz = fx;
      const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const bx = ry * fz - rz * fy, by = rz * fx - rx * fz, bz = rx * fy - ry * fx;
      const cr = Math.cos(cam.roll || 0), sr = Math.sin(cam.roll || 0);
      const right = [rx * cr + bx * sr, ry * cr + by * sr, rz * cr + bz * sr];
      const up = [bx * cr - rx * sr, by * cr - ry * sr, bz * cr - rz * sr];
      const fwd = [fx, fy, fz];
      M4.lookAt(this.view, eye, target, up);
      M4.perspective(this.proj, fov, w / Math.max(1, h), 0.6, 2600);
      M4.mul(this.vp, this.proj, this.view);
      const planes = this.extractFrustum(this.vp);

      // Directional shadow frustum follows the neighborhood of the camera target.
      const focus = [P.clamp(target[0], -400, 400), P.clamp(target[1], -200, 260), P.clamp(target[2], -600, 300)];
      const sd = L.sunDir;
      const lEye = [focus[0] + sd[0] * 320, focus[1] + sd[1] * 320, focus[2] + sd[2] * 320];
      const lView = new Float32Array(16);
      M4.lookAt(lView, lEye, focus, [0, 1, 0]);
      const lProj = new Float32Array(16);
      M4.ortho(lProj, -250, 250, -250, 250, 10, 760);
      M4.mul(this.lightVP, lProj, lView);
      const lightPlanes = this.extractFrustum(this.lightVP);

      // Cull static chunks.
      const visible = [];
      const maxDist = opts.maxDist || 1800;
      let drawnTris = 0;
      for (const ch of this.gpuChunks) {
        const dx = ch.center[0] - eye[0], dy = ch.center[1] - eye[1], dz = ch.center[2] - eye[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > (maxDist + ch.radius) * (maxDist + ch.radius)) continue;
        if (!this.inFrustum(planes, ch.center, ch.radius)) continue;
        visible.push(ch);
        drawnTris += ch.indexCount / 3;
      }
      this.frameStats.drawnChunks = visible.length;
      this.frameStats.drawnTris = Math.round(drawnTris);

      // --- Shadow pass ---
      if (this.useShadows && opts.shadows !== false) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.viewport(0, 0, this.shadowSize, this.shadowSize);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.shProg);
        gl.uniformMatrix4fv(this.shU.uLightVP, false, this.lightVP);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        for (const ch of visible) {
          if (!ch.shadows) continue;
          if (!this.inFrustum(lightPlanes, ch.center, ch.radius)) continue;
          gl.uniformMatrix4fv(this.shU.uModel, false, ch.model);
          gl.bindVertexArray(ch.vao);
          gl.drawElements(gl.TRIANGLES, ch.indexCount, ch.indexType, 0);
        }
        gl.cullFace(gl.BACK);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
      }

      // --- Sky pass ---
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(this.skyProg);
      gl.uniform3fv(this.skyU.uCamRight, right);
      gl.uniform3fv(this.skyU.uCamUp, up);
      gl.uniform3fv(this.skyU.uCamFwd, fwd);
      gl.uniform3fv(this.skyU.uSunDir, L.sunDir);
      gl.uniform3fv(this.skyU.uSkyTop, L.skyTop);
      gl.uniform3fv(this.skyU.uSkyHorizon, L.skyHorizon);
      gl.uniform3fv(this.skyU.uSkyLow, L.skyLow);
      gl.uniform3fv(this.skyU.uSunColor, L.sunColor);
      gl.uniform3fv(this.skyU.uFogColor, L.fogColor);
      gl.uniform1f(this.skyU.uAspect, w / Math.max(1, h));
      gl.uniform1f(this.skyU.uTanHalf, Math.tan(fov / 2));
      gl.uniform1f(this.skyU.uTime, this.time);
      gl.uniform1f(this.skyU.uNight, L.night);
      gl.uniform2f(this.skyU.uResolution, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // --- Voxel pass ---
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(this.voxProg);
      const vu = this.voxU;
      gl.uniformMatrix4fv(vu.uViewProj, false, this.vp);
      gl.uniformMatrix4fv(vu.uLightVP, false, this.lightVP);
      gl.uniform1f(vu.uTime, this.time);
      gl.uniform3fv(vu.uSunDir, L.sunDir);
      gl.uniform3fv(vu.uSunColor, L.sunColor);
      gl.uniform3fv(vu.uSkyAmbient, L.skyAmbient);
      gl.uniform3fv(vu.uGroundAmbient, L.groundAmbient);
      gl.uniform3fv(vu.uFogColor, L.fogColor);
      gl.uniform3fv(vu.uFogSunColor, L.fogSunColor);
      gl.uniform3fv(vu.uCamPos, eye);
      gl.uniform1f(vu.uFogDensity, L.fogDensity);
      gl.uniform1f(vu.uNight, L.night);
      gl.uniform1f(vu.uShadowsOn, this.useShadows && opts.shadows !== false ? 1 : 0);
      if (this.useShadows) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
        gl.uniform1i(vu.uShadowMap, 0);
      }
      for (const ch of visible) {
        gl.uniformMatrix4fv(vu.uModel, false, ch.model);
        gl.bindVertexArray(ch.vao);
        gl.drawElements(gl.TRIANGLES, ch.indexCount, ch.indexType, 0);
      }

      // --- Animated dynamic voxel entities ---
      const drawDyn = (gpu, model) => {
        gl.uniformMatrix4fv(vu.uModel, false, model);
        gl.bindVertexArray(gpu.vao);
        gl.drawElements(gl.TRIANGLES, gpu.indexCount, gpu.indexType, 0);
      };
      const T = this.time;
      for (let i = 0; i < this.scene.airships.length; i++) {
        const a = this.scene.airships[i], gpu = this.airshipGPU[i];
        const ang = T * a.speed + a.phase;
        const pos = [
          a.center[0] + Math.cos(ang) * a.rx,
          a.y + Math.sin(T * 0.35 + a.phase) * a.amp,
          a.center[2] + Math.sin(ang) * a.rz
        ];
        const dirSign = a.speed >= 0 ? 1 : -1;
        const tanX = -Math.sin(ang) * a.rx * dirSign, tanZ = Math.cos(ang) * a.rz * dirSign;
        // Mesh bow points along -X; rotate so the bow follows the flight tangent.
        const yaw = -Math.atan2(tanZ, tanX) + Math.PI;
        const pitch = Math.sin(T * 0.4 + a.phase) * 0.03;
        const roll = -Math.cos(ang) * 0.07;
        const s = a.scale || 1;
        // meshLocal packs fixed-point 1/8 voxel coordinates.
        M4.fromTRS(this.model, pos, yaw, pitch, roll, 0.125 * s);
        drawDyn(gpu, this.model);
        // Spinning propeller at the stern.
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const pPos = [pos[0] - cy * 13 * s, pos[1] - 4.5 * s, pos[2] + sy * 13 * s];
        M4.fromTRS(this.model, pPos, yaw, T * 9.0, 0, 0.125 * s);
        drawDyn(this.propellerGPU, this.model);
        a.currentPos = pos;
      }
      // Windmill sails rotating around their local X axis.
      for (const wm of this.scene.windmills) {
        M4.fromTRS(this.model, wm.pos, 0.35, T * wm.speed + wm.phase, 0, wm.scale * 0.9 * 0.125);
        drawDyn(this.sailGPU, this.model);
      }
      // Bird flocks.
      if (opts.birds !== false) {
        for (const b of this.scene.birds) {
          const ang = T * b.speed + b.phase;
          const pos = [
            b.center[0] + Math.cos(ang) * b.radius,
            b.center[1] + b.height + Math.sin(T * 0.8 + b.phase) * 2.5,
            b.center[2] + Math.sin(ang) * b.radius
          ];
          const yaw = -ang - Math.PI / 2;
          const flap = Math.sin(T * 11 + b.phase) * 0.45;
          M4.fromTRS(this.model, pos, yaw, flap, 0, b.scale * 0.125 * 0.7);
          drawDyn(this.birdGPU, this.model);
        }
      }
      // Articulated dragon ride and courier hoops.
      if (opts.dragon) this.drawDragon(opts.dragon, drawDyn);
      if (opts.courier) this.drawCourier(opts.courier, drawDyn);

      // --- Soft clouds, wakes & celebration streamers (sorted back-to-front) ---
      this.updateWakes(dt, opts.dragon);
      this.updateStreamers(dt);
      const order = this.puffOrder, depths = this.cloudDepths;
      const puffs = this.scene.puffs;
      const driftX = T * 0.55, driftZ = T * 0.14;
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        const dx = p.x + driftX - eye[0], dy = p.y - eye[1], dz = p.z + driftZ - eye[2];
        depths[i] = dx * dx + dy * dy + dz * dz;
        order[i] = i;
      }
      const wakeCount = this.wakes.length;
      for (let j = 0; j < wakeCount; j++) {
        const w = this.wakes[j], idx = puffs.length + j;
        const dx = w.x - eye[0], dy = w.y - eye[1], dz = w.z - eye[2];
        depths[idx] = dx * dx + dy * dy + dz * dz;
        order[idx] = idx;
      }
      const streamerCount = this.streamers.length;
      for (let j = 0; j < streamerCount; j++) {
        const st = this.streamers[j], idx = puffs.length + this.maxWake + j;
        const dx = st.x - eye[0], dy = st.y - eye[1], dz = st.z - eye[2];
        depths[idx] = dx * dx + dy * dy + dz * dz;
        order[idx] = idx;
      }
      const active = order.slice(0, puffs.length + wakeCount + streamerCount);
      active.sort((a, b) => depths[b] - depths[a]);
      let oi = 0;
      for (let k = 0; k < active.length; k++) {
        const b = active[k] * 4;
        this.cloudIndices[oi++] = b; this.cloudIndices[oi++] = b + 1; this.cloudIndices[oi++] = b + 2;
        this.cloudIndices[oi++] = b; this.cloudIndices[oi++] = b + 2; this.cloudIndices[oi++] = b + 3;
      }
      gl.useProgram(this.cloudProg);
      const cu = this.cloudU;
      gl.uniformMatrix4fv(cu.uViewProj, false, this.vp);
      gl.uniform3fv(cu.uCamRight, right);
      gl.uniform3fv(cu.uCamUp, up);
      gl.uniform1f(cu.uTime, T);
      gl.uniform3fv(cu.uSunDir, L.sunDir);
      gl.uniform3fv(cu.uSunColor, L.sunColor);
      gl.uniform3fv(cu.uFogColor, L.fogColor);
      gl.uniform3fv(cu.uCamPos, eye);
      gl.uniform3fv(cu.uCloudLight, L.cloudLight);
      gl.uniform3fv(cu.uCloudShade, L.cloudShade);
      gl.uniform1f(cu.uFogDensity, L.fogDensity);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.cloudVAO);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cloudIBO);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, this.cloudIndices);
      gl.drawElements(gl.TRIANGLES, oi, gl.UNSIGNED_INT, 0);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.bindVertexArray(null);
    }

    // Hierarchical articulated dragon: body, neck/head, folding wings and undulating tail.
    drawDragon(s, drawDyn) {
      const M = M4, scale = 0.125 * (s.scale || 0.85);
      const frame = new Float32Array(16);
      // Flight yaw is +X right; fromTRS yaw maps local -Z to -sin(yaw), so invert it.
      M.fromTRS(frame, s.pos, -s.yaw, s.pitch, -s.roll, 1.0);
      const tmp = new Float32Array(16), composed = new Float32Array(16);
      const scaled = new Float32Array(16);
      function part(parent, off, yaw, pitch, roll, gpu) {
        M.fromTRS(tmp, off, yaw, pitch, roll, 1.0);
        M.mul(composed, parent, tmp);
        scaled.set(composed);
        for (let k = 0; k < 12; k++) scaled[k] *= scale;
        drawDyn(gpu, scaled);
        return composed.slice();
      }
      const phase = s.flapPhase || 0;
      const amp = s.amp || 0.42;
      const fold = s.fold || 0;
      const beat = Math.sin(phase) * amp + 0.10;
      const outerBeat = Math.sin(phase - 0.85) * amp * 0.85;

      part(frame, [0, 0, 0], 0, 0, 0, this.dragonGPU.body);
      part(frame, [0, 1.1, -5.6], Math.sin(phase * 0.35) * 0.05,
           -s.pitch * 0.25 + Math.sin(phase * 0.5) * 0.04,
           -s.roll * 0.3, this.dragonGPU.neck);
      const innerR = part(frame, [3.5, 1.6, -3.2], -fold * 0.62, 0, beat, this.dragonGPU.wingInnerR);
      const innerL = part(frame, [-3.5, 1.6, -3.2], fold * 0.62, 0, -beat, this.dragonGPU.wingInnerL);
      part(innerR, [15.2, 0.4, 1.0], -fold * 0.78, 0, outerBeat, this.dragonGPU.wingOuterR);
      part(innerL, [-15.2, 0.4, 1.0], fold * 0.78, 0, -outerBeat, this.dragonGPU.wingOuterL);

      let tp = frame;
      for (let i = 0; i < this.dragonGPU.tail.length; i++) {
        const off = i === 0 ? [0, -0.2, 7.8] : [0, -0.08, 4.4];
        const sway = Math.sin(phase * 0.55 - i * 0.72) * (0.10 + i * 0.028) + (s.yawRate || 0) * 0.10;
        const und = Math.cos(phase * 0.5 - i * 0.62) * 0.06;
        tp = part(tp, off, sway, und, -s.roll * 0.1, this.dragonGPU.tail[i]);
      }
      // Broad diamond tail fin follows the last articulated segment.
      part(tp, [0, 0, 5.2], Math.sin(phase * 0.55 - 3.4) * 0.22, 0, -s.roll * 0.1, this.dragonGPU.fin);
      // Tail tip in world space for wake emission.
      this.lastTailTip = [
        tp[0] * 0 + tp[4] * 0 + tp[8] * 7 + tp[12],
        tp[1] * 0 + tp[5] * 0 + tp[9] * 7 + tp[13],
        tp[2] * 0 + tp[6] * 0 + tp[10] * 7 + tp[14]
      ];
    }

    updateWakes(dt, s) {
      const gl = this.gl;
      for (let i = this.wakes.length - 1; i >= 0; i--) {
        const w = this.wakes[i];
        w.age += dt;
        if (w.age >= w.life) { this.wakes.splice(i, 1); continue; }
        w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt;
        w.vx *= 0.97; w.vy *= 0.97; w.vz *= 0.97;
      }
      if (s) {
        const rate = s.boost ? 68 : (s.speed > 40 ? 12 : 3);
        this.wakeAccum += dt * rate;
        while (this.wakeAccum >= 1 && this.wakes.length < this.maxWake) {
          this.wakeAccum -= 1;
          const fwd = s.fwd || [0, 0, -1];
          const fromTail = Math.random() < 0.7 && this.lastTailTip;
          const base = fromTail ? this.lastTailTip : s.pos;
          const j = s.boost ? 2.8 : 1.3;
          this.wakes.push({
            x: base[0] + (Math.random() - 0.5) * j,
            y: base[1] + (Math.random() - 0.5) * j,
            z: base[2] + (Math.random() - 0.5) * j,
            vx: -fwd[0] * (s.boost ? 26 : 7) + (Math.random() - 0.5) * 3,
            vy: -fwd[1] * (s.boost ? 26 : 7) + (Math.random() - 0.5) * 3 + 0.8,
            vz: -fwd[2] * (s.boost ? 26 : 7) + (Math.random() - 0.5) * 3,
            age: 0, life: s.boost ? 0.9 : 0.55,
            size: s.boost ? 4.2 : 1.7, tone: Math.random() * 0.4,
            seed: Math.random() * 100
          });
        }
      }
      let o = this.wakeOffsetFloats;
      for (const w of this.wakes) {
        const life = 1 - w.age / w.life;
        const sz = w.size * (0.45 + life * 0.55);
        const tone = P.clamp(w.tone + (1 - life) * 0.6, 0, 1);
        for (let k = 0; k < 4; k++) {
          this.cloudData[o++] = (k === 0 || k === 3) ? -1 : 1;
          this.cloudData[o++] = (k < 2) ? -1 : 1;
          this.cloudData[o++] = w.x; this.cloudData[o++] = w.y; this.cloudData[o++] = w.z;
          this.cloudData[o++] = sz; this.cloudData[o++] = tone; this.cloudData[o++] = w.seed;
          this.cloudData[o++] = 4.0;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, this.wakeOffsetFloats * 4,
        this.cloudData.subarray(this.wakeOffsetFloats, o));
    }

    // Luminous gold hoops (one shared mesh) and a subtle next-gate chevron.
    drawCourier(state, drawDyn) {
      const M = M4, gates = global.SM.COURIER.GATES, m = new Float32Array(16);
      const pulse = this.time * 2.4;
      for (let i = 0; i < gates.length; i++) {
        const g = gates[i], n = g.normal;
        const yaw = Math.atan2(-n[0], -n[2]);
        const pitch = Math.asin(P.clamp(n[1], -0.999, 0.999));
        const cleared = i < state.index;
        const active = i === state.index && !state.done;
        const flash = (i === state.flashIndex) ? (state.flash || 0) : 0;
        const spin = active ? Math.sin(pulse) * 0.06 : (cleared ? this.time * 0.5 + flash * 2.4 : 0);
        const scale = 0.34375 * (active ? (1 + Math.sin(pulse * 1.5) * 0.015) : (1 + flash * 0.22));
        M.fromTRS(m, g.pos, yaw + spin, pitch, cleared ? this.time * 0.25 : 0, scale);
        drawDyn(this.hoopGPU, m);
      }
      if (state.cue && !state.done) {
        const d = state.cue;
        const yaw = Math.atan2(-d[0], -d[2]);
        const pitch = Math.asin(P.clamp(d[1], -0.999, 0.999));
        M.fromTRS(m, state.cuePos, yaw, pitch, Math.sin(this.time * 3) * 0.12, 0.125 * 2.4);
        drawDyn(this.chevronGPU, m);
      }
    }

    burstStreamers(pos) {
      this.streamers.length = 0;
      for (let i = 0; i < this.maxStreamers; i++) {
        const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.25) * Math.PI;
        const spd = 12 + Math.random() * 34;
        this.streamers.push({
          x: pos[0] + (Math.random() - 0.5) * 6,
          y: pos[1] + (Math.random() - 0.5) * 4,
          z: pos[2] + (Math.random() - 0.5) * 6,
          vx: Math.cos(a) * Math.cos(e) * spd,
          vy: Math.sin(e) * spd + 10,
          vz: Math.sin(a) * Math.cos(e) * spd,
          age: 0, life: 2.8 + Math.random() * 2.2,
          size: 1.4 + Math.random() * 1.8,
          tone: Math.random(), seed: Math.random() * 100
        });
      }
    }

    updateStreamers(dt) {
      const gl = this.gl;
      for (let i = this.streamers.length - 1; i >= 0; i--) {
        const st = this.streamers[i];
        st.age += dt;
        if (st.age >= st.life) { this.streamers.splice(i, 1); continue; }
        st.vy -= 16 * dt;
        st.vx *= 0.985; st.vz *= 0.985;
        st.x += st.vx * dt; st.y += st.vy * dt; st.z += st.vz * dt;
      }
      let o = this.streamerOffsetFloats;
      for (const st of this.streamers) {
        const life = 1 - st.age / st.life;
        const sz = st.size * (0.5 + life * 0.5);
        for (let k = 0; k < 4; k++) {
          this.cloudData[o++] = (k === 0 || k === 3) ? -1 : 1;
          this.cloudData[o++] = (k < 2) ? -1 : 1;
          this.cloudData[o++] = st.x; this.cloudData[o++] = st.y; this.cloudData[o++] = st.z;
          this.cloudData[o++] = sz; this.cloudData[o++] = st.tone; this.cloudData[o++] = st.seed;
          this.cloudData[o++] = 5.0;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, this.streamerOffsetFloats * 4,
        this.cloudData.subarray(this.streamerOffsetFloats, o));
    }
  }

  global.SM.RENDER = { Renderer, DAYLIGHT, mixLight };
})(window);
