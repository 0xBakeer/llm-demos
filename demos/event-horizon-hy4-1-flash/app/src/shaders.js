// All GLSL ES 3.00 shader sources. No external assets or includes.

export const FULLSCREEN_VS = `#version 300 es
precision highp float;
precision highp int;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const RAYMARCH_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform vec2  uResolution;
uniform vec3  uCamPos;
uniform vec3  uCamFwd;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uTime;
uniform float uSpin;
uniform float uTemp;
uniform float uDoppler;
uniform int   uPalette;
uniform float uJets;
uniform float uJetSurge;
uniform float uFlare;
uniform float uNear;
uniform float uFar;

// ---------------------------------------------------------------- noise
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}

float fbm3(vec3 p) {
  float s = 0.0, a = 0.55;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.07 + vec3(11.3, 7.7, 5.1);
    a *= 0.5;
  }
  return s;
}

float fbm4(vec3 p) {
  float s = 0.0, a = 0.52;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec3(9.1, 3.7, 13.5);
    a *= 0.5;
  }
  return s;
}

// ---------------------------------------------------------------- palette
vec3 diskPalette(float t) {
  vec3 c0, c1, c2, c3;
  if (uPalette == 1) {
    c0 = vec3(0.97, 0.99, 1.00);
    c1 = vec3(0.58, 0.82, 1.00);
    c2 = vec3(0.22, 0.42, 0.98);
    c3 = vec3(0.09, 0.07, 0.40);
  } else if (uPalette == 2) {
    c0 = vec3(1.00, 0.94, 0.86);
    c1 = vec3(1.00, 0.45, 0.24);
    c2 = vec3(0.86, 0.10, 0.14);
    c3 = vec3(0.22, 0.015, 0.06);
  } else {
    c0 = vec3(1.00, 0.98, 0.92);
    c1 = vec3(1.00, 0.72, 0.34);
    c2 = vec3(0.95, 0.32, 0.08);
    c3 = vec3(0.30, 0.045, 0.025);
  }
  t = clamp(t, 0.0, 1.0);
  if (t < 0.32) return mix(c0, c1, t / 0.32);
  if (t < 0.68) return mix(c1, c2, (t - 0.32) / 0.36);
  return mix(c2, c3, (t - 0.68) / 0.32);
}

vec3 ringColor() {
  if (uPalette == 1) return vec3(0.72, 0.88, 1.0);
  if (uPalette == 2) return vec3(1.0, 0.48, 0.36);
  return vec3(1.0, 0.82, 0.56);
}

// ---------------------------------------------------------------- starfield & Milky Way
vec3 starLayer(vec3 d, float scale, float thresh, float strength) {
  vec3 p = d * scale;
  vec3 c = floor(p);
  vec3 f = fract(p);
  float h = hash13(c);
  if (h < thresh) return vec3(0.0);
  vec3 off = vec3(
    hash13(c + vec3(1.7, 9.2, 3.1)),
    hash13(c + vec3(8.3, 2.8, 5.4)),
    hash13(c + vec3(4.4, 6.1, 7.9))
  );
  vec3 diff = f - off;
  float dist2 = dot(diff, diff);
  float b = smoothstep(thresh, 1.0, h);
  float star = exp(-dist2 * 105.0) + 0.18 * exp(-dist2 * 20.0);
  float temp = hash13(c + vec3(21.4, 5.2, 9.8));
  vec3 tint = mix(vec3(0.60, 0.76, 1.0), vec3(1.0, 0.80, 0.58), temp);
  return tint * star * b * b * strength;
}

vec3 background(vec3 d) {
  // Tilted galactic plane
  vec3 g = d;
  float ca = 0.866, sa = 0.5;
  g = vec3(ca * g.x - sa * g.y, sa * g.x + ca * g.y, g.z);
  float cb = 0.94, sb = 0.34;
  g = vec3(g.x, cb * g.y - sb * g.z, sb * g.y + cb * g.z);

  float warp = 0.10 * sin(g.x * 3.2 + g.z * 1.4) + 0.05 * sin(g.z * 6.0);
  float band = exp(-pow((g.y + warp) * 3.1, 2.0) * 1.35);
  float core = exp(-pow(length(g.xz - vec2(0.42, -0.28)) * 2.4, 2.0));

  float n1 = fbm4(d * 3.4 + vec3(1.3, 0.0, 2.7));
  float n2 = fbm3(d * 8.5 + vec3(4.1, 2.0, 0.5));
  float dust = smoothstep(0.38, 0.76, fbm3(d * 6.5 + vec3(11.0, 3.0, 7.0)));

  vec3 neb = mix(vec3(0.035, 0.060, 0.16), vec3(0.16, 0.26, 0.52), n1);
  neb += vec3(0.34, 0.12, 0.27) * pow(n2, 2.2) * 0.75;
  neb += vec3(0.52, 0.34, 0.16) * core * (0.4 + 0.6 * n1) * 1.05;
  vec3 col = vec3(0.0020, 0.0032, 0.0090);
  col += neb * band * (0.25 + 0.75 * n1) * (1.0 - dust * 0.72) * 0.30;
  col += vec3(0.08, 0.10, 0.18) * band * 0.045;
  col += vec3(0.04, 0.028, 0.075) * pow(n1, 2.0) * 0.16;

  col += starLayer(d, 42.0,  0.968, 3.4);
  col += starLayer(d, 98.0,  0.978, 2.15);
  col += starLayer(d, 195.0, 0.985, 1.25);
  return col;
}

void main() {
  vec2 uv = (vUv * 2.0 - 1.0);
  vec3 rayDir = normalize(uCamFwd
    + uv.x * uTanHalfFov * uAspect * uCamRight
    + uv.y * uTanHalfFov * uCamUp);

  vec3 pos = uCamPos;
  vec3 vel = rayDir;
  vec3 hvec = cross(pos, vel);
  float h2 = dot(hvec, hvec);
  float grav = 1.5 * uSpin;

  vec3 accum = vec3(0.0);
  vec3 ringAccum = vec3(0.0);
  float trans = 1.0;
  float path = 0.0;
  float hitDist = 1.0e6;
  bool captured = false;
  bool depthSet = false;
  vec3 rcol = ringColor();

  for (int i = 0; i < 156; i++) {
    float r = length(pos);
    if (r < 1.015) { captured = true; hitDist = path; break; }
    if (r > 72.0 && dot(pos, vel) > 0.0) break;

    float rc = length(pos.xz);
    float dt = clamp(0.032 + 0.052 * (r - 1.0), 0.026, 0.58);
    if (rc > 2.0 && rc < 14.6) dt = min(dt, max(0.030, 0.55 * abs(pos.y) + 0.026));
    if (abs(pos.x) + abs(pos.z) < 3.2 && abs(pos.y) < 23.0) dt = min(dt, 0.24);

    float invR = 1.0 / r;
    float invR5 = invR * invR * invR * invR * invR;
    vec3 acc = (-grav * h2 * invR5) * pos;
    vec3 nextPos = pos + vel * dt + 0.5 * acc * dt * dt;
    float rn = max(length(nextPos), 0.6);
    float invRn = 1.0 / rn;
    vec3 acc2 = (-grav * h2 * invRn * invRn * invRn * invRn * invRn) * nextPos;
    vec3 nextVel = vel + 0.5 * (acc + acc2) * dt;

    vec3 mp = 0.5 * (pos + nextPos);
    float ds = length(nextPos - pos);
    float mr = length(mp);

    // ---- accretion disk (volumetric, multi-crossing)
    float mrc = length(mp.xz);
    if (mrc > 2.22 && mrc < 14.0) {
      float hDisk = 0.052 + 0.024 * (mrc - 2.22);
      float yn = mp.y / hDisk;
      float vert = exp(-yn * yn * 3.0);
      if (vert > 0.003) {
        float phi = atan(mp.z, mp.x);
        float omega = 1.55 * sqrt(uSpin) / pow(max(mrc, 2.0), 1.5);
        float a = phi - uTime * omega * 2.1 + 2.45 * log(mrc);
        vec3 q = vec3(cos(a) * mrc * 0.62, sin(a) * mrc * 0.62, mp.y * 2.4 + uTime * 0.05);
        float turb = fbm3(q * 1.6);
        float fine = fbm3(q * 4.8 + vec3(3.1, 1.7, 0.0));
        float arms = 0.5 + 0.5 * sin(a * 3.0 + turb * 5.0 - mrc * 1.1);
        float shear = pow(0.5 + 0.5 * sin(a * 7.0 + fine * 7.0 - mrc * 2.2), 3.0);
        float fil = pow(smoothstep(0.24, 0.80, turb * 0.55 + fine * 0.55), 1.5)
                  * (0.42 + 0.58 * arms) + shear * 0.35;
        float radial = smoothstep(2.22, 3.10, mrc) * (1.0 - smoothstep(7.6, 13.4, mrc));
        float innerHot = exp(-(mrc - 2.9) * 0.42);
        float dens = vert * radial * (0.08 + 1.35 * fil) * (0.35 + 1.50 * innerHot);
        dens *= (1.0 + 0.75 * uFlare);

        float temp = pow(clamp((mrc - 2.0) / 11.0, 0.0, 1.0), 0.72) * 0.84
                   + (1.0 - fine) * 0.10 - uFlare * 0.09;

        vec3 vDir = normalize(vec3(mp.z, 0.0, -mp.x));
        float beta = clamp(sqrt(0.5 / max(mrc - 0.55, 0.9)) * 0.95, 0.0, 0.72);
        float gamma = inversesqrt(max(1.0 - beta * beta, 0.05));
        vec3 nObs = -normalize(vel);
        float dopp = 1.0 / (gamma * max(1.0 - dot(vDir * beta, nObs), 0.18));
        dopp = mix(1.0, dopp, uDoppler);
        float beam = pow(clamp(dopp, 0.22, 2.40), 3.2);
        float gravRed = sqrt(max(1.0 - 1.0 / max(mrc, 1.05), 0.05));

        float shift = dopp - 1.0;
        float tCol = clamp(temp - shift * 0.34, 0.0, 1.0);
        vec3 col = diskPalette(tCol);
        col *= mix(vec3(1.0), vec3(0.58, 0.82, 1.65), clamp(shift * 1.05, 0.0, 0.95) * uDoppler);
        col *= mix(vec3(1.0), vec3(1.45, 0.50, 0.26), clamp(-shift * 1.05, 0.0, 0.95) * uDoppler);

        float emit = dens * beam * gravRed * uTemp * (0.85 + 1.55 * innerHot);
        accum += trans * col * emit * ds;
        float absorb = dens * 0.65 * ds;
        float nextTrans = trans * exp(-absorb);
        if (!depthSet && nextTrans < 0.16) {
          hitDist = path + ds * 0.5;
          depthSet = true;
        }
        trans = nextTrans;
      }
    }

    // ---- photon ring / secondary light echo
    float pr = exp(-pow((mr - 1.50) / 0.036, 2.0));
    float echo = exp(-pow((mr - 2.08) / 0.10, 2.0));
    if (pr + echo > 0.004) {
      ringAccum += trans * rcol * (pr * 0.75 + echo * 0.045)
                 * ds * (0.55 + 0.45 * uTemp) * (0.70 + 0.45 * uSpin);
    }

    // ---- relativistic polar jets
    if (uJets > 0.001) {
      float ay = abs(mp.y);
      float jr = length(mp.xz);
      float jRad = 0.11 + 0.032 * ay;
      if (ay > 1.10 && ay < 22.0 && jr < jRad * 2.3) {
        float jPhi = atan(mp.z, mp.x);
        float helix = 0.5 + 0.5 * sin(3.0 * jPhi - ay * 1.75 + uTime * 3.6);
        float jn = fbm3(vec3(mp.xz * 1.55, ay * 0.42 - uTime * 2.1));
        float core = exp(-pow(jr / jRad, 2.0) * 2.1);
        float jd = core * (0.32 + 1.0 * helix) * (0.45 + 0.9 * jn)
                 * smoothstep(1.10, 2.65, ay) * (1.0 - smoothstep(12.5, 22.0, ay));
        float surge = uJets * (0.22 + 2.8 * uJetSurge);
        vec3 jCol = mix(vec3(0.24, 0.58, 1.0), vec3(0.88, 0.95, 1.0), core * 0.7 + uJetSurge * 0.3);
        jCol = mix(jCol, vec3(0.70, 0.40, 1.0), (1.0 - core) * 0.38);
        accum += trans * jCol * jd * surge * ds * 0.42;
      }
    }

    pos = nextPos;
    vel = nextVel;
    path += ds;

    if (trans < 0.008) {
      if (!depthSet) hitDist = path;
      break;
    }
  }

  vec3 col = accum + ringAccum * (captured ? 0.06 : 1.0);
  if (!captured) {
    col += background(normalize(vel)) * trans;
  }

  // Depth for exact perspective-matched 3D overlay occlusion
  float sProj = hitDist * max(dot(rayDir, uCamFwd), 0.05);
  sProj = clamp(sProj, uNear + 0.01, uFar);
  float zNdc = (uFar + uNear) / (uFar - uNear)
             - (2.0 * uFar * uNear / (uFar - uNear)) / sProj;
  gl_FragDepth = clamp(zNdc * 0.5 + 0.5, 0.0, 1.0);

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------- 3D overlay: points
export const POINT_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec2 aMeta; // x: world size, y: kind
uniform mat4 uViewProj;
uniform float uViewportH;
uniform float uTanHalfFov;
out vec4 vColor;
out float vKind;
void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  float w = max(clip.w, 0.05);
  gl_PointSize = clamp(aMeta.x * uViewportH / (2.0 * uTanHalfFov * w), 1.2, 120.0);
  vColor = aColor;
  vKind = aMeta.y;
}
`;

