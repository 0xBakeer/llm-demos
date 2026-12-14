import * as THREE from "./three.js";

const TAU = Math.PI * 2;

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function noise3(x, y, z) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z);
  const fx = x - ix,
    fy = y - iy,
    fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy),
    uz = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash(a * 17.31 + b * 57.73 + c * 113.17);
  const n000 = h(ix, iy, iz),
    n100 = h(ix + 1, iy, iz),
    n010 = h(ix, iy + 1, iz),
    n110 = h(ix + 1, iy + 1, iz);
  const n001 = h(ix, iy, iz + 1),
    n101 = h(ix + 1, iy, iz + 1),
    n011 = h(ix, iy + 1, iz + 1),
    n111 = h(ix + 1, iy + 1, iz + 1);
  const x00 = n000 + (n100 - n000) * ux,
    x10 = n010 + (n110 - n010) * ux;
  const x01 = n001 + (n101 - n001) * ux,
    x11 = n011 + (n111 - n011) * ux;
  const y0 = x00 + (x10 - x00) * uy,
    y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}
function fbm(x, y, z) {
  let v = 0,
    a = 0.5;
  for (let i = 0; i < 4; i++) {
    v += a * noise3(x, y, z);
    x *= 2.03;
    y *= 2.03;
    z *= 2.03;
    a *= 0.5;
  }
  return v;
}

