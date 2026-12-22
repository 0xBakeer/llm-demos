// Pure vector, matrix, camera, and deterministic PRNG utilities.

export function clamp(x, min, max) {
  return x < min ? min : x > max ? max : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function v3Sub(a, b, out = [0, 0, 0]) {
  out[0] = a[0] - b[0];
  out[1] = a[1] - b[1];
  out[2] = a[2] - b[2];
  return out;
}

export function v3Add(a, b, out = [0, 0, 0]) {
  out[0] = a[0] + b[0];
  out[1] = a[1] + b[1];
  out[2] = a[2] + b[2];
  return out;
}

export function v3Scale(a, s, out = [0, 0, 0]) {
  out[0] = a[0] * s;
  out[1] = a[1] * s;
  out[2] = a[2] * s;
  return out;
}

export function v3Cross(a, b, out = [0, 0, 0]) {
  const ax = a[0], ay = a[1], az = a[2];
  const bx = b[0], by = b[1], bz = b[2];
  out[0] = ay * bz - az * by;
  out[1] = az * bx - ax * bz;
  out[2] = ax * by - ay * bx;
  return out;
}

export function v3Dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function v3Len(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

export function v3Normalize(a, out = [0, 0, 0]) {
  const l = Math.hypot(a[0], a[1], a[2]);
  if (l < 1e-8) {
    out[0] = 0; out[1] = 0; out[2] = 0;
    return out;
  }
  const inv = 1 / l;
  out[0] = a[0] * inv;
  out[1] = a[1] * inv;
  out[2] = a[2] * inv;
  return out;
}

export function mat4Perspective(fovRad, aspect, near, far, out = new Float32Array(16)) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function mat4LookAt(eye, target, up, out = new Float32Array(16)) {
  const z = v3Normalize(v3Sub(eye, target));
  let x = v3Cross(up, z);
  if (v3Len(x) < 1e-6) {
    x = [1, 0, 0];
  } else {
    v3Normalize(x, x);
  }
  const y = v3Cross(z, x);

  out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
  out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
  out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
  out[12] = -v3Dot(x, eye);
  out[13] = -v3Dot(y, eye);
  out[14] = -v3Dot(z, eye);
  out[15] = 1;
  return out;
}

export function mat4Multiply(a, b, out = new Float32Array(16)) {
  for (let col = 0; col < 4; col++) {
    const c = col * 4;
    const b0 = b[c], b1 = b[c + 1], b2 = b[c + 2], b3 = b[c + 3];
    out[c] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function buildCameraBasis(eye, target, worldUp = [0, 1, 0]) {
  const forward = v3Normalize(v3Sub(target, eye));
  let right = v3Cross(forward, worldUp);
  if (v3Len(right) < 1e-5) right = [1, 0, 0];
  else v3Normalize(right, right);
  const up = v3Normalize(v3Cross(right, forward));
  return { forward, right, up };
}

// Roll-tilted camera up vector gives the iconic tilted Gargantua horizon framing
export function buildRolledUp(yaw, pitch, roll) {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const eye = [cp * sy, sp, cp * cy];
  const fwd = [-eye[0], -eye[1], -eye[2]];
  const baseUp = [0, 1, 0];
  let right = v3Cross(fwd, baseUp);
  if (v3Len(right) < 1e-5) right = [1, 0, 0];
  else v3Normalize(right, right);
  const up = v3Normalize(v3Cross(right, fwd));
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  return v3Normalize([
    up[0] * cr + right[0] * sr,
    up[1] * cr + right[1] * sr,
    up[2] * cr + right[2] * sr,
  ]);
}

// Ray direction through NDC (nx, ny in [-1, 1]) from camera basis + vertical FOV
export function unprojectRay(nx, ny, aspect, fovRad, basis) {
  const tanHalf = Math.tan(fovRad * 0.5);
  const sx = nx * aspect * tanHalf;
  const sy = ny * tanHalf;
  return v3Normalize([
    basis.forward[0] + basis.right[0] * sx + basis.up[0] * sy,
    basis.forward[1] + basis.right[1] * sx + basis.up[1] * sy,
    basis.forward[2] + basis.right[2] * sx + basis.up[2] * sy,
  ]);
}

// Intersect ray (origin, dir) with plane passing through origin with unit normal
export function intersectPlane(origin, dir, planeNormal, d = 0) {
  const denom = v3Dot(dir, planeNormal);
  if (Math.abs(denom) < 1e-5) return null;
  const t = -(v3Dot(origin, planeNormal) + d) / denom;
  if (t <= 0) return null;
  return [
    origin[0] + dir[0] * t,
    origin[1] + dir[1] * t,
    origin[2] + dir[2] * t,
  ];
}
