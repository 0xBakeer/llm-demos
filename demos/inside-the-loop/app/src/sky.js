// Inside the Loop — sky dome, cloud sea, billowing cloud puffs, floating motes, environment map.
import * as THREE from 'three';
import { shared, GLSL_NOISE, mulberry32, TAU, C } from './core.js';

export const SUN_DIR = new THREE.Vector3(-0.46, 0.31, -0.83).normalize();

export function createSky(scene, renderer) {
  const root = new THREE.Group();
  root.name = 'sky';
  scene.add(root);

  const timeSky = { value: 0 };

  // -------------------------------------------------------------------------
  // Sky dome
  // -------------------------------------------------------------------------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      uTime: timeSky,
      uSunDir: { value: SUN_DIR },
    },
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vWorld;
      ${GLSL_NOISE}
      void main(){
        vec3 dir = normalize(vWorld - cameraPosition);
        float h = dir.y;
        // twilight-golden-hour gradient
        vec3 zen = vec3(0.008, 0.022, 0.10);
        vec3 upper = vec3(0.028, 0.085, 0.27);
        vec3 mid = vec3(0.10, 0.23, 0.50);
        vec3 hor = vec3(0.54, 0.52, 0.69);
        vec3 low = vec3(0.54, 0.52, 0.69);
        float sd = max(dot(dir, uSunDir), 0.0);
        vec3 col = mix(hor, mid, smoothstep(-0.015, 0.15, h));
        col = mix(col, upper, smoothstep(0.10, 0.42, h));
        col = mix(col, zen, smoothstep(0.38, 0.9, h));
        // below horizon melts into the same haze as the cloud sea
        col = mix(col, low, 0.0);
        // warm golden-hour glow concentrated around the sun
        col += vec3(0.95, 0.42, 0.17) * pow(sd, 3.0) * 0.42;
        col += vec3(1.0, 0.62, 0.32) * pow(sd, 16.0) * 0.62;
        // cirrus veils
        if (dir.y > 0.01) {
          vec2 sp = dir.xz / (dir.y + 0.22);
          float t = uTime * 0.006;
          float c1 = fbm2(sp * vec2(0.85, 1.9) + vec2(t, 0.0));
          float c2 = fbm2(sp * vec2(2.4, 4.6) + vec2(-t * 1.3, 12.7));
          float veil = smoothstep(0.55, 0.84, c1 * 0.68 + c2 * 0.32);
          veil *= smoothstep(0.0, 0.16, dir.y) * (1.0 - smoothstep(0.5, 0.9, dir.y));
          float sunSide = 0.55 + 0.75 * pow(sd, 2.0);
          vec3 cloudCol = mix(vec3(0.24, 0.25, 0.46), vec3(0.95, 0.66, 0.44), sunSide);
          col = mix(col, cloudCol, veil * 0.55);
          // soft brighter band near horizon
          float haze = exp(-abs(h - 0.03) * 16.0);
          col += vec3(0.9, 0.48, 0.26) * haze * 0.07;
          // faint stars in the upper sky
          vec3 q = dir * 360.0;
          vec3 cell = floor(q);
          float star = step(0.9965, hash31(cell));
          float tw = 0.55 + 0.45 * sin(uTime * 1.3 + hash31(cell + 3.7) * 30.0);
          float starFade = smoothstep(0.35, 0.75, h) * (1.0 - veil);
          col += vec3(0.85, 0.92, 1.0) * star * tw * starFade * 1.3;
        }
        // sun disk + bloom seed
        float disk = smoothstep(0.99935, 0.99982, sd);
        col += vec3(1.8, 1.2, 0.72) * disk * 16.0;
        col += vec3(1.4, 0.85, 0.46) * pow(sd, 320.0) * 2.2;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 28), skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -100;
  root.add(skyDome);

  // -------------------------------------------------------------------------
  // Cloud sea plane
  // -------------------------------------------------------------------------
  const seaMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeSky, uSunDir: { value: SUN_DIR } },
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vWorld;
      ${GLSL_NOISE}
      void main(){
        vec2 xz = vWorld.xz;
        float t = uTime * 0.011;
        vec2 uv = xz * 0.00165;
        float broad = fbm2(uv + vec2(t, t * 0.35));
        float detail = fbm2(uv * 2.85 + vec2(-t * 1.4, 3.1 + t * 0.5));
        float fine = fbm2(uv * 7.0 + vec2(t * 2.0, -t));
        float n = broad * 0.62 + detail * 0.28 + fine * 0.10;
        float billow = smoothstep(0.34, 0.68, n);
        float crest = smoothstep(0.56, 0.8, detail * 0.55 + broad * 0.5);
        vec3 shadow = vec3(0.07, 0.105, 0.25);
        vec3 mid = vec3(0.21, 0.275, 0.49);
        vec3 lit = vec3(0.58, 0.555, 0.69);
        vec3 hot = vec3(0.96, 0.74, 0.56);
        vec3 col = mix(shadow, mid, smoothstep(0.25, 0.62, n));
        col = mix(col, lit, billow * 0.92);
        col = mix(col, hot, crest * billow * 0.72);
        // sun path glow on the cloud sea
        vec3 viewDir = normalize(vWorld - cameraPosition);
        vec2 sunXZ = normalize(uSunDir.xz);
        float along = max(dot(normalize(xz - cameraPosition.xz), sunXZ), 0.0);
        float dist = length(xz - cameraPosition.xz);
        float glint = pow(along, 8.0) * smoothstep(2400.0, 120.0, dist);
        col += vec3(1.0, 0.52, 0.24) * glint * (0.25 + 0.5 * crest) * 0.55;
        // melt into horizon haze
        float far = smoothstep(380.0, 2100.0, dist);
        vec3 haze = vec3(0.54, 0.52, 0.70);
        float sunHaze = pow(max(dot(normalize(viewDir), normalize(vec3(uSunDir.x, 0.04, uSunDir.z))), 0.0), 6.0);
        haze += vec3(0.55, 0.30, 0.14) * sunHaze * 0.8;
        col = mix(col, haze, far);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -50;
  sea.frustumCulled = false;
  root.add(sea);

  // -------------------------------------------------------------------------
  // Volumetric-style billowing cloud puffs (one instanced draw call)
  // -------------------------------------------------------------------------
  const rand = mulberry32(907);
  const puffs = [];
  const addPuff = (x, y, z, sx, sy, op = 0.8, shade = 1) => puffs.push({ x, y, z, sx, sy, op, seed: rand(), shade });
  // under loop island
  for (let i = 0; i < 22; i++) {
    addPuff(-150 + rand() * 300, -45 + rand() * 9, -115 + rand() * 195, 42 + rand() * 48, 22 + rand() * 22, 0.66 + rand() * 0.2);
  }
  // under linear island
  for (let i = 0; i < 20; i++) {
    addPuff(-430 + rand() * 300, -45 + rand() * 9, -90 + rand() * 160, 44 + rand() * 54, 22 + rand() * 22, 0.66 + rand() * 0.2);
  }
  // low cloud banks behind the islands (kept below the skyline)
  for (let i = 0; i < 16; i++) {
    const x = -600 + rand() * 880;
    const z = -150 - rand() * 230;
    addPuff(x, -40 + rand() * 24, z, 55 + rand() * 75, 24 + rand() * 28, 0.32 + rand() * 0.26, 1);
  }
  // soft foreground / flank puffs
  for (let i = 0; i < 12; i++) {
    const side = rand() > 0.5 ? 1 : -1;
    const x = side > 0 ? 195 + rand() * 300 : -690 + rand() * 190;
    addPuff(x, -40 + rand() * 24, -90 + rand() * 170, 50 + rand() * 68, 24 + rand() * 28, 0.34 + rand() * 0.24);
  }
  // a few distant wisps high behind the islands (never in front of the factory)
  const wispSpots = [];
  for (let i = 0; i < 5; i++) {
    wispSpots.push({ x: -560 + rand() * 780, y: -8 + rand() * 22, z: -260 - rand() * 140, r: 20 + rand() * 22 });
  }

  const baseGeo = new THREE.PlaneGeometry(1, 1);
  const puffGeo = new THREE.InstancedBufferGeometry();
  puffGeo.index = baseGeo.index;
  puffGeo.setAttribute('position', baseGeo.getAttribute('position'));
  puffGeo.setAttribute('uv', baseGeo.getAttribute('uv'));
  const N = puffs.length + wispSpots.length;
  const iPos = new Float32Array(N * 3), iSize = new Float32Array(N * 2), iData = new Float32Array(N * 4);
  let pi = 0;
  for (const p of puffs) {
    iPos[pi * 3] = p.x; iPos[pi * 3 + 1] = p.y; iPos[pi * 3 + 2] = p.z;
    iSize[pi * 2] = p.sx; iSize[pi * 2 + 1] = p.sy;
    iData[pi * 4] = p.seed; iData[pi * 4 + 1] = p.op; iData[pi * 4 + 2] = p.shade; iData[pi * 4 + 3] = 0;
    pi++;
  }
  for (const w of wispSpots) {
    iPos[pi * 3] = w.x; iPos[pi * 3 + 1] = w.y; iPos[pi * 3 + 2] = w.z;
    iSize[pi * 2] = w.r * 2.4; iSize[pi * 2 + 1] = w.r;
    iData[pi * 4] = rand(); iData[pi * 4 + 1] = 0.3 + rand() * 0.18; iData[pi * 4 + 2] = 0.85; iData[pi * 4 + 3] = 1;
    pi++;
  }
  puffGeo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
  puffGeo.setAttribute('iSize', new THREE.InstancedBufferAttribute(iSize, 2));
  puffGeo.setAttribute('iData', new THREE.InstancedBufferAttribute(iData, 4));
  puffGeo.instanceCount = N;

  const puffMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, fog: false,
    uniforms: { uTime: timeSky, uSunDir: { value: SUN_DIR } },
    vertexShader: /* glsl */`
      attribute vec3 iPos;
      attribute vec2 iSize;
      attribute vec4 iData;
      uniform float uTime;
      varying vec2 vUv;
      varying vec4 vData;
      varying vec3 vWorld;
      void main(){
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float drift = sin(uTime * 0.018 + iData.x * 6.283 + iPos.x * 0.004) * 2.4;
        vec3 center = iPos + vec3(drift, sin(uTime * 0.03 + iData.x * 9.0) * 0.8, 0.0);
        vec3 wp = center + camRight * position.x * iSize.x + camUp * position.y * iSize.y;
        vUv = uv; vData = iData; vWorld = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uTime;
      varying vec2 vUv;
      varying vec4 vData;
      varying vec3 vWorld;
      ${GLSL_NOISE}
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float seed = vData.x;
        float t = uTime * 0.014 + seed * 9.0;
        vec2 q = p * 1.65 + vec2(seed * 13.7, t * 0.35);
        float warp = fbm2(q * 0.85 + vec2(t, 2.0));
        float n = fbm2(q + vec2(warp * 0.8, seed * 4.0) - vec2(t * 0.6, 0.0));
        float n2 = fbm2(p * 4.2 + vec2(seed * 31.0, t * 0.8));
        float shape = 1.0 - smoothstep(0.18, 0.98, length(p * vec2(1.0, 1.14)) + (n - 0.5) * 0.62 + (n2 - 0.5) * 0.28);
        float alpha = smoothstep(0.0, 0.55, shape) * vData.y;
        if (vData.w > 0.5) alpha *= 0.72;
        // light: warm crown, lavender base
        float shade = clamp(0.45 + (p.y + 0.55) * 0.3 + (n - 0.5) * 1.25 + (n2 - 0.5) * 0.3, 0.0, 1.0);
        vec3 shadowCol = vec3(0.06, 0.10, 0.25);
        vec3 midCol = vec3(0.22, 0.27, 0.48);
        vec3 litCol = vec3(0.72, 0.66, 0.75);
        vec3 col = mix(shadowCol, midCol, smoothstep(0.12, 0.56, shade));
        col = mix(col, litCol, smoothstep(0.52, 0.95, shade));
        // warm rim from the sun side
        float sunSide = smoothstep(-0.2, 0.8, p.x * -0.65 + p.y * 0.35 + (seed - 0.5) * 0.8);
        col += vec3(0.24, 0.13, 0.045) * sunSide * 0.26;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const puffMesh = new THREE.Mesh(puffGeo, puffMat);
  puffMesh.frustumCulled = false;
  puffMesh.renderOrder = 1;
  root.add(puffMesh);

  // -------------------------------------------------------------------------
  // Floating motes / pollen / golden dust
  // -------------------------------------------------------------------------
  const MOTE_N = 2200;
  const mRand = mulberry32(451);
  const mPos = new Float32Array(MOTE_N * 3), mData = new Float32Array(MOTE_N * 4), mCol = new Float32Array(MOTE_N * 3);
  const cA = new THREE.Color(0xffdca0), cB = new THREE.Color(0xaee6ff), cC = new THREE.Color(0xffffff);
  for (let i = 0; i < MOTE_N; i++) {
    mPos[i * 3] = -560 + mRand() * 760;
    mPos[i * 3 + 1] = -8 + mRand() * 74;
    mPos[i * 3 + 2] = -100 + mRand() * 230;
    mData[i * 4] = mRand() * TAU; mData[i * 4 + 1] = 0.3 + mRand() * 0.9; mData[i * 4 + 2] = 0.7 + mRand() * 2.4; mData[i * 4 + 3] = mRand();
    const c = mRand() < 0.62 ? cA : (mRand() < 0.7 ? cC : cB);
    mCol[i * 3] = c.r; mCol[i * 3 + 1] = c.g; mCol[i * 3 + 2] = c.b;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  moteGeo.setAttribute('aData', new THREE.BufferAttribute(mData, 4));
  moteGeo.setAttribute('aColor', new THREE.BufferAttribute(mCol, 3));
  const moteMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: timeSky, uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) } },
    vertexShader: /* glsl */`
      attribute vec4 aData; attribute vec3 aColor;
      uniform float uTime; uniform float uPixelRatio;
      varying vec3 vColor; varying float vAlpha;
      void main(){
        vec3 p = position;
        float t = uTime * 0.22 * aData.y + aData.x;
        p.x += sin(t * 0.7 + aData.x * 3.0) * 2.2;
        p.y += sin(t * 1.1 + aData.x * 5.0) * 1.6 + sin(uTime * 0.06 + aData.x) * 1.2;
        p.z += cos(t * 0.8 + aData.x * 2.0) * 2.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.45 + 0.55 * sin(uTime * (0.8 + aData.y) + aData.x * 9.0);
        vAlpha = tw * (0.35 + aData.w * 0.65);
        vColor = aColor;
        gl_PointSize = aData.z * 26.0 * uPixelRatio / max(-mv.z, 1.0);
        gl_PointSize = clamp(gl_PointSize, 1.0, 22.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vColor; varying float vAlpha;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        a = a * a;
        gl_FragColor = vec4(vColor * 1.3, a * vAlpha);
      }
    `,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  motes.renderOrder = 2;
  root.add(motes);

  // -------------------------------------------------------------------------
  // Environment map (PMREM) for PBR metals and glass
  // -------------------------------------------------------------------------
  const envScene = new THREE.Scene();
  const envMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uSunDir: { value: SUN_DIR } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform vec3 uSunDir; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(vec3(0.95, 0.72, 0.58), vec3(0.26, 0.45, 0.78), smoothstep(-0.05, 0.32, h));
        col = mix(col, vec3(0.045, 0.10, 0.28), smoothstep(0.25, 0.9, h));
        col = mix(col, vec3(0.22, 0.25, 0.38), smoothstep(0.0, -0.5, h));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(3.4, 2.2, 1.25) * pow(sd, 48.0) * 3.0;
        col += vec3(12.0, 8.0, 4.5) * smoothstep(0.996, 0.9995, sd) * 8.0;
        // bright studio-like warm strip opposite the sun for readable brass fronts
        float strip = smoothstep(0.55, 0.9, max(dot(d, normalize(vec3(0.35, 0.35, 0.87))), 0.0));
        col += vec3(0.85, 0.72, 0.55) * strip * 1.6;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), envMat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromScene(envScene, 0.035, 0.1, 200);
  scene.environment = envRT.texture;
  pmrem.dispose();

  return {
    root, skyDome, sea, puffs: puffMesh, motes,
    update(dt, camera) {
      timeSky.value += dt;
      skyDome.position.set(camera.position.x, 0, camera.position.z);
    },
  };
}