function makeBellGeometry() {
  const segU = 176,
    segV = 104;
  const pos = new Float32Array((segU + 1) * (segV + 1) * 3);
  const uv = new Float32Array((segU + 1) * (segV + 1) * 2);
  const idx = [];
  const crownY = 2.28,
    rimY = 0.76,
    R = 1.52,
    cy = 1.05;
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU,
        th = u * TAU;
      // profile: v=0 crown, v=1 rim with organic scallops
      const scallop =
        1 +
        0.022 * Math.cos(th * 18) +
        0.014 * Math.cos(th * 7 + 1.3) +
        0.008 * Math.cos(th * 31 + 0.4);
      const rr =
        R *
        Math.sin(v * Math.PI * 0.5) *
        (1.0 - 0.06 * Math.pow(v, 3)) *
        (1 + (scallop - 1) * Math.pow(v, 6));
      let y = crownY - (crownY - rimY) * Math.pow(v, 1.65);
      // subtle shoulder lift
      y += 0.055 * Math.sin(v * Math.PI) * Math.cos(th * 2 + 0.5);
      y +=
        v > 0.9 ? 0.03 * Math.cos(th * 18) * Math.pow((v - 0.9) / 0.1, 2) : 0;
      const x = Math.cos(th) * rr,
        z = Math.sin(th) * rr;
      const i = iv * (segU + 1) + iu;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu,
        b = a + 1,
        c = a + segU + 1,
        d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeRibbonGeometry(
  radius,
  height,
  turns,
  radialSeg,
  lengthSeg,
  taper = 0.5,
  wave = 0.3,
  twist = 1.0,
  phase = 0,
) {
  // a vertical sinusoidal ribbon / frill (double-sided sheet) spiraling down
  const verts = [],
    uvs = [],
    idx = [];
  for (let i = 0; i <= lengthSeg; i++) {
    const s = i / lengthSeg,
      y = height + 0.23 - s * (height + 2.86);
    const r = radius * (1 - s * taper) * (0.7 + 0.3 * Math.sin(s * Math.PI));
    const ang = s * turns * TAU + phase;
    const cx = Math.cos(ang) * r,
      cz = Math.sin(ang) * r;
    for (let j = 0; j <= radialSeg; j++) {
      const u = j / radialSeg,
        w = u - 0.5;
      const width = 0.42 * (0.5 + 0.5 * Math.sin(s * Math.PI)) * (1 - s * 0.35);
      const frill =
        0.06 * Math.sin(u * Math.PI * 6 + s * 22 + phase) +
        0.03 * Math.sin(u * Math.PI * 13 - s * 17);
      const tx = -Math.sin(ang),
        tz = Math.cos(ang);
      const x =
        cx +
        tx * w * width +
        Math.cos(ang) * (frill + wave * 0.18 * Math.sin(s * TAU * 2.2 + phase));
      const z =
        cz +
        tz * w * width +
        Math.sin(ang) * (frill + wave * 0.18 * Math.sin(s * TAU * 2.2 + phase));
      const yy =
        y + 0.08 * Math.sin(s * TAU * 3 + u * 2.0 + phase) + frill * 0.9;
      verts.push(x, yy, z);
      uvs.push(u, s);
    }
  }
  for (let i = 0; i < lengthSeg; i++)
    for (let j = 0; j < radialSeg; j++) {
      const a = i * (radialSeg + 1) + j,
        b = a + 1,
        c = a + radialSeg + 1,
        d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeFilaments(count, height, startR, phaseSeed) {
  // combine many fine curves as line-ish tubes batched in one geometry, using ribbon quads facing camera-ish (billboard-like in shader)
  const segs = 48;
  const verts = [],
    uvs = [],
    idx = [],
    attrPhase = [],
    attrIndex = [];
  let vbase = 0;
  for (let k = 0; k < count; k++) {
    const ang = (k / count) * TAU + hash(k + phaseSeed) * 0.4;
    const r0 = startR * (0.6 + 0.5 * hash(k * 1.7 + phaseSeed));
    const h = height * (0.65 + 0.45 * hash(k * 2.3 + phaseSeed));
    const sway = 0.25 + 0.35 * hash(k * 3.1 + phaseSeed);
    const twist = 0.6 + 0.8 * hash(k * 4.7 + phaseSeed);
    const ph = hash(k * 5.3 + phaseSeed) * TAU;
    const width = 0.005 + 0.007 * hash(k * 6.1 + phaseSeed);
    for (let i = 0; i <= segs; i++) {
      const s = i / segs,
        y = 1.04 - s * h;
      const spread = r0 + s * sway * (0.9 + 0.3 * Math.sin(s * Math.PI * 3));
      const a =
        ang + s * twist * TAU * 0.5 + 0.25 * Math.sin(s * TAU * 1.6 + ph);
      const cx = Math.cos(a) * spread,
        cz = Math.sin(a) * spread;
      const dx = -Math.sin(a),
        dz = Math.cos(a);
      const w = width * (1 - s * 0.65);
      for (let side = -1; side <= 1; side += 2) {
        verts.push(cx + dx * w * side, y, cz + dz * w * side);
        uvs.push(side * 0.5 + 0.5, s);
        attrPhase.push(ph);
        attrIndex.push(k / count);
      }
      if (i < segs) {
        const a0 = vbase + i * 2,
          b0 = a0 + 1,
          c0 = a0 + 2,
          d0 = a0 + 3;
        idx.push(a0, c0, b0, b0, c0, d0);
      }
    }
    vbase += (segs + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute("aPhase", new THREE.Float32BufferAttribute(attrPhase, 1));
  g.setAttribute("aIndex", new THREE.Float32BufferAttribute(attrIndex, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeBeads(count) {
  // small glowing pearl spheres batched
  const base = new THREE.IcosahedronGeometry(1, 1);
  const bp = base.attributes.position;
  const verts = [],
    norms = [],
    centers = [],
    attrSeed = [],
    idx = [];
  let vbase = 0;
  for (let k = 0; k < count; k++) {
    const u = hash(k * 1.13) * TAU;
    const v = Math.pow(hash(k * 2.37), 0.55);
    const R = 1.5 * Math.sin(v * Math.PI * 0.5);
    const y = 2.26 - (2.26 - 0.8) * Math.pow(v, 1.65);
    const cx = Math.cos(u) * R,
      cz = Math.sin(u) * R;
    const size = 0.008 + 0.018 * hash(k * 3.71);
    const seed = hash(k * 4.13);
    for (let i = 0; i < bp.count; i++) {
      verts.push(
        bp.getX(i) * size + cx,
        bp.getY(i) * size + y,
        bp.getZ(i) * size + cz,
      );
      norms.push(bp.getX(i), bp.getY(i), bp.getZ(i));
      centers.push(cx, y, cz);
      attrSeed.push(seed);
    }
    const bi = base.index;
    if (bi) {
      for (let i = 0; i < bi.count; i++) idx.push(bi.getX(i) + vbase);
    } else {
      for (let i = 0; i < bp.count; i++) idx.push(i + vbase);
    }
    vbase += bp.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(norms, 3));
  g.setAttribute("aCenter", new THREE.Float32BufferAttribute(centers, 3));
  g.setAttribute("aSeed", new THREE.Float32BufferAttribute(attrSeed, 1));
  g.setIndex(idx);
  return g;
}

const BELL_VERT = `
  uniform float uTime;

  varying vec3 vN; varying vec3 vP; varying vec2 vUv; varying vec3 vWorld;
  void main(){
    vUv = uv;
    vec3 p = position;
    float th = uv.x * 6.28318530718;
    float v = uv.y;
    // global pulse
    float pulse = sin(uTime*1.55)*0.5+0.5;
    float c = 0.112*sin(uTime*1.55 - v*2.4);
    // contract radially near rim
    float rimFactor = smoothstep(0.45,1.0,v);
    p.xz *= 1.0 + c*rimFactor*0.76 + 0.015*sin(uTime*1.3+th*3.0)*rimFactor;
    p.y += c*0.72*(1.0-v*0.5);
    // traveling waves around bell

    float w = sin(th*6.0 - uTime*2.1 + v*4.0)*0.018*smoothstep(0.2,1.0,v);
    p.xz *= 1.0 + w;
    p.y += 0.012*sin(v*10.0 - uTime*2.6)*rimFactor;
    // organic shimmer
    p += 0.006*vec3(
      sin(v*22.0+uTime*1.7),
      cos(th*8.0 - uTime*1.2)*0.4,
      sin(th*5.0+uTime*1.9)
    )*rimFactor;
    vec4 wp = modelMatrix * vec4(p,1.0);
    vWorld = wp.xyz;
    vP = p;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BELL_FRAG = `
  precision highp float;
  uniform float uTime;
  varying vec3 vN; varying vec3 vP; varying vec2 vUv; varying vec3 vWorld;
  // Ember Veil palette (sRGB-ish explicit)
  vec3 vermilion = vec3(0.98,0.24,0.14);
  vec3 tangerine = vec3(1.0,0.52,0.18);
  vec3 rose      = vec3(0.96,0.36,0.48);
  vec3 coral     = vec3(1.0,0.40,0.32);
  vec3 gold      = vec3(1.0,0.86,0.55);
  vec3 champagne = vec3(1.0,0.94,0.78);
  vec3 deep      = vec3(0.28,0.03,0.06);

  float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
  float fbm2(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<5;i++){ v+=a*n2(p); p*=2.07; a*=0.5; } return v; }

  void main(){
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vWorld);
    if(dot(N,V) < 0.0) N = -N;
    float fres = pow(1.0 - clamp(dot(N,V),0.0,1.0), 2.6);
    float core = clamp(dot(N, normalize(vec3(0.15,0.95,0.35))), 0.0, 1.0);

    float th = vUv.x*6.28318530718;
    float v  = vUv.y;
    // gradient body: rose at crown -> tangerine - vermilion mid -> coral rim
    vec3 body = mix(rose, tangerine, smoothstep(0.0,0.55,v));
    body = mix(body, vermilion, smoothstep(0.35,0.85,v));
    body = mix(body, coral, smoothstep(0.75,1.0,v));
    body = mix(body, deep, 0.18*smoothstep(0.85,1.0,v)* (0.5+0.5*sin(th*3.0+uTime*0.8)));

    // meridian ribs: several dozen delicate luminous lines
    float ribs = pow(abs(cos(th*22.0 + 0.6*sin(v*6.0 - uTime*0.9))), 24.0);
    float ribs2 = pow(abs(cos(th*37.0 - 0.4*sin(v*9.0+uTime*1.1))), 40.0);
    float rib = ribs*0.65 + ribs2*0.35;
    rib *= smoothstep(0.06,0.24,v); // fade near crown
    // fine vein patterns: branching cracks
    float veinNoise = fbm2(vec2(th*3.2 + sin(v*5.0)*0.6, v*7.5 - uTime*0.18));
    float veins = pow(abs(veinNoise - 0.5), 0.35);
    veins = smoothstep(0.12,0.02,veins);
    veins *= (1.0 - v*0.35)*smoothstep(0.10,0.30,v);

    // pearlescent speckles on dome
    vec2 sp = vec2(th*10.0, v*26.0);
    float spk = h21(floor(sp));
    float slight = pow(spk, 28.0);
    slight *= smoothstep(0.0,0.35,v)*(1.0-smoothstep(0.4,0.85,v))*1.6;
    float twinkle = 0.6+0.4*sin(uTime*3.0 + spk*40.0);

    // internal radial organs glowing near center
    float organAng = abs(cos(th*3.0 + 0.4*sin(v*4.0 - uTime*0.7)));
    float organ = pow(organAng, 7.0) * smoothstep(0.05,0.35,v)*(1.0-smoothstep(0.55,0.9,v));
    float organGlow = organ * (0.55 + 0.25*sin(uTime*1.4 + th*3.0));

    // rim scallop gold
    float edge = smoothstep(0.88,0.995,v);
    float scal = pow(abs(cos(th*9.0 + 0.2*sin(uTime*0.9))), 2.0);
    float rim = smoothstep(0.94,1.0,v)* (0.75+0.35*scal);

    // tissue texture
    float tissue = fbm2(vec2(th*4.0, v*12.0 - uTime*0.05));
    body *= 0.86 + 0.22*tissue;

    vec3 col = body * (0.58 + 0.42*core);

    // subsurface translucency
    col += rose*0.05*fres;
    col += tangerine*0.11*core*core;

    // ribs + veins
    col += champagne * rib * 0.55;
    col += gold * veins * 0.22 * (0.6+0.4*sin(uTime*1.8+th*2.0));

    // pearlescent speckles
    col += vec3(1.0,0.96,0.86) * slight * twinkle * 1.1;

    // internal organs glow
    col += vec3(1.0,0.62,0.35) * organGlow * 0.85;

    // pulsing inner heart glow near crown-bottom center
    float heart = exp(-pow(v-0.28,2.0)*18.0) * pow(max(0.0,1.0-abs(sin(th))) , 1.0);
    col += vec3(1.0,0.72,0.42)*heart*0.18*(0.6+0.4*sin(uTime*1.55));

    // gold rim
    col = mix(col, gold, rim*0.85);
    col += champagne * pow(rim, 2.0) * 0.35 * (0.8+0.2*sin(uTime*2.2+th*5.0));

    // fresnel luminous edge
    col += vec3(1.0,0.68,0.48) * fres * 0.58;
    col += vec3(1.0,0.85,0.65) * pow(fres, 2.5) * 0.35;

    // specular highlight
    vec3 L = normalize(vec3(0.3,0.9,0.55));
    float spec = pow(max(dot(reflect(-L,N),V),0.0), 42.0);
    col += vec3(1.0,0.94,0.82)*spec*0.85;

    // subtle glass depth darkening near tangents
    col *= 0.90 + 0.14*dot(N,V);

    float alpha = 0.72 + 0.25*fres;
    alpha = clamp(alpha, 0.0, 1.0);
    // gold rim slightly more opaque
    alpha = max(alpha, rim*0.95);

    gl_FragColor = vec4(col, alpha);
  }
`;

const RIBBON_VERT = `
  uniform float uTime;

  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vP;
  void main(){
    vUv = uv;
    vec3 p = position;
    float s = uv.y;
    float w = uv.x - 0.5;
    float pulse = sin(uTime*1.55)*0.5+0.5;
    // flowing silk ribbons
    float flow = sin(s*7.0 - uTime*1.5);
    p.x += 0.16*sin(s*6.0 + uTime*1.2 + w*3.0)*(0.4+s*0.8);
    p.z += 0.16*cos(s*5.0 - uTime*1.0 + w*3.0)*(0.4+s*0.8);
    p.y += 0.05*sin(s*9.0 - uTime*1.9 + w*2.0) + (pulse-0.5)*0.25*s;
    // crinkle frills
    p += 0.035*vec3(sin(s*28.0+uTime*2.2), cos(s*17.0+uTime*1.7)*0.5, sin(s*23.0+uTime*1.4))* (0.4+abs(w)*1.6);
    vec4 wp = modelMatrix*vec4(p,1.0);
    vW = wp.xyz; vP = p;
    vN = normalize(mat3(modelMatrix)*normal);
    gl_Position = projectionMatrix*viewMatrix*wp;
  }
`;
const RIBBON_FRAG = `
  precision highp float;
  uniform float uTime;
  varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vP;
  vec3 rose = vec3(0.98,0.135,0.31);
  vec3 coral= vec3(1.0,0.38,0.34);
  vec3 pink = vec3(1.0,0.29,0.32);
  vec3 gold = vec3(1.0,0.82,0.52);
  float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
  void main(){
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vW);
    if(dot(N,V)<0.0) N=-N;
    float fres = pow(1.0-clamp(dot(N,V),0.0,1.0), 2.0);
    float s = vUv.y, u = vUv.x;
    vec3 col = mix(pink, rose, smoothstep(0.0,0.5,s));
    col = mix(col, coral, smoothstep(0.45,1.0,s));
    // silk crinkle
    float crinkle = n2(vec2(u*8.0 + s*12.0, s*30.0 - uTime*0.4));
    float veins = pow(abs(crinkle-0.5), 0.4);
    col *= 0.82 + 0.32*crinkle;
    col += vec3(1.0,0.85,0.75)*smoothstep(0.15,0.0,veins)*0.35;
    // luminous edges
    col += pink * fres * 0.58;
    col += gold * fres*pow(1.0-s,3.0)*0.7;
    // internal glow
    float glow = 0.5+0.5*sin(uTime*1.5 + s*9.0 + u*6.0);
    col += vec3(1.0,0.5,0.45)*glow*0.18;
    float edge = smoothstep(0.0,0.14,u)*smoothstep(1.0,0.86,u);
    float alpha = (0.55 + 0.4*fres) * edge;
    alpha *= smoothstep(1.02,0.05,s);
    col += vec3(1.0,0.9,0.75)*edge*0.11;
    gl_FragColor = vec4(col, alpha);
  }
`;

const FIL_VERT = `
  uniform float uTime;
  attribute float aPhase;
  attribute float aIndex;
  varying vec2 vUv; varying vec3 vW; varying float vPhase; varying float vIdx;
  void main(){
    vUv = uv; vPhase=aPhase; vIdx=aIndex;
    vec3 p = position;
    float s = uv.y;
    float pulse = sin(uTime*1.55 - s*3.0)*0.5+0.5;
    // sinuous traveling motion
    float waveAmt = (0.10 + 0.12*s);
    p.x += waveAmt*sin(uTime*1.8 + aPhase + s*9.0);
    p.z += waveAmt*cos(uTime*1.5 + aPhase*1.3 + s*7.0);
    p.y += 0.06*sin(uTime*1.3 + aPhase*2.0 + s*5.0) * s;
    // roots sync with bell contraction
    p.xz *= 1.0 + 0.06*pulse;
    vec4 wp = modelMatrix*vec4(p,1.0);
    vW = wp.xyz;
    gl_Position = projectionMatrix*viewMatrix*wp;
  }
`;
const FIL_FRAG = `
  precision highp float;
  uniform float uTime;
  varying vec2 vUv; varying vec3 vW; varying float vPhase; varying float vIdx;
  vec3 gold = vec3(1.0,0.84,0.52);
  vec3 peach= vec3(1.0,0.66,0.46);
  vec3 pink = vec3(1.0,0.52,0.62);
  void main(){
    float s=vUv.y;
    float u=vUv.x;
    vec3 col = mix(gold, peach, smoothstep(0.0,0.5,s));
    col = mix(col, pink, smoothstep(0.5,1.0,s));
    // luminous center line
    float center = smoothstep(0.5,0.0,abs(u-0.5));
    float flick = 0.7+0.3*sin(uTime*3.0 + vPhase*9.0 + s*14.0);
    col *= 0.65 + 0.55*center;
    col += vec3(1.0,0.9,0.75)*center*flick*0.31;
    col += vec3(1.0,0.7,0.5)*pow(center,3.0)*0.6;
    float alpha = (0.4+0.55*center) * smoothstep(1.01,0.05,s);
    alpha *= 0.72;
    gl_FragColor = vec4(col, alpha);
  }
`;

const BEAD_VERT = `
  uniform float uTime;
  attribute vec3 aCenter; attribute float aSeed;
  varying float vSeed; varying vec3 vW; varying vec3 vN;
  void main(){
    vSeed=aSeed;
    vec3 p = position;
    float tw = 1.0 + 0.25*sin(uTime*3.0 + aSeed*40.0);
    vec3 lp = aCenter + (p - aCenter)*tw;
    vec4 wp = modelMatrix*vec4(lp,1.0);
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix)*normal);
    gl_Position = projectionMatrix*viewMatrix*wp;
  }
`;
const BEAD_FRAG = `
  precision highp float;
  uniform float uTime;
  varying float vSeed; varying vec3 vW; varying vec3 vN;
  void main(){
    float tw = 0.65+0.35*sin(uTime*3.0 + vSeed*40.0);
    vec3 col = mix(vec3(1.0,0.9,0.7), vec3(1.0,0.72,0.5), vSeed)*tw;
    gl_FragColor = vec4(col, 0.85);
  }
`;

export function makeJelly() {
  const group = new THREE.Group();

  const uniformsTime = { uTime: { value: 0 } };

  // Bell
  const bellGeo = makeBellGeometry();
  const bellMat = new THREE.ShaderMaterial({
    uniforms: uniformsTime,
    vertexShader: BELL_VERT,
    fragmentShader: BELL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
  const bell = new THREE.Mesh(bellGeo, bellMat);
  bell.renderOrder = 2;
  group.add(bell);

  // Inner bell layer (subtle additive rim glow)
  const bellGlowMat = new THREE.ShaderMaterial({
    uniforms: uniformsTime,
    vertexShader: BELL_VERT,
    fragmentShader: BELL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
  const bellGlow = new THREE.Mesh(bellGeo, bellGlowMat);
  bellGlow.scale.setScalar(0.985);
  bellGlow.renderOrder = 1;
  group.add(bellGlow);

  // Ribbons (oral arms): 6 twisting frilled ribbons
  const ribbonGeos = [];
  const ribbonCount = 6;
  for (let i = 0; i < ribbonCount; i++) {
    const g = makeRibbonGeometry(
      0.35 + 0.14 * i * 0.3,
      0.8,
      1.1 + 0.25 * hash(i * 3.7),
      14,
      90,
      0.55,
      0.35,
      0.9,
      (i * TAU) / ribbonCount + 0.4,
    );
    g.userData.phase = (i * TAU) / ribbonCount + 0.4;
    ribbonGeos.push(g);
  }
  const ribbonMat = new THREE.ShaderMaterial({
    uniforms: uniformsTime,
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
  const ribbons = ribbonGeos.map((g, i) => {
    const m = new THREE.Mesh(g, ribbonMat);
    m.renderOrder = 3;
    group.add(m);
    return m;
  });

  // Filament tentacles batched (many fine)
  const filGeo = makeFilaments(60, 3.75, 0.88, 11.3);
  const filMat = new THREE.ShaderMaterial({
    uniforms: uniformsTime,
    vertexShader: FIL_VERT,
    fragmentShader: FIL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
  const filaments = new THREE.Mesh(filGeo, filMat);
  filaments.renderOrder = 4;
  group.add(filaments);

  // Long trailing filaments (additive accent)
  const filGeo2 = makeFilaments(20, 3.85, 0.58, 47.1);
  const filMat2 = new THREE.ShaderMaterial({
    uniforms: uniformsTime,
    vertexShader: FIL_VERT,
    fragmentShader: FIL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const filamentsAccent = new THREE.Mesh(filGeo2, filMat2);
  filamentsAccent.renderOrder = 5;
  group.add(filamentsAccent);

  // Pearlescent speckles/beads on dome
  const beadGeo = makeBeads(120);
  const beadMat = new THREE.ShaderMaterial({
    uniforms: uniformsTime,
    vertexShader: BEAD_VERT,
    fragmentShader: BEAD_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
  const beads = new THREE.Mesh(beadGeo, beadMat);
  beads.renderOrder = 6;
  group.add(beads);

  // Soft inner glow sphere near core
  const coreGeo = new THREE.SphereGeometry(0.45, 32, 24);
  const coreMat = new THREE.ShaderMaterial({
    uniforms: uniformsTime,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 p = position;
        vec4 wp = modelMatrix*vec4(p,1.0);
        vW=wp.xyz; vN=normalize(mat3(modelMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float f = pow(1.0-clamp(dot(normalize(vN),V),0.0,1.0), 2.0);
        float pulse = 0.7+0.3*sin(uTime*1.55);
        vec3 col = mix(vec3(1.0,0.6,0.35), vec3(1.0,0.85,0.65), f) * pulse;
        float a = f*0.35*pulse;
        gl_FragColor = vec4(col, a);
      }`,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(0, 1.45, 0);
  core.renderOrder = 0;
  group.add(core);

  // Update function
  let startT = null;
  function update(t) {
    if (startT === null) startT = t;
    const lt = t; // absolute seconds
    uniformsTime.uTime.value = lt;
    // pulse ribbon roots subtly with bell
    const pulse = 0.5 + 0.5 * Math.sin(lt * 1.55);
    ribbons.forEach((m, i) => {
      const ph = m.geometry.userData.phase;
      m.rotation.y = 0.15 * Math.sin(lt * 0.4 + ph);
      m.scale.setScalar(1.0 + 0.03 * pulse);
      m.position.y = -0.02 * pulse;
    });
    // subtly drift filaments group
    filaments.rotation.y = 0.05 * Math.sin(lt * 0.3);
    filamentsAccent.rotation.y = -0.05 * Math.sin(lt * 0.25 + 1.0);
    core.scale.setScalar(1.0 + 0.12 * Math.sin(lt * 1.55));
  }

  return { group, update };
}
