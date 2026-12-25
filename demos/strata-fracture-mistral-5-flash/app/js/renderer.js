/* STRATA FRACTURE — WebGL2 renderer, math, camera and GPU batches. */

export const V3 = {
  add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
  sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
  scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
  dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
  cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  },
  length(a) { return Math.hypot(a[0], a[1], a[2]); },
  normalize(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  },
  distance(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); },
};

export const M4 = {
  identity(out = new Float32Array(16)) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1;
    return out;
  },

  multiply(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    for (let i = 0; i < 4; i++) {
      const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
      out[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
    return out;
  },

  perspective(out, fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  },

  ortho(out, left, right, bottom, top, near, far) {
    out.fill(0);
    out[0] = 2 / (right - left);
    out[5] = 2 / (top - bottom);
    out[10] = -2 / (far - near);
    out[12] = -(right + left) / (right - left);
    out[13] = -(top + bottom) / (top - bottom);
    out[14] = -(far + near) / (far - near);
    out[15] = 1;
    return out;
  },

  lookAt(out, eye, center, up) {
    let z0 = eye[0] - center[0];
    let z1 = eye[1] - center[1];
    let z2 = eye[2] - center[2];
    let len = Math.hypot(z0, z1, z2) || 1;
    z0 /= len; z1 /= len; z2 /= len;

    let x0 = up[1] * z2 - up[2] * z1;
    let x1 = up[2] * z0 - up[0] * z2;
    let x2 = up[0] * z1 - up[1] * z0;
    len = Math.hypot(x0, x1, x2);
    if (len < 1e-6) {
      x0 = 1; x1 = 0; x2 = 0;
    } else {
      x0 /= len; x1 /= len; x2 /= len;
    }

    const y0 = z1 * x2 - z2 * x1;
    const y1 = z2 * x0 - z0 * x2;
    const y2 = z0 * x1 - z1 * x0;

    out[0] = x0; out[1] = y0; out[2] = z0; out[3] = 0;
    out[4] = x1; out[5] = y1; out[6] = z1; out[7] = 0;
    out[8] = x2; out[9] = y2; out[10] = z2; out[11] = 0;
    out[12] = -(x0 * eye[0] + x1 * eye[1] + x2 * eye[2]);
    out[13] = -(y0 * eye[0] + y1 * eye[1] + y2 * eye[2]);
    out[14] = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2]);
    out[15] = 1;
    return out;
  },

  invert(out, a) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return null;
    det = 1 / det;

    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  },

  transformPoint(out, m, v) {
    const x = v[0], y = v[1], z = v[2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
    out[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
    out[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    out[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
    return out;
  },

  transformDir(out, m, v) {
    const x = v[0], y = v[1], z = v[2];
    out[0] = m[0] * x + m[4] * y + m[8] * z;
    out[1] = m[1] * x + m[5] * y + m[9] * z;
    out[2] = m[2] * x + m[6] * y + m[10] * z;
    return out;
  },
};

export function quatFromAxisAngle(axis, angle) {
  const a = V3.normalize(axis);
  const s = Math.sin(angle * 0.5);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(angle * 0.5)];
}

export function quatMultiply(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

export function quatNormalize(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

export function quatFromEuler(pitch, yaw, roll) {
  const qx = quatFromAxisAngle([1, 0, 0], pitch);
  const qy = quatFromAxisAngle([0, 1, 0], yaw);
  const qz = quatFromAxisAngle([0, 0, 1], roll);
  return quatNormalize(quatMultiply(qy, quatMultiply(qz, qx)));
}

export function quatIntegrate(q, wx, wy, wz, dt) {
  const half = 0.5 * dt;
  const dq = [wx * half, wy * half, wz * half, 0];
  return quatNormalize([
    q[0] + dq[3] * q[0] + dq[0] * q[3] + dq[1] * q[2] - dq[2] * q[1],
    q[1] + dq[3] * q[1] - dq[0] * q[2] + dq[1] * q[3] + dq[2] * q[0],
    q[2] + dq[3] * q[2] + dq[0] * q[1] - dq[1] * q[0] + dq[2] * q[3],
    q[3] + dq[3] * q[3] - dq[0] * q[0] - dq[1] * q[1] - dq[2] * q[2],
  ]);
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class OrbitCamera {
  constructor() {
    this.target = [0, 14, 0];
    this.desiredTarget = [0, 14, 0];
    this.yaw = 0.68;
    this.pitch = 0.23;
    this.distance = 72;
    this.desiredYaw = this.yaw;
    this.desiredPitch = this.pitch;
    this.desiredDistance = this.distance;
    this.position = [0, 0, 0];
    this.view = M4.identity();
    this.proj = M4.identity();
    this.viewProj = M4.identity();
    this.invViewProj = M4.identity();
    this.shake = 0;
    this.fov = 50 * Math.PI / 180;
    this.near = 0.5;
    this.far = 420;
  }

  setView(target, distance, yaw, pitch, immediate = false) {
    this.desiredTarget = [...target];
    this.desiredDistance = distance;
    this.desiredYaw = yaw;
    this.desiredPitch = pitch;
    if (immediate) {
      this.target = [...target];
      this.distance = distance;
      this.yaw = yaw;
      this.pitch = pitch;
    }
  }

  orbit(dx, dy) {
    this.desiredYaw -= dx * 0.0052;
    this.desiredPitch = clamp(this.desiredPitch + dy * 0.0042, -0.06, 1.28);
  }

  zoom(delta) {
    this.desiredDistance = clamp(this.desiredDistance * Math.exp(delta * 0.0011), 16, 165);
  }

  addShake(amount) {
    this.shake = Math.min(1.8, this.shake + amount);
  }

  update(dt, realTime, aspect) {
    const k = 1 - Math.exp(-Math.max(0.0001, dt) * 7.2);
    this.yaw += (this.desiredYaw - this.yaw) * k;
    this.pitch += (this.desiredPitch - this.pitch) * k;
    this.distance += (this.desiredDistance - this.distance) * k;
    for (let i = 0; i < 3; i++) {
      this.target[i] += (this.desiredTarget[i] - this.target[i]) * k;
    }

    this.shake *= Math.exp(-Math.max(0.0001, dt) * 3.1);
    const shake = this.shake;
    const sx = (Math.sin(realTime * 83.1) + Math.sin(realTime * 41.7) * 0.6) * shake * 0.34;
    const sy = (Math.sin(realTime * 71.3 + 1.7) + Math.sin(realTime * 37.1) * 0.5) * shake * 0.28;
    const sz = (Math.sin(realTime * 59.9 + 3.1) + Math.sin(realTime * 29.3) * 0.4) * shake * 0.22;

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    this.position[0] = this.target[0] + this.distance * cp * Math.sin(this.yaw) + sx;
    this.position[1] = this.target[1] + this.distance * sp + sy;
    this.position[2] = this.target[2] + this.distance * cp * Math.cos(this.yaw) + sz;

    const look = [this.target[0] + sx * 0.35, this.target[1] + sy * 0.35, this.target[2] + sz * 0.35];
    M4.lookAt(this.view, this.position, look, [0, 1, 0]);
    M4.perspective(this.proj, this.fov, aspect, this.near, this.far);
    M4.multiply(this.viewProj, this.proj, this.view);
    M4.invert(this.invViewProj, this.viewProj);
  }
}

/* ------------------------------------------------------------------ */
/* GLSL                                                               */
/* ------------------------------------------------------------------ */

const NOISE_GLSL = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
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
  for (int i = 0; i < 5; i++) {
    v += a * noise2(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

const SHADOW_GLSL = `
uniform highp sampler2DShadow uShadowMap;
uniform vec2 uShadowTexel;
float sampleShadow(vec4 sc, vec3 N, vec3 L) {
  vec3 proj = sc.xyz / sc.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float bias = max(0.0018 * (1.0 - max(dot(N, L), 0.0)), 0.0007);
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(proj.xy + vec2(float(x), float(y)) * uShadowTexel, proj.z - bias));
    }
  }
  return sum / 9.0;
}
`;

const SKY_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUV;
void main() {
  vUV = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}
`;

const SKY_FS = `#version 300 es
precision highp float;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
in vec2 vUV;
out vec4 outColor;
${NOISE_GLSL}
void main() {
  vec2 ndc = vUV * 2.0 - 1.0;
  vec4 nearP = uInvViewProj * vec4(ndc, -1.0, 1.0);
  vec4 farP = uInvViewProj * vec4(ndc, 1.0, 1.0);
  vec3 dir = normalize(farP.xyz / farP.w - nearP.xyz / nearP.w);

  float up = clamp(dir.y, -1.0, 1.0);
  vec3 zenith = vec3(0.035, 0.11, 0.27);
  vec3 mid = vec3(0.20, 0.37, 0.60);
  vec3 horizon = vec3(0.94, 0.58, 0.34);
  vec3 col = mix(horizon, mid, smoothstep(-0.03, 0.12, up));
  col = mix(col, zenith, smoothstep(0.08, 0.55, up));
  col = mix(vec3(0.36, 0.30, 0.27), col, smoothstep(-0.24, 0.0, up));

  vec3 sun = normalize(uSunDir);
  float sd = max(dot(dir, sun), 0.0);
  col += vec3(1.0, 0.42, 0.12) * pow(sd, 5.0) * 0.18;
  col += vec3(1.0, 0.66, 0.30) * pow(sd, 28.0) * 0.35;
  col += vec3(1.0, 0.90, 0.68) * pow(sd, 220.0) * 1.2;
  col += vec3(1.0, 0.98, 0.90) * smoothstep(0.99945, 0.99988, sd) * 1.5;

  vec2 cuv = dir.xz / max(0.18, dir.y + 0.26);
  cuv = cuv * 0.62 + vec2(uTime * 0.004, uTime * 0.0015);
  float cloudNoise = fbm(cuv * 1.55 + vec2(3.1, 8.7));
  float cloud = smoothstep(0.48, 0.74, cloudNoise);
  cloud *= smoothstep(0.01, 0.16, up) * (1.0 - smoothstep(0.62, 0.98, up));
  vec3 cloudCol = mix(vec3(0.52, 0.40, 0.38), vec3(1.0, 0.78, 0.58), pow(sd, 1.6));
  col = mix(col, cloudCol, cloud * 0.55);

  float haze = exp(-abs(up) * 7.0);
  col = mix(col, vec3(0.86, 0.66, 0.50), haze * 0.26);

  float vignette = smoothstep(1.35, 0.25, length(vUV - 0.5));
  col *= 0.86 + 0.14 * vignette;
  outColor = vec4(col, 1.0);
}
`;

const TERRAIN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aTint;
uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform float uFaultShift;
uniform float uQuakeAmp;
uniform float uQuakePhase;
out vec3 vWorld;
out vec3 vNormal;
out float vTint;
out vec4 vShadowCoord;
void main() {
  vec3 p = aPos;
  float side = sign(p.x);
  float mask = smoothstep(2.0, 18.0, abs(p.x));
  p.x += side * uFaultShift * mask;
  p.y += sin(uQuakePhase * 13.0 + p.z * 0.35 + side * 2.0) * uQuakeAmp * mask;
  p.z += cos(uQuakePhase * 9.0 + p.x * 0.2) * uQuakeAmp * 0.45 * mask;
  vec3 n = normalize(aNormal + vec3(side * uFaultShift * 0.018, 0.0, 0.0));
  vWorld = p;
  vNormal = n;
  vTint = aTint;
  vShadowCoord = uLightViewProj * vec4(p + n * 0.09, 1.0);
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

const TERRAIN_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uFogColor;
uniform float uTime;
in vec3 vWorld;
in vec3 vNormal;
in float vTint;
in vec4 vShadowCoord;
out vec4 outColor;
${NOISE_GLSL}
${SHADOW_GLSL}
void main() {
  vec3 N = normalize(vNormal);
  float roughA = noise2(vec2(vWorld.x * 3.1 + vWorld.z * 2.3, vWorld.y * 1.7));
  float roughB = noise2(vec2(vWorld.x * 5.7 - vWorld.z * 1.9, vWorld.y * 2.9));
  N = normalize(N + vec3((roughA - 0.5) * 0.42, (roughB - 0.5) * 0.16, (roughB - 0.5) * 0.42));
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float shadow = sampleShadow(vShadowCoord, N, L);

  float n1 = fbm(vec2(vWorld.x * 0.12 + vWorld.z * 0.05, vWorld.y * 0.75));
  float n2 = noise2(vec2(vWorld.x * 0.82 + vWorld.z * 0.31, vWorld.y * 1.8));
  float band = sin(vWorld.y * 3.4 + n1 * 4.5 + vTint * 2.5);
  float band2 = sin(vWorld.y * 11.0 + n2 * 3.0 + vWorld.x * 0.15);

  vec3 rockA = vec3(0.50, 0.36, 0.25);
  vec3 rockB = vec3(0.86, 0.72, 0.54);
  vec3 rockC = vec3(0.34, 0.25, 0.20);
  vec3 rockD = vec3(0.62, 0.58, 0.50);
  vec3 base = mix(rockA, rockB, smoothstep(-0.7, 0.8, band));
  base = mix(base, rockC, smoothstep(0.1, 0.9, band2) * 0.45);
  base = mix(base, rockD, smoothstep(0.4, 0.9, n1) * 0.35);

  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  base *= mix(1.0, 0.55, slope * 0.9);
  base *= 0.85 + 0.3 * vTint;

  float striation = noise2(vec2(vWorld.x * 2.5 + vWorld.z * 1.7, vWorld.y * 0.25));
  base *= 0.85 + 0.3 * striation;
  float crevice = smoothstep(0.2, 0.8, n1) * smoothstep(0.1, 0.7, slope);
  base *= 0.75 + 0.25 * crevice;

  float low = 1.0 - smoothstep(-10.0, -3.5, vWorld.y);
  base = mix(base, vec3(0.11, 0.25, 0.24), low * 0.72);

  vec3 ambient = uSkyColor * (0.45 + 0.35 * max(N.y, 0.0));
  ambient += vec3(0.12, 0.08, 0.05) * max(-N.y, 0.0);
  ambient += vec3(0.085, 0.055, 0.035);
  vec3 col = base * (ambient + uSunColor * ndl * shadow * 1.22);
  vec3 H = normalize(L + V);
  col += uSunColor * pow(max(dot(N, H), 0.0), 24.0) * 0.08 * shadow;

  vec3 fillDir = normalize(uCamPos - vWorld);
  col += base * uSunColor * max(dot(N, fillDir), 0.0) * 0.18;

  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += vec3(1.0, 0.62, 0.32) * rim * 0.18;

  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * 0.0072);
  fog *= 0.34 + 0.66 * smoothstep(-3.0, 14.0, vWorld.y);
  col = mix(col, uFogColor, clamp(fog, 0.0, 0.86));
  outColor = vec4(col, 1.0);
}
`;

const STRUCTURE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aStart;
layout(location = 3) in vec3 aEnd;
layout(location = 4) in vec2 aSize;
layout(location = 5) in vec3 aColor;
layout(location = 6) in float aStress;
layout(location = 7) in float aMaterial;
layout(location = 8) in float aEmissive;
layout(location = 9) in float aOrder;
uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform float uBuild;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out float vStress;
out float vMaterial;
out float vEmissive;
out vec4 vShadowCoord;
void main() {
  vec3 delta = aEnd - aStart;
  float len = length(delta);
  vec3 dir = len > 0.0001 ? delta / len : vec3(0.0, 1.0, 0.0);
  vec3 up = abs(dir.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 right = normalize(cross(up, dir));
  vec3 up2 = normalize(cross(dir, right));

  vec3 world = aStart + dir * (aPos.z + 0.5) * len
             + right * aPos.x * aSize.x
             + up2 * aPos.y * aSize.y;

  float appear = smoothstep(aOrder, aOrder + 0.22, uBuild);
  world.y -= (1.0 - appear) * 18.0;

  vec3 n = normalize(right * aNormal.x + up2 * aNormal.y + dir * aNormal.z);
  vWorld = world;
  vNormal = n;
  vColor = aColor;
  vStress = aStress;
  vMaterial = aMaterial;
  vEmissive = aEmissive;
  vShadowCoord = uLightViewProj * vec4(world + n * 0.07, 1.0);
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

const STRUCTURE_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uFogColor;
uniform float uTime;
uniform float uXray;
uniform float uStressMix;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in float vStress;
in float vMaterial;
in float vEmissive;
in vec4 vShadowCoord;
out vec4 outColor;
${SHADOW_GLSL}
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float shadow = sampleShadow(vShadowCoord, N, L);

  vec3 base = vColor;
  float mat = vMaterial;
  float rough = 0.55;
  float metal = 0.05;

  if (mat > 0.5 && mat < 1.5) {
    rough = 0.88;
    float band = sin(vWorld.y * 5.5 + vWorld.x * 0.35 + vWorld.z * 0.22) * 0.5 + 0.5;
    base *= 0.92 + 0.14 * band;
  } else if (mat > 1.5 && mat < 2.5) {
    rough = 0.96;
    base *= 0.82;
  } else if (mat > 2.5 && mat < 3.5) {
    rough = 0.12;
    metal = 0.42;
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    base = mix(base, uSkyColor * 1.5, fres * 0.72);
  } else if (mat > 3.5 && mat < 4.5) {
    rough = 0.38;
    metal = 0.72;
  } else if (mat > 4.5 && mat < 5.5) {
    rough = 0.82;
  } else if (mat > 5.5 && mat < 6.5) {
    rough = 0.28;
    metal = 0.92;
  } else if (mat > 7.5) {
    rough = 0.78;
    float band = sin(vWorld.y * 6.0 + vWorld.x * 0.4) * 0.5 + 0.5;
    base *= 0.86 + 0.22 * band;
  } else {
    rough = 0.42;
    metal = 0.82;
  }

  float s = abs(vStress);
  vec3 amber = vec3(1.0, 0.52, 0.07);
  vec3 crimson = vec3(1.0, 0.10, 0.035);
  vec3 whiteHot = vec3(1.0, 0.95, 0.84);
  vec3 stressCol = mix(amber, crimson, smoothstep(0.32, 0.78, s));
  stressCol = mix(stressCol, whiteHot, smoothstep(0.82, 1.0, s));
  float stressMix = smoothstep(0.16, 0.88, s) * uStressMix;
  vec3 col = mix(base, stressCol, stressMix);

  if (uXray > 0.5) {
    vec3 tension = mix(vec3(0.12, 0.86, 1.0), vec3(0.08, 0.22, 1.0), smoothstep(0.18, 1.0, s));
    vec3 compression = mix(vec3(1.0, 0.76, 0.10), vec3(1.0, 0.10, 0.62), smoothstep(0.18, 0.78, s));
    compression = mix(compression, vec3(1.0, 0.04, 0.03), smoothstep(0.8, 1.0, s));
    col = vStress >= 0.0 ? tension : compression;
    col *= 0.68 + 0.62 * s;
  }

  vec3 ambient = uSkyColor * (0.50 + 0.34 * max(N.y, 0.0));
  ambient += vec3(0.10, 0.07, 0.045) * max(-N.y, 0.0);
  ambient += vec3(0.075, 0.05, 0.032);
  vec3 H = normalize(L + V);
  float specPower = mix(10.0, 110.0, 1.0 - rough);
  float spec = pow(max(dot(N, H), 0.0), specPower) * (0.12 + metal * 0.9);
  vec3 lit = col * (ambient + uSunColor * ndl * shadow * 1.18);
  lit += uSunColor * spec * shadow;
  vec3 fillDir = normalize(uCamPos - vWorld);
  lit += col * uSunColor * max(dot(N, fillDir), 0.0) * 0.34;
  lit += base * vEmissive * (0.78 + 0.22 * sin(uTime * 3.1 + vWorld.x * 0.7 + vWorld.y));
  if (uXray > 0.5) lit += col * 0.42;

  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * 0.0062);
  lit = mix(lit, uFogColor, clamp(fog, 0.0, 0.82));

  float alpha = 1.0;
  if (mat > 2.5 && mat < 3.5) alpha = 0.62;
  outColor = vec4(lit, alpha);
}
`;

const BOX_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aCenter;
layout(location = 3) in vec3 aSize;
layout(location = 4) in vec4 aQuat;
layout(location = 5) in vec3 aColor;
layout(location = 6) in float aEmissive;
layout(location = 7) in float aMaterial;
uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out float vEmissive;
out float vMaterial;
out vec4 vShadowCoord;
vec3 qrot(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
void main() {
  vec3 world = aCenter + qrot(aQuat, aPos * aSize);
  vec3 n = normalize(qrot(aQuat, aNormal));
  vWorld = world;
  vNormal = n;
  vColor = aColor;
  vEmissive = aEmissive;
  vMaterial = aMaterial;
  vShadowCoord = uLightViewProj * vec4(world + n * 0.06, 1.0);
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

const BOX_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uFogColor;
uniform float uTime;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in float vEmissive;
in float vMaterial;
in vec4 vShadowCoord;
out vec4 outColor;
${SHADOW_GLSL}
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float shadow = sampleShadow(vShadowCoord, N, L);
  vec3 base = vColor;
  float rough = vMaterial > 0.5 && vMaterial < 1.5 ? 0.9 : 0.48;
  float metal = vMaterial > 5.5 && vMaterial < 6.5 ? 0.9 : 0.25;
  vec3 ambient = uSkyColor * (0.44 + 0.34 * max(N.y, 0.0));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), mix(12.0, 90.0, 1.0 - rough)) * (0.12 + metal);
  vec3 col = base * (ambient + uSunColor * ndl * shadow * 1.16);
  col += uSunColor * spec * shadow;
  vec3 fillDir = normalize(uCamPos - vWorld);
  col += base * uSunColor * max(dot(N, fillDir), 0.0) * 0.14;
  col += base * vEmissive * (0.85 + 0.15 * sin(uTime * 4.0 + vWorld.x));
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * 0.0062);
  col = mix(col, uFogColor, clamp(fog, 0.0, 0.82));
  outColor = vec4(col, 1.0);
}
`;

const SPHERE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aCenter;
layout(location = 3) in float aRadius;
layout(location = 4) in vec3 aColor;
layout(location = 5) in float aEmissive;
layout(location = 6) in float aMaterial;
uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out float vEmissive;
out float vMaterial;
out vec4 vShadowCoord;
void main() {
  vec3 world = aCenter + aPos * aRadius;
  vec3 n = normalize(aNormal);
  vWorld = world;
  vNormal = n;
  vColor = aColor;
  vEmissive = aEmissive;
  vMaterial = aMaterial;
  vShadowCoord = uLightViewProj * vec4(world + n * 0.05, 1.0);
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

const SPHERE_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uFogColor;
uniform float uTime;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in float vEmissive;
in float vMaterial;
in vec4 vShadowCoord;
out vec4 outColor;
${SHADOW_GLSL}
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float shadow = sampleShadow(vShadowCoord, N, L);
  vec3 base = vColor;
  float metal = vMaterial > 5.5 && vMaterial < 6.5 ? 0.95 : 0.2;
  vec3 ambient = uSkyColor * (0.44 + 0.34 * max(N.y, 0.0));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 70.0) * (0.2 + metal);
  vec3 col = base * (ambient + uSunColor * ndl * shadow * 1.18);
  col += uSunColor * spec * shadow;
  vec3 fillDir = normalize(uCamPos - vWorld);
  col += base * uSunColor * max(dot(N, fillDir), 0.0) * 0.14;
  col += base * vEmissive * (0.9 + 0.1 * sin(uTime * 5.0 + vWorld.y * 2.0));
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * 0.0062);
  col = mix(col, uFogColor, clamp(fog, 0.0, 0.82));
  outColor = vec4(col, 1.0);
}
`;

const WATER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
uniform float uTime;
out vec3 vWorld;
void main() {
  vec3 p = aPos;
  p.y += sin(p.x * 1.7 + uTime * 1.8) * 0.055
       + sin(p.z * 0.9 - uTime * 2.3) * 0.045
       + sin((p.x + p.z) * 2.3 + uTime * 3.1) * 0.022;
  vWorld = p;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

const WATER_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uFogColor;
uniform float uTime;
uniform vec4 uSplashes[12];
uniform int uSplashCount;
uniform mat4 uLightViewProj;
in vec3 vWorld;
out vec4 outColor;
${NOISE_GLSL}
${SHADOW_GLSL}
void main() {
  vec3 V = normalize(uCamPos - vWorld);
  vec2 p = vWorld.xz;
  float t = uTime;

  float cx = 1.8 * sin(vWorld.z * 0.045) + 0.7 * sin(vWorld.z * 0.11 + 1.3);
  float edge = abs(vWorld.x - cx);

  float n1 = sin(p.x * 2.1 + p.y * 1.3 + t * 2.2) * 0.5
           + sin(p.x * 4.7 - p.y * 2.1 - t * 3.1) * 0.25;
  float n2 = sin(p.x * 1.3 - p.y * 3.7 + t * 1.7) * 0.5
           + sin(p.x * 6.1 + p.y * 1.9 + t * 2.7) * 0.2;
  vec3 N = normalize(vec3(n1 * 0.13, 1.0, n2 * 0.13));
  vec3 L = normalize(uSunDir);

  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 deep = vec3(0.03, 0.26, 0.30);
  vec3 shallow = vec3(0.08, 0.60, 0.60);
  vec3 skyRef = vec3(0.58, 0.78, 0.92);
  vec3 col = mix(deep, shallow, smoothstep(0.0, 8.0, edge) * 0.66 + 0.20);
  col = mix(col, skyRef, fres * 0.74);

  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 170.0);
  col += uSunColor * spec * 2.6;

  float flow = sin(p.y * 0.7 - t * 3.0 + sin(p.x * 0.8) * 2.0);
  col += vec3(0.10, 0.30, 0.30) * smoothstep(0.64, 1.0, flow) * 0.20;

  float bank = smoothstep(6.1, 8.1, edge);
  float foamNoise = fbm(vec2(p.x * 1.5, p.y * 0.8 - t * 1.5));
  col = mix(col, vec3(0.86, 0.97, 0.97), bank * smoothstep(0.38, 0.78, foamNoise) * 0.82);

  for (int i = 0; i < 12; i++) {
    if (i >= uSplashCount) continue;
    vec4 s = uSplashes[i];
    float age = t - s.z;
    if (age > 0.0 && age < 4.0) {
      float d = length(vWorld.xz - s.xy);
      float r = age * 3.2;
      float ring = exp(-pow((d - r) / 0.34, 2.0));
      float ring2 = exp(-pow((d - r * 0.64) / 0.24, 2.0)) * 0.5;
      float fade = (1.0 - age / 4.0) * s.w;
      col += vec3(0.72, 0.94, 1.0) * (ring + ring2) * fade * 0.85;
    }
  }

  vec4 sc = uLightViewProj * vec4(vWorld + vec3(0.0, 0.06, 0.0), 1.0);
  float sh = sampleShadow(sc, N, L);
  col *= mix(0.74, 1.0, sh);

  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-dist * 0.007);
  col = mix(col, uFogColor, clamp(fog, 0.0, 0.82));
  outColor = vec4(col, 0.96);
}
`;

const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aSize;
layout(location = 3) in float aAlpha;
uniform mat4 uViewProj;
uniform float uPixelRatio;
out vec3 vColor;
out float vAlpha;
void main() {
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * uPixelRatio * (300.0 / max(1.0, clip.w)), 1.0, 72.0);
  vColor = aColor;
  vAlpha = aAlpha;
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;
uniform float uGlow;
in vec3 vColor;
in float vAlpha;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float a = uGlow > 0.5 ? pow(1.0 - d, 2.2) : smoothstep(1.0, 0.0, d);
  outColor = vec4(vColor, a * vAlpha);
}
`;

const RING_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec3 aCenter;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in float aRadius;
layout(location = 4) in vec3 aColor;
layout(location = 5) in float aAlpha;
uniform mat4 uViewProj;
out vec2 vLocal;
out vec3 vColor;
out float vAlpha;
void main() {
  vec3 n = normalize(aNormal);
  vec3 helper = abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 t = normalize(cross(n, helper));
  vec3 b = cross(n, t);
  vec3 world = aCenter + (t * aPos.x + b * aPos.y) * aRadius;
  vLocal = aPos;
  vColor = aColor;
  vAlpha = aAlpha;
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

const RING_FS = `#version 300 es
precision highp float;
in vec2 vLocal;
in vec3 vColor;
in float vAlpha;
out vec4 outColor;
void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;
  float ring = exp(-pow((r - 0.82) / 0.09, 2.0));
  float inner = exp(-pow((r - 0.54) / 0.055, 2.0)) * 0.32;
  float a = (ring + inner) * vAlpha;
  outColor = vec4(vColor, a);
}
`;

const SHADOW_TERRAIN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightViewProj;
uniform float uFaultShift;
uniform float uQuakeAmp;
uniform float uQuakePhase;
void main() {
  vec3 p = aPos;
  float side = sign(p.x);
  float mask = smoothstep(2.0, 18.0, abs(p.x));
  p.x += side * uFaultShift * mask;
  p.y += sin(uQuakePhase * 13.0 + p.z * 0.35 + side * 2.0) * uQuakeAmp * mask;
  p.z += cos(uQuakePhase * 9.0 + p.x * 0.2) * uQuakeAmp * 0.45 * mask;
  gl_Position = uLightViewProj * vec4(p, 1.0);
}
`;

const SHADOW_BEAM_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec3 aStart;
layout(location = 3) in vec3 aEnd;
layout(location = 4) in vec2 aSize;
layout(location = 9) in float aOrder;
uniform mat4 uLightViewProj;
uniform float uBuild;
void main() {
  vec3 delta = aEnd - aStart;
  float len = length(delta);
  vec3 dir = len > 0.0001 ? delta / len : vec3(0.0, 1.0, 0.0);
  vec3 up = abs(dir.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 right = normalize(cross(up, dir));
  vec3 up2 = normalize(cross(dir, right));
  vec3 world = aStart + dir * (aPos.z + 0.5) * len
             + right * aPos.x * aSize.x
             + up2 * aPos.y * aSize.y;
  float appear = smoothstep(aOrder, aOrder + 0.22, uBuild);
  world.y -= (1.0 - appear) * 18.0;
  gl_Position = uLightViewProj * vec4(world, 1.0);
}
`;

const SHADOW_BOX_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec3 aCenter;
layout(location = 3) in vec3 aSize;
layout(location = 4) in vec4 aQuat;
uniform mat4 uLightViewProj;
vec3 qrot(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
void main() {
  vec3 world = aCenter + qrot(aQuat, aPos * aSize);
  gl_Position = uLightViewProj * vec4(world, 1.0);
}
`;

const EMPTY_FS = `#version 300 es
precision highp float;
void main() {}
`;

/* ------------------------------------------------------------------ */
/* GL helpers                                                         */
/* ------------------------------------------------------------------ */

function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    console.error(`Shader compile failed (${label}):\n${log}`);
    gl.deleteShader(shader);
    throw new Error(`Shader compile failed (${label}): ${log}`);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource, `${label}.frag`);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    console.error(`Program link failed (${label}):\n${log}`);
    gl.deleteProgram(program);
    throw new Error(`Program link failed (${label}): ${log}`);
  }
  return program;
}

function getUniformMap(gl, program) {
  const map = Object.create(null);
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const loc = gl.getUniformLocation(program, info.name);
    map[info.name] = loc;
    if (info.name.endsWith('[0]')) {
      map[info.name.slice(0, -3)] = loc;
    }
  }
  return map;
}