export const POINT_FS = `#version 300 es
precision highp float;
precision highp int;
in vec4 vColor;
in float vKind;
out vec4 fragColor;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 10.0);
  float halo = exp(-r2 * 2.5) * 0.36;
  float g = core + halo;
  if (vKind > 0.5) {
    float spike = exp(-abs(q.x) * 30.0) * exp(-abs(q.y) * 2.0)
                + exp(-abs(q.y) * 30.0) * exp(-abs(q.x) * 2.0);
    g += core * 1.15 + spike * 0.40;
  }
  vec3 c = mix(vColor.rgb, vec3(1.0, 0.98, 0.94), clamp(core * 0.75, 0.0, 0.82));
  fragColor = vec4(c * g * vColor.a, 1.0);
}
`;

// ---------------------------------------------------------------- 3D overlay: lines / grid
export const LINE_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
uniform mat4 uViewProj;
uniform float uTime;
uniform int uGridMode;
uniform vec4 uWaves[8]; // x: age, y: amplitude, z: expansion speed, w: unused
out vec4 vColor;
void main() {
  vec3 p = aPos;
  float bright = 1.0;
  if (uGridMode == 1) {
    float r = length(p.xz);
    float funnel = max(-3.6 / pow(r * r + 1.35, 0.52), -4.4);
    float wave = 0.0;
    for (int i = 0; i < 8; i++) {
      float age = uWaves[i].x;
      if (age <= 0.0 || age > 60.0) continue;
      float front = age * uWaves[i].z;
      float d = r - front;
      float env = exp(-d * d * 0.18) * exp(-age * 0.055) * uWaves[i].y;
      wave += sin(d * 2.4) * env;
    }
    p.y = -0.65 + funnel + wave;
    bright = 0.55 + 0.80 * exp(-r * 0.05);
    bright += clamp(abs(wave) * 1.8, 0.0, 1.4);
  }
  vColor = vec4(aColor.rgb * bright, aColor.a);
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

export const LINE_FS = `#version 300 es
precision highp float;
precision highp int;
in vec4 vColor;
out vec4 fragColor;
void main() {
  fragColor = vec4(vColor.rgb * vColor.a, 1.0);
}
`;

// ---------------------------------------------------------------- post processing
export const BRIGHT_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold;
vec3 sampleBright(vec2 uv) {
  vec3 c = texture(uTex, uv).rgb;
  float l = max(max(c.r, c.g), c.b);
  return c * smoothstep(uThreshold, uThreshold + 0.9, l);
}
void main() {
  vec3 c = sampleBright(vUv + uTexel * vec2(-0.5, -0.5));
  c += sampleBright(vUv + uTexel * vec2( 0.5, -0.5));
  c += sampleBright(vUv + uTexel * vec2(-0.5,  0.5));
  c += sampleBright(vUv + uTexel * vec2( 0.5,  0.5));
  fragColor = vec4(c * 0.25, 1.0);
}
`;

export const BLUR_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  c += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  c += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  c += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(c, 1.0);
}
`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uScene;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform float uExposure;

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 centered = vUv * 2.0 - 1.0;
  vec2 ca = centered * dot(centered, centered) * 0.0016;
  vec3 scene;
  scene.r = texture(uScene, vUv + ca).r;
  scene.g = texture(uScene, vUv).g;
  scene.b = texture(uScene, vUv - ca).b;

  vec3 bloom = texture(uBloom1, vUv).rgb * 0.42 + texture(uBloom2, vUv).rgb * 0.34;
  vec3 hdr = (scene + bloom) * uExposure;
  vec3 col = aces(hdr);
  col = pow(col, vec3(1.0 / 2.2));

  float vig = 1.0 - 0.30 * dot(centered * vec2(0.82, 0.92), centered * vec2(0.82, 0.92));
  col *= clamp(vig, 0.55, 1.0);
  fragColor = vec4(col, 1.0);
}
`;
