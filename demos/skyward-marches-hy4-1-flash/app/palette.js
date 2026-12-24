/* The Skyward Marches — art-directed voxel palette, deterministic noise, and math helpers. */
(function (global) {
  'use strict';

  // Index 0 is always empty air.
  const HEX = [
    0x000000, // 0 air
    // Ivory castle stone & trim (warm sunlit cream)
    0xf8e9cd, 0xf0dcbb, 0xe3c9a6, 0xd3b692, 0xc19d7a, 0xfff2d7,
    // Warm sandstone & cobbles
    0xe4c496, 0xd3ae7c, 0xbd9469, 0xa8805e, 0x8c6d52, 0xddc9aa,
    // Deep blue tiled roofs (rich royal cobalt & indigo)
    0x1a3d84, 0x25529f, 0x3166bb, 0x152b60, 0x4279c9, 0x11224d,
    // Roofs / town accents
    0x9c453b, 0xb45646, 0x7a3940, 0x5f7068, 0x4b615c,
    // Gold / brass / finials
    0xe8b64e, 0xd49a37, 0xf6d27a, 0xa97628,
    // Windows, lanterns, banners (emissive-ish)
    0xffd27a, 0xffb357, 0xfff0b8, 0xd94f45, 0xb83538, 0x2a7f9e, 0x8e4ea8,
    // Timber, doors, ships
    0x7a5338, 0x946845, 0x5b3c29, 0xc9a878, 0xe7dbc2,
    // Grass, moss, orchards, hedges (richer terraced greens)
    0x6ba852, 0x85bf60, 0x4f8c45, 0x9cce6a, 0x3d7238, 0x2f5c33,
    0x7c9c47, 0xb7c963, 0xd8864a, 0xd45d4b, 0xe8a85c,
    // Earth, cliffs, strata
    0x8a6347, 0x74523c, 0x5e4435, 0x4c3a32, 0x9c7857, 0x6b675c,
    0x575c58, 0x434b4d, 0x353d44, 0x7d7a6e, 0x9a9180,
    // Slate, mineral seams, ore
    0x536a84, 0x3f5570, 0x8e6fb0, 0x6a4d8c, 0xc97c50, 0xdcae62,
    0x52bcb0, 0x76d6cc, 0xa06bc4, 0x4ac6d6,
    // Water, foam, ice, snow
    0x3c90bd, 0x52aed4, 0x78cbe6, 0xbbe9f2, 0xf2fbff, 0xdcecf5,
    0xc2d8eb, 0x8aaec9,
    // Cloud, mist
    0xf6f2e8, 0xe9e6dc, 0xd8dbe0,
    // Dark details, shadows, iron
    0x2c303a, 0x3a3f4a, 0x222630, 0x4d525c,
    // Glowing aether / underworld crystal
    0x38d6c4, 0x74e8d8, 0xf3c45d, 0xb06be0, 0x2086a4,
    // Extra flowers / accents
    0xe86b8a, 0xf0c95c, 0xf5f0e1, 0x67b29c, 0xba7b4e, 0x8b4c68,
    // Scarlet & golden deciduous foliage
    0xd9433a, 0xf0b84a
  ];

  const C = {};
  const RGB = new Uint8Array(HEX.length * 3);
  for (let i = 0; i < HEX.length; i++) {
    const h = HEX[i];
    const r = (h >> 16) & 255, g = (h >> 8) & 255, b = h & 255;
    RGB[i * 3] = r; RGB[i * 3 + 1] = g; RGB[i * 3 + 2] = b;
  }

  // Friendly color names matching the exact HEX indices above.
  const NAMES = {
    empty: 0,
    ivory: 1, ivory2: 2, ivory3: 3, ivory4: 4, stoneWarm: 5, white: 6,
    sand: 7, sand2: 8, sand3: 9, sand4: 10, pave: 11,
    blue0: 13, blue1: 14, blue2: 15, blue3: 16, blue4: 17, blue5: 18,
    redRoof: 19, redRoof2: 20, plumRoof: 21, tealRoof: 22, slateRoof: 23,
    gold: 24, gold2: 25, goldLight: 26, bronze: 27,
    window: 28, window2: 29, windowBright: 30,
    bannerRed: 31, bannerCrimson: 32, bannerBlue: 33, bannerPurple: 34,
    wood: 35, wood2: 36, woodDark: 37, plank: 38, sail: 39,
    grass: 40, grass2: 41, grass3: 42, grass4: 43, grass5: 44, grass6: 45,
    orchard: 46, fruit2: 48, fruit: 49, accentOrange: 50,
    earth: 51, earth2: 52, earth3: 53, earth4: 54, earth5: 55,
    rock1: 56, rock2: 57, rock3: 58, rock4: 59, rock5: 60, stoneLight: 61,
    slate1: 62, slate2: 63, amethyst: 64, amethyst2: 65, copper: 66, oreGold: 67,
    jade: 68, jade2: 69, crystalPurple: 70, crystalCyan: 71,
    water: 72, water2: 73, water3: 74, foam: 75, snow: 76, ice: 77,
    ice2: 78, ice3: 79,
    cloud: 80, cloud2: 81, cloud3: 82,
    iron: 83, iron2: 84, ironDark: 85, ironMid: 86,
    aether: 87, aether2: 88, aetherGold: 89, aetherViolet: 90, aetherDeep: 91,
    flowerPink: 92, flowerGold: 93, white2: 94, mint: 95, clay: 96, wine: 97,
    scarlet: 98, goldLeaf: 99
  };
  for (const k in NAMES) C[k] = NAMES[k];

  // Hash-based deterministic randomness.
  function hash32(x, y, z, seed) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) +
            Math.imul(z | 0, 2147483647) + Math.imul(seed | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function hash01(x, y, z, seed) {
    return hash32(x, y, z, seed || 0) / 4294967296;
  }
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function noise2(x, z, seed) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash01(xi, zi, 0, seed), b = hash01(xi + 1, zi, 0, seed);
    const c = hash01(xi, zi + 1, 0, seed), d = hash01(xi + 1, zi + 1, 0, seed);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  function fbm2(x, z, seed, octaves) {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let i = 0; i < (octaves || 4); i++) {
      sum += noise2(x * freq, z * freq, (seed || 0) + i * 71) * amp;
      norm += amp; amp *= 0.5; freq *= 2.03;
    }
    return sum / norm;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  // Slight per-voxel color variation so flat walls read as individual little blocks.
  function varyColor(idx, x, y, z, amount) {
    const n = hash01(x, y, z, 9137) - 0.5;
    const m = (amount === undefined ? 13 : amount) * n;
    const o = idx * 3;
    return [
      clamp(Math.round(RGB[o] + m), 0, 255),
      clamp(Math.round(RGB[o + 1] + m * 0.92), 0, 255),
      clamp(Math.round(RGB[o + 2] + m * 0.82), 0, 255)
    ];
  }

  // Minimal mat4 / vec3 utilities (column-major).
  const M4 = {
    ident(out) {
      out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0;
      out[4] = 0; out[5] = 1; out[6] = 0; out[7] = 0;
      out[8] = 0; out[9] = 0; out[10] = 1; out[11] = 0;
      out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
      return out;
    },
    mul(out, a, b) {
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
        out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
        out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return out;
    },
    perspective(out, fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      out.fill(0);
      out[0] = f / aspect; out[5] = f; out[10] = (far + near) * nf;
      out[11] = -1; out[14] = 2 * far * near * nf;
      return out;
    },
    ortho(out, l, r, b, t, n, f) {
      out.fill(0);
      out[0] = 2 / (r - l); out[5] = 2 / (t - b); out[10] = -2 / (f - n);
      out[12] = -(r + l) / (r - l); out[13] = -(t + b) / (t - b);
      out[14] = -(f + n) / (f - n); out[15] = 1;
      return out;
    },
    lookAt(out, eye, center, up) {
      let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
      out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
      out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
      out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
      out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
      out[15] = 1;
      return out;
    },
    fromTRS(out, pos, yaw, pitch, roll, scale) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
      const s = scale || 1;
      // R = Ry * Rx * Rz
      const r00 = cy * cr + sy * sp * sr, r01 = -cy * sr + sy * sp * cr, r02 = sy * cp;
      const r10 = cp * sr,                 r11 = cp * cr,                 r12 = -sp;
      const r20 = -sy * cr + cy * sp * sr, r21 = sy * sr + cy * sp * cr, r22 = cy * cp;
      out[0] = r00 * s; out[1] = r10 * s; out[2] = r20 * s; out[3] = 0;
      out[4] = r01 * s; out[5] = r11 * s; out[6] = r21 * s; out[7] = 0;
      out[8] = r02 * s; out[9] = r12 * s; out[10] = r22 * s; out[11] = 0;
      out[12] = pos[0]; out[13] = pos[1]; out[14] = pos[2]; out[15] = 1;
      return out;
    }
  };

  global.SM = global.SM || {};
  global.SM.PAL = { C, RGB, HEX, varyColor, hash01, hash32, rng, noise2, fbm2, clamp, mix, smoothstep, M4 };
})(window);