function makeBuffer(gl, target, data, usage = gl.STATIC_DRAW) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(target, buffer);
  gl.bufferData(target, data, usage);
  return buffer;
}

function attrib(gl, location, size, stride, offset, divisor = 0) {
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
  if (divisor) gl.vertexAttribDivisor(location, divisor);
}

function createMeshBuffers(gl, positions, normals, indices) {
  const positionBuffer = makeBuffer(gl, gl.ARRAY_BUFFER, positions);
  const normalBuffer = normals ? makeBuffer(gl, gl.ARRAY_BUFFER, normals) : null;
  const indexBuffer = indices ? makeBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, indices) : null;
  return {
    positionBuffer,
    normalBuffer,
    indexBuffer,
    indexCount: indices ? indices.length : 0,
    vertexCount: positions.length / (positions instanceof Float32Array && positions.length % 2 === 0 && !normals ? 2 : 3),
  };
}

/* ------------------------------------------------------------------ */
/* Procedural meshes                                                  */
/* ------------------------------------------------------------------ */

function buildCubeMesh(gl) {
  const positions = [];
  const normals = [];
  const indices = [];
  const faces = [
    { n: [1, 0, 0], v: [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]] },
    { n: [-1, 0, 0], v: [[-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5]] },
    { n: [0, 1, 0], v: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
    { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
  ];
  for (const face of faces) {
    const base = positions.length / 3;
    for (const v of face.v) {
      positions.push(v[0], v[1], v[2]);
      normals.push(face.n[0], face.n[1], face.n[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return createMeshBuffers(
    gl,
    new Float32Array(positions),
    new Float32Array(normals),
    new Uint32Array(indices),
  );
}

function buildCylinderMesh(gl, segments = 10) {
  const positions = [];
  const normals = [];
  const indices = [];
  const r = 0.5;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const base = positions.length / 3;
    positions.push(c0 * r, s0 * r, -0.5, c1 * r, s1 * r, -0.5, c1 * r, s1 * r, 0.5, c0 * r, s0 * r, 0.5);
    normals.push(c0, s0, 0, c1, s1, 0, c1, s1, 0, c0, s0, 0);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const bottomCenter = positions.length / 3;
  positions.push(0, 0, -0.5);
  normals.push(0, 0, -1);
  const topCenter = positions.length / 3;
  positions.push(0, 0, 0.5);
  normals.push(0, 0, 1);
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const b0 = positions.length / 3;
    positions.push(Math.cos(a0) * r, Math.sin(a0) * r, -0.5);
    normals.push(0, 0, -1);
    const b1 = positions.length / 3;
    positions.push(Math.cos(a1) * r, Math.sin(a1) * r, -0.5);
    normals.push(0, 0, -1);
    indices.push(bottomCenter, b1, b0);
    const t0 = positions.length / 3;
    positions.push(Math.cos(a0) * r, Math.sin(a0) * r, 0.5);
    normals.push(0, 0, 1);
    const t1 = positions.length / 3;
    positions.push(Math.cos(a1) * r, Math.sin(a1) * r, 0.5);
    normals.push(0, 0, 1);
    indices.push(topCenter, t0, t1);
  }
  return createMeshBuffers(
    gl,
    new Float32Array(positions),
    new Float32Array(normals),
    new Uint32Array(indices),
  );
}

function buildSphereMesh(gl, segments = 20, rings = 14) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (let lat = 0; lat <= rings; lat++) {
    const theta = (lat / rings) * Math.PI;
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    for (let lon = 0; lon <= segments; lon++) {
      const phi = (lon / segments) * Math.PI * 2;
      const x = st * Math.cos(phi);
      const y = ct;
      const z = st * Math.sin(phi);
      positions.push(x, y, z);
      normals.push(x, y, z);
    }
  }
  for (let lat = 0; lat < rings; lat++) {
    for (let lon = 0; lon < segments; lon++) {
      const a = lat * (segments + 1) + lon;
      const b = a + segments + 1;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, c, b, a, d, c);
    }
  }
  return createMeshBuffers(
    gl,
    new Float32Array(positions),
    new Float32Array(normals),
    new Uint32Array(indices),
  );
}

function buildQuadMesh(gl) {
  const positions = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
  const indices = new Uint32Array([0, 1, 2, 2, 1, 3]);
  return createMeshBuffers(gl, positions, null, indices);
}

function buildFullscreenTriangle(gl) {
  const positions = new Float32Array([-1, -1, 3, -1, -1, 3]);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = makeBuffer(gl, gl.ARRAY_BUFFER, positions);
  attrib(gl, 0, 2, 0, 0);
  gl.bindVertexArray(null);
  return { vao, buffer, count: 3 };
}

/* ------------------------------------------------------------------ */
/* GPU batches                                                        */
/* ------------------------------------------------------------------ */

class BeamBatch {
  constructor(gl, mesh, capacity) {
    this.gl = gl;
    this.mesh = mesh;
    this.capacity = capacity;
    this.stride = 15;
    this.data = new Float32Array(capacity * this.stride);
    this.count = 0;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
    attrib(gl, 0, 3, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
    attrib(gl, 1, 3, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const s = this.stride * 4;
    attrib(gl, 2, 3, s, 0, 1);
    attrib(gl, 3, 3, s, 3 * 4, 1);
    attrib(gl, 4, 2, s, 6 * 4, 1);
    attrib(gl, 5, 3, s, 8 * 4, 1);
    attrib(gl, 6, 1, s, 11 * 4, 1);
    attrib(gl, 7, 1, s, 12 * 4, 1);
    attrib(gl, 8, 1, s, 13 * 4, 1);
    attrib(gl, 9, 1, s, 14 * 4, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.bindVertexArray(null);
  }

  begin() { this.count = 0; }

  push(start, end, width, depth, color, stress, material, emissive, order) {
    if (this.count >= this.capacity) return;
    const o = this.count * this.stride;
    const d = this.data;
    d[o] = start[0]; d[o + 1] = start[1]; d[o + 2] = start[2];
    d[o + 3] = end[0]; d[o + 4] = end[1]; d[o + 5] = end[2];
    d[o + 6] = width; d[o + 7] = depth;
    d[o + 8] = color[0]; d[o + 9] = color[1]; d[o + 10] = color[2];
    d[o + 11] = stress;
    d[o + 12] = material;
    d[o + 13] = emissive;
    d[o + 14] = order;
    this.count++;
  }

  end() {
    if (!this.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * this.stride));
  }
}

class BoxBatch {
  constructor(gl, mesh, capacity) {
    this.gl = gl;
    this.mesh = mesh;
    this.capacity = capacity;
    this.stride = 15;
    this.data = new Float32Array(capacity * this.stride);
    this.count = 0;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
    attrib(gl, 0, 3, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
    attrib(gl, 1, 3, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const s = this.stride * 4;
    attrib(gl, 2, 3, s, 0, 1);
    attrib(gl, 3, 3, s, 3 * 4, 1);
    attrib(gl, 4, 4, s, 6 * 4, 1);
    attrib(gl, 5, 3, s, 10 * 4, 1);
    attrib(gl, 6, 1, s, 13 * 4, 1);
    attrib(gl, 7, 1, s, 14 * 4, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.bindVertexArray(null);
  }

  begin() { this.count = 0; }

  push(center, size, quat, color, emissive, material) {
    if (this.count >= this.capacity) return;
    const o = this.count * this.stride;
    const d = this.data;
    d[o] = center[0]; d[o + 1] = center[1]; d[o + 2] = center[2];
    d[o + 3] = size[0]; d[o + 4] = size[1]; d[o + 5] = size[2];
    d[o + 6] = quat[0]; d[o + 7] = quat[1]; d[o + 8] = quat[2]; d[o + 9] = quat[3];
    d[o + 10] = color[0]; d[o + 11] = color[1]; d[o + 12] = color[2];
    d[o + 13] = emissive;
    d[o + 14] = material;
    this.count++;
  }

  end() {
    if (!this.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * this.stride));
  }
}

class SphereBatch {
  constructor(gl, mesh, capacity) {
    this.gl = gl;
    this.mesh = mesh;
    this.capacity = capacity;
    this.stride = 9;
    this.data = new Float32Array(capacity * this.stride);
    this.count = 0;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
    attrib(gl, 0, 3, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
    attrib(gl, 1, 3, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const s = this.stride * 4;
    attrib(gl, 2, 3, s, 0, 1);
    attrib(gl, 3, 1, s, 3 * 4, 1);
    attrib(gl, 4, 3, s, 4 * 4, 1);
    attrib(gl, 5, 1, s, 7 * 4, 1);
    attrib(gl, 6, 1, s, 8 * 4, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.bindVertexArray(null);
  }

  begin() { this.count = 0; }

  push(center, radius, color, emissive, material) {
    if (this.count >= this.capacity) return;
    const o = this.count * this.stride;
    const d = this.data;
    d[o] = center[0]; d[o + 1] = center[1]; d[o + 2] = center[2];
    d[o + 3] = radius;
    d[o + 4] = color[0]; d[o + 5] = color[1]; d[o + 6] = color[2];
    d[o + 7] = emissive;
    d[o + 8] = material;
    this.count++;
  }

  end() {
    if (!this.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * this.stride));
  }
}

class RingBatch {
  constructor(gl, mesh, capacity) {
    this.gl = gl;
    this.mesh = mesh;
    this.capacity = capacity;
    this.stride = 11;
    this.data = new Float32Array(capacity * this.stride);
    this.count = 0;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
    attrib(gl, 0, 2, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const s = this.stride * 4;
    attrib(gl, 1, 3, s, 0, 1);
    attrib(gl, 2, 3, s, 3 * 4, 1);
    attrib(gl, 3, 1, s, 6 * 4, 1);
    attrib(gl, 4, 3, s, 7 * 4, 1);
    attrib(gl, 5, 1, s, 10 * 4, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.bindVertexArray(null);
  }

  begin() { this.count = 0; }

  push(center, normal, radius, color, alpha) {
    if (this.count >= this.capacity) return;
    const o = this.count * this.stride;
    const d = this.data;
    d[o] = center[0]; d[o + 1] = center[1]; d[o + 2] = center[2];
    d[o + 3] = normal[0]; d[o + 4] = normal[1]; d[o + 5] = normal[2];
    d[o + 6] = radius;
    d[o + 7] = color[0]; d[o + 8] = color[1]; d[o + 9] = color[2];
    d[o + 10] = alpha;
    this.count++;
  }

  end() {
    if (!this.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * this.stride));
  }
}

class ParticleBatch {
  constructor(gl, capacity) {
    this.gl = gl;
    this.capacity = capacity;
    this.stride = 8;
    this.data = new Float32Array(capacity * this.stride);
    this.count = 0;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const s = this.stride * 4;
    attrib(gl, 0, 3, s, 0, 0);
    attrib(gl, 1, 3, s, 3 * 4, 0);
    attrib(gl, 2, 1, s, 6 * 4, 0);
    attrib(gl, 3, 1, s, 7 * 4, 0);
    gl.bindVertexArray(null);
  }

  begin() { this.count = 0; }

  push(x, y, z, color, size, alpha) {
    if (this.count >= this.capacity) return;
    const o = this.count * this.stride;
    const d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z;
    d[o + 3] = color[0]; d[o + 4] = color[1]; d[o + 5] = color[2];
    d[o + 6] = size;
    d[o + 7] = alpha;
    this.count++;
  }

  end() {
    if (!this.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * this.stride));
  }
}

/* ------------------------------------------------------------------ */
/* Renderer                                                           */
/* ------------------------------------------------------------------ */

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.width = 1;
    this.height = 1;
    this.pixelRatio = 1;
    this.shadowSize = 2048;
    this.terrain = null;
    this.water = null;

    this.programs = {
      sky: createProgram(gl, SKY_VS, SKY_FS, 'sky'),
      terrain: createProgram(gl, TERRAIN_VS, TERRAIN_FS, 'terrain'),
      structure: createProgram(gl, STRUCTURE_VS, STRUCTURE_FS, 'structure'),
      box: createProgram(gl, BOX_VS, BOX_FS, 'box'),
      sphere: createProgram(gl, SPHERE_VS, SPHERE_FS, 'sphere'),
      water: createProgram(gl, WATER_VS, WATER_FS, 'water'),
      particle: createProgram(gl, PARTICLE_VS, PARTICLE_FS, 'particle'),
      ring: createProgram(gl, RING_VS, RING_FS, 'ring'),
      shadowTerrain: createProgram(gl, SHADOW_TERRAIN_VS, EMPTY_FS, 'shadowTerrain'),
      shadowBeam: createProgram(gl, SHADOW_BEAM_VS, EMPTY_FS, 'shadowBeam'),
      shadowBox: createProgram(gl, SHADOW_BOX_VS, EMPTY_FS, 'shadowBox'),
    };
    this.uniforms = {};
    for (const [name, program] of Object.entries(this.programs)) {
      this.uniforms[name] = getUniformMap(gl, program);
    }

    this.meshes = {
      cube: buildCubeMesh(gl),
      cylinder: buildCylinderMesh(gl, 10),
      sphere: buildSphereMesh(gl, 20, 14),
      quad: buildQuadMesh(gl),
    };
    this.fullscreen = buildFullscreenTriangle(gl);

    this.beamCube = new BeamBatch(gl, this.meshes.cube, 3200);
    this.beamCylinder = new BeamBatch(gl, this.meshes.cylinder, 1200);
    this.beamGlass = new BeamBatch(gl, this.meshes.cube, 900);
    this.fxBeams = new BeamBatch(gl, this.meshes.cube, 800);
    this.boxes = new BoxBatch(gl, this.meshes.cube, 1200);
    this.spheres = new SphereBatch(gl, this.meshes.sphere, 1400);
    this.rings = new RingBatch(gl, this.meshes.quad, 96);
    this.dust = new ParticleBatch(gl, 3200);
    this.glow = new ParticleBatch(gl, 2600);

    this.initShadow();
    this.resize();
  }

  initShadow() {
    const gl = this.gl;
    const size = this.shadowSize;
    this.shadowTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTexture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Shadow framebuffer incomplete: 0x${status.toString(16)}`);
    }
  }

  resize() {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const cssH = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const w = Math.max(1, Math.floor(cssW * dpr));
    const h = Math.max(1, Math.floor(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.width = w;
    this.height = h;
    this.pixelRatio = dpr;
    gl.viewport(0, 0, w, h);
  }

  createTerrainMesh(data) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const pos = makeBuffer(gl, gl.ARRAY_BUFFER, data.positions);
    attrib(gl, 0, 3, 0, 0);
    const nor = makeBuffer(gl, gl.ARRAY_BUFFER, data.normals);
    attrib(gl, 1, 3, 0, 0);
    const tint = makeBuffer(gl, gl.ARRAY_BUFFER, data.tints);
    attrib(gl, 2, 1, 0, 0);
    const idx = makeBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, data.indices);
    gl.bindVertexArray(null);
    this.terrain = { vao, count: data.indices.length, buffers: [pos, nor, tint, idx] };
  }

  createWaterMesh(data) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const pos = makeBuffer(gl, gl.ARRAY_BUFFER, data.positions);
    attrib(gl, 0, 3, 0, 0);
    const idx = makeBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, data.indices);
    gl.bindVertexArray(null);
    this.water = { vao, count: data.indices.length, buffers: [pos, idx] };
  }

  setCommon(name, scene) {
    const gl = this.gl;
    const u = this.uniforms[name];
    if (!u) return;
    if (u.uViewProj) gl.uniformMatrix4fv(u.uViewProj, false, scene.camera.viewProj);
    if (u.uCamPos) gl.uniform3fv(u.uCamPos, scene.camera.position);
    if (u.uSunDir) gl.uniform3fv(u.uSunDir, scene.sunDir);
    if (u.uSunColor) gl.uniform3fv(u.uSunColor, scene.sunColor);
    if (u.uSkyColor) gl.uniform3fv(u.uSkyColor, scene.skyColor);
    if (u.uFogColor) gl.uniform3fv(u.uFogColor, scene.fogColor);
    if (u.uTime) gl.uniform1f(u.uTime, scene.time);
    if (u.uLightViewProj) gl.uniformMatrix4fv(u.uLightViewProj, false, scene.lightViewProj);
    if (u.uShadowMap) gl.uniform1i(u.uShadowMap, 0);
    if (u.uShadowTexel) gl.uniform2f(u.uShadowTexel, 1 / this.shadowSize, 1 / this.shadowSize);
  }

  drawBeamBatch(batch) {
    if (!batch.count) return;
    const gl = this.gl;
    gl.bindVertexArray(batch.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, batch.mesh.indexCount, gl.UNSIGNED_INT, 0, batch.count);
  }

  drawBoxBatch(batch) {
    if (!batch.count) return;
    const gl = this.gl;
    gl.bindVertexArray(batch.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, batch.mesh.indexCount, gl.UNSIGNED_INT, 0, batch.count);
  }

  drawSphereBatch(batch) {
    if (!batch.count) return;
    const gl = this.gl;
    gl.bindVertexArray(batch.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, batch.mesh.indexCount, gl.UNSIGNED_INT, 0, batch.count);
  }

  render(scene) {
    const gl = this.gl;
    this.resize();
    const aspect = this.width / this.height;

    const sunDir = scene.sunDir;
    const lightTarget = [0, 12, 0];
    const lightEye = [
      lightTarget[0] + sunDir[0] * 110,
      lightTarget[1] + sunDir[1] * 110,
      lightTarget[2] + sunDir[2] * 110,
    ];
    const lightView = M4.lookAt(new Float32Array(16), lightEye, lightTarget, [0, 1, 0]);
    const lightProj = M4.ortho(new Float32Array(16), -78, 78, -68, 68, 1, 240);
    scene.lightViewProj = M4.multiply(new Float32Array(16), lightProj, lightView);

    /* Shadow pass */
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    if (this.terrain) {
      gl.useProgram(this.programs.shadowTerrain);
      const u = this.uniforms.shadowTerrain;
      gl.uniformMatrix4fv(u.uLightViewProj, false, scene.lightViewProj);
      gl.uniform1f(u.uFaultShift, scene.faultShift || 0);
      gl.uniform1f(u.uQuakeAmp, scene.quakeAmp || 0);
      gl.uniform1f(u.uQuakePhase, scene.quakePhase || 0);
      gl.bindVertexArray(this.terrain.vao);
      gl.drawElements(gl.TRIANGLES, this.terrain.count, gl.UNSIGNED_INT, 0);
    }

    gl.useProgram(this.programs.shadowBeam);
    {
      const u = this.uniforms.shadowBeam;
      gl.uniformMatrix4fv(u.uLightViewProj, false, scene.lightViewProj);
      gl.uniform1f(u.uBuild, scene.build);
      this.drawBeamBatch(this.beamCube);
      this.drawBeamBatch(this.beamCylinder);
    }

    gl.useProgram(this.programs.shadowBox);
    {
      const u = this.uniforms.shadowBox;
      gl.uniformMatrix4fv(u.uLightViewProj, false, scene.lightViewProj);
      this.drawBoxBatch(this.boxes);
    }

    /* Main pass */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.035, 0.045, 0.06, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(this.programs.sky);
    {
      const u = this.uniforms.sky;
      gl.uniformMatrix4fv(u.uInvViewProj, false, scene.camera.invViewProj);
      gl.uniform3fv(u.uCamPos, scene.camera.position);
      gl.uniform3fv(u.uSunDir, scene.sunDir);
      gl.uniform1f(u.uTime, scene.realTime);
      gl.bindVertexArray(this.fullscreen.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.fullscreen.count);
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    if (this.terrain) {
      gl.useProgram(this.programs.terrain);
      this.setCommon('terrain', scene);
      const u = this.uniforms.terrain;
      gl.uniform1f(u.uFaultShift, scene.faultShift || 0);
      gl.uniform1f(u.uQuakeAmp, scene.quakeAmp || 0);
      gl.uniform1f(u.uQuakePhase, scene.quakePhase || 0);
      gl.bindVertexArray(this.terrain.vao);
      gl.drawElements(gl.TRIANGLES, this.terrain.count, gl.UNSIGNED_INT, 0);
    }

    gl.useProgram(this.programs.structure);
    this.setCommon('structure', scene);
    {
      const u = this.uniforms.structure;
      gl.uniform1f(u.uBuild, scene.build);
      gl.uniform1f(u.uXray, scene.xray ? 1 : 0);
      gl.uniform1f(u.uStressMix, scene.stressMix);
      this.drawBeamBatch(this.beamCube);
      this.drawBeamBatch(this.beamCylinder);
    }

    gl.useProgram(this.programs.box);
    this.setCommon('box', scene);
    this.drawBoxBatch(this.boxes);

    gl.useProgram(this.programs.sphere);
    this.setCommon('sphere', scene);
    this.drawSphereBatch(this.spheres);

    if (this.water) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.programs.water);
      this.setCommon('water', scene);
      const u = this.uniforms.water;
      gl.uniform4fv(u.uSplashes, scene.splashes);
      gl.uniform1i(u.uSplashCount, scene.splashCount);
      gl.bindVertexArray(this.water.vao);
      gl.drawElements(gl.TRIANGLES, this.water.count, gl.UNSIGNED_INT, 0);
    }

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(this.programs.structure);
    this.setCommon('structure', scene);
    {
      const u = this.uniforms.structure;
      gl.uniform1f(u.uBuild, scene.build);
      gl.uniform1f(u.uXray, scene.xray ? 1 : 0);
      gl.uniform1f(u.uStressMix, scene.stressMix);
      this.drawBeamBatch(this.fxBeams);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.programs.structure);
    this.setCommon('structure', scene);
    {
      const u = this.uniforms.structure;
      gl.uniform1f(u.uBuild, scene.build);
      gl.uniform1f(u.uXray, scene.xray ? 1 : 0);
      gl.uniform1f(u.uStressMix, scene.stressMix * 0.72);
      this.drawBeamBatch(this.beamGlass);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.programs.ring);
    {
      const u = this.uniforms.ring;
      gl.uniformMatrix4fv(u.uViewProj, false, scene.camera.viewProj);
      gl.bindVertexArray(this.rings.vao);
      if (this.rings.count) {
        gl.drawElementsInstanced(gl.TRIANGLES, this.rings.mesh.indexCount, gl.UNSIGNED_INT, 0, this.rings.count);
      }
    }

    gl.useProgram(this.programs.particle);
    {
      const u = this.uniforms.particle;
      gl.uniformMatrix4fv(u.uViewProj, false, scene.camera.viewProj);
      gl.uniform1f(u.uPixelRatio, this.pixelRatio);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(u.uGlow, 0);
      gl.bindVertexArray(this.dust.vao);
      if (this.dust.count) gl.drawArrays(gl.POINTS, 0, this.dust.count);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform1f(u.uGlow, 1);
      gl.bindVertexArray(this.glow.vao);
      if (this.glow.count) gl.drawArrays(gl.POINTS, 0, this.glow.count);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }
}
