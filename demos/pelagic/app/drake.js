import * as THREE from "./three.js";

const COMMON_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vP;
  uniform float uTime; uniform float uWave; uniform float uPhase;
  void main(){
    vUv = uv; vP = position;
    vec3 p = position;
    float w = sin(p.x * 2.2 - uTime * 2.0 + uPhase) * 0.06 * uWave;
    float w2 = cos(p.x * 1.3 + uTime * 1.4 + uPhase) * 0.04 * uWave;
    p.z += w; p.y += w2;
    vec4 mv = modelViewMatrix * vec4(p,1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;

const COMMON_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vP;
  uniform float uTime;
  uniform vec3 uColA, uColB, uColC;
  uniform float uFres, uGlow, uPattern, uSeed;

  float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){
    vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }
  float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){s+=a*noise(p);p*=2.03;a*=0.5;} return s; }

  void main(){
    vec3 N = normalize(vN); vec3 V = normalize(vV);
    float fres = pow(1.0 - max(dot(N,V),0.0), 2.2);
    float diff = max(dot(N, normalize(vec3(0.5,0.8,0.6))),0.0);
    float rim  = max(dot(N, normalize(vec3(-0.6,0.4,0.7))),0.0);

    // procedural scale pattern
    vec2 uv = vP.xy * 6.0 + vec2(uSeed, uSeed*1.7);
    if(uPattern > 0.5){
      vec2 g = fract(uv) - 0.5;
      float sc = smoothstep(0.42,0.0,length(g)) * (0.55 + 0.45*sin(atan(g.y,g.x)*6.0));
      uv += vec2(0.5);
      vec2 g2 = fract(uv*1.0) - 0.5;
      sc += smoothstep(0.40,0.0,length(g2)) * 0.6;
      float pat = clamp(sc,0.0,1.0);
      vec3 base = mix(uColA, uColB, pat);
      base = mix(base, uColC, pow(pat,3.0)*0.7);
      vec3 col = base * (0.35 + 0.9*diff) + base*rim*0.5;
      col += uColC * fres * uFres;
      col += uColB * pow(pat,6.0) * uGlow * 0.8;
      gl_FragColor = vec4(col, 1.0);
    } else {
      // silk / fin shader: flowing veiny pattern
      float n = fbm(vec2(uv.x*0.5 + uTime*0.15, uv.y*1.6 - uTime*0.35 + uSeed));
      float veins = smoothstep(0.55,0.9,n) + smoothstep(0.35,0.0, abs(fract(uv.y*3.0 + n*0.4)-0.5));
      veins = clamp(veins,0.0,1.0);
      vec3 base = mix(uColA, uColB, veins*0.85);
      base = mix(base, uColC, pow(veins,2.5)*0.8);
      vec3 col = base * (0.45 + 0.85*diff);
      col += uColC * fres * uFres;
      col += uColB * pow(veins,5.0) * uGlow * 0.65;
      // soft translucency
      col += uColA * 0.15;
      gl_FragColor = vec4(col, 1.0);
    }
  }`;

function makeMat(cfg) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: COMMON_VERT,
    fragmentShader: COMMON_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uWave: { value: cfg.wave ?? 0.0 },
      uPhase: { value: cfg.phase ?? 0.0 },
      uColA: { value: new THREE.Color(cfg.colA) },
      uColB: { value: new THREE.Color(cfg.colB) },
      uColC: { value: new THREE.Color(cfg.colC) },
      uFres: { value: cfg.fres ?? 1.4 },
      uGlow: { value: cfg.glow ?? 0.9 },
      uPattern: { value: cfg.pattern ?? 1.0 },
      uSeed: { value: cfg.seed ?? 0.0 },
    },
    side: cfg.side ?? THREE.DoubleSide,
  });
  mat.extensions = { derivatives: true };
  return mat;
}

// geometry builders --------------------------------------------------------

function buildHead(mat, matEye) {
  const g = new THREE.Group();
  // Snout: tapered elongated box via lathe
  const snoutPts = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const r = 0.285 * (1.0 - u * 0.76) + 0.035 * Math.cos(6 * u);
    const y = 0.05 * Math.sin(u * Math.PI);
    snoutPts.push(new THREE.Vector2(r, u * 0.85));
  }
  const snoutGeo = new THREE.LatheGeometry(snoutPts, 20);
  snoutGeo.rotateZ(Math.PI / 2);
  snoutGeo.computeVertexNormals();
  const snout = new THREE.Mesh(snoutGeo, mat);
  snout.position.set(-0.25, 0, 0);
  g.add(snout);

  // Upper cranium: slightly larger sphere-ish lathe
  const cranPts = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const r = 0.34 * Math.sin(u * Math.PI) * 1.0 + 0.05;
    cranPts.push(new THREE.Vector2(r, u * 0.55 - 0.05));
  }
  const cranGeo = new THREE.LatheGeometry(cranPts, 20);
  cranGeo.rotateZ(Math.PI / 2);
  cranGeo.computeVertexNormals();
  const cran = new THREE.Mesh(cranGeo, mat);
  cran.position.set(0.25, 0.05, 0);
  g.add(cran);
  const bridge = new THREE.Mesh(new THREE.SphereGeometry(0.306, 32, 20), mat);
  bridge.scale.set(1.13, 1.02, 1);
  bridge.position.set(-0.19, 0.01, 0);
  g.add(bridge);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.111, 24, 16), mat);
  nose.position.x = -1.095;
  nose.scale.x = 0.55;
  g.add(nose);

  // Jaw
  const jawGeo = new THREE.SphereGeometry(0.24, 18, 12);
  jawGeo.scale(1.7, 0.4, 0.75);
  const jaw = new THREE.Mesh(jawGeo, mat);
  jaw.position.set(-0.15, -0.16, 0);
  g.add(jaw);

  // Luminous eyes
  const eyeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0);
        vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz);
        gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; uniform float uTime;
      void main(){
        float f = pow(1.0 - max(dot(normalize(vN),normalize(vV)),0.0),1.9);
        vec3 col = mix(vec3(1.0,0.7,0.15), vec3(1.0,0.95,0.6), f);
        col *= (1.2 + 0.3*sin(uTime*3.0));
        gl_FragColor=vec4(col,1.0);
      }`,
  });
  const eyeGeo = new THREE.SphereGeometry(0.075, 16, 12);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.42, 0.095, 0.253);
  const eyeR = eyeL.clone();
  eyeR.position.z = -0.253;
  g.add(eyeL, eyeR);
  g.userData.eyeMat = eyeMat;

  // Antlers – branching horns
  function branch(start, dir, len, depth, matAnt) {
    const pts = [start.clone()];
    const cur = start.clone();
    const d = dir.clone().normalize();
    for (let i = 0; i < 8; i++) {
      d.y += 0.04;
      d.x -= 0.01;
      cur.addScaledVector(d, len / 8);
      pts.push(cur.clone());
    }
    const c = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(
      c,
      18,
      0.037 * (1 - depth * 0.35),
      8,
      false,
    );
    const m = new THREE.Mesh(geo, matAnt);
    if (depth < 2) {
      const p = pts[Math.floor(pts.length * 0.6)];
      const nd = new THREE.Vector3(
        1,
        0.35,
        (Math.random() - 0.5) * 0.8,
      ).normalize();
      g.add(branch(p.clone(), nd, len * 0.55, depth + 1, matAnt));
      const p2 = pts[pts.length - 1];
      const nd2 = new THREE.Vector3(-0.3, 0.7, 0.5).normalize();
      g.add(branch(p2.clone(), nd2, len * 0.35, depth + 1, matAnt));
    }
    return m;
  }
  const antMat = new THREE.MeshStandardMaterial({
    color: 0xffac55,
    roughness: 0.31,
    metalness: 0.27,
    emissive: 0x753608,
  });
  const baseL = new THREE.Vector3(0.04, 0.25, 0.1);
  const baseR = new THREE.Vector3(0.04, 0.25, -0.1);
  g.add(branch(baseL, new THREE.Vector3(0.78, 0.85, 0.4), 0.55, 0, antMat));
  g.add(branch(baseR, new THREE.Vector3(0.78, 0.85, -0.4), 0.55, 0, antMat));

  // Whiskers – long trailing tendrils from snout
  for (const s of [1, -1]) {
    const pts = [new THREE.Vector3(-0.78, -0.05, 0.1 * s)];
    for (let i = 1; i <= 8; i++) {
      const u = i / 8;
      pts.push(
        new THREE.Vector3(
          -0.78 - 0.38 * Math.sin(u * 4.2) + u * 0.28,
          -0.05 - u * 0.79 + Math.sin(u * 6) * 0.1,
          0.1 * s + s * u * 0.54,
        ),
      );
    }
    const c = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(c, 40, 0.012, 6, false);
    const whisk = new THREE.Mesh(geo, antMat);
    g.add(whisk);
  }

  for (const sign of [-1, 1]) {
    const pupil = new THREE.Mesh(
      new THREE.SphereGeometry(0.049, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x110b24 }),
    );
    pupil.position.set(-0.438, 0.1, sign * 0.31);
    pupil.scale.x = 0.55;
    g.add(pupil);
  }
  return g;
}

// The spine, forked tail and fine pleated fins share a moving reference frame.
const spine = `
vec3 center(float s,float t){
 return vec3(-2.39+4.63*s,
 .65*sin(6.6*s-.46)+(.18+.21*s)*sin(9.*s-1.6*t),
 .4*cos(4.5*s)+(.26+.21*s)*sin(7.*s-1.9*t));
}
`;
const vert =
  spine +
  `
uniform float t,kind;
varying vec2 v;
varying vec3 viewPos;
void main(){
 v=uv;
 float s=uv.x, h=uv.y;
 if(kind==2.) s=.065+.24*s;
 if(kind==3.) s=.065+.24*s;
 if(kind==4.) s=1.;
 vec3 X=normalize(center(s+.002,t)-center(s-.002,t));
 vec3 Z=normalize(cross(X,vec3(0.,1.,0.)));
 vec3 Y=cross(Z,X);
 vec3 p=center(s,t);
 float r=.035+.323*pow(1.-s,1.08)+.085*sin(s*4.);
 r=max(r,.033);
 float phi=h*6.283185;
 float wave=sin(s*16.-t*2.7-h*4.);
 if(kind==0.){
   p+=r*(cos(phi)*Y+sin(phi)*Z*.82);
 }else if(kind==4.){
   float k=uv.x, q=h*2.-1.;
   float a=1.28+.3*cos(q*6.)+.085*sin(q*30.);
   p+= k*(vec3(.85,.18,0.)*a + vec3(0.,q*.99,.28*sin(q*9.+t*2.-k*5.)));
   p.y+=k*.24*sin(5.*k-2.*t+q);
 }else{
   float side=kind==1.?1.:-1.;
   float fin=pow(max(0.,sin(uv.x*3.14159)),.63);
   float scallop=.06*cos(uv.x*145.);
   if(kind==2.||kind==3.){
     float flip=kind==2.?1.:-1.;
     p+=Z*flip*(r*.64+h*fin*(.9+.3*wave));
     p+=h*fin*(vec3(1.34,-.88,.0)+Y*(.3*wave+scallop*1.2));
   }else{
     float amp=kind==1.?.84:.43;
     p+=Y*side*(.83*r+h*fin*(amp*(.76+.22*wave)+scallop));
     p+=vec3(.62,.0,.0)*h*fin+Z*h*fin*(.25*wave+.069*sin(s*90.+h*6.-t*2.));
   }
 }
 vec4 mv=modelViewMatrix*vec4(p,1.);
 viewPos=mv.xyz;
 gl_Position=projectionMatrix*mv;
}`;
const frag = `
uniform float t,kind;
varying vec2 v;
varying vec3 viewPos;
void main(){
 vec3 N=normalize(cross(dFdx(viewPos),dFdy(viewPos)));
 vec3 V=normalize(-viewPos);
 float rim=pow(1.-abs(dot(N,V)),2.);
 float diff=max(0.,dot(N,normalize(vec3(-.25,.84,.48))));
 float gold=0.;
 vec3 c;
 float alpha=1.;
 if(kind==0.){
  vec2 q=vec2(v.x*56.,v.y*20.);
  q.x+=.5*mod(floor(q.y),2.);
  vec2 cell=fract(q)-.5;
  float edge=abs(cell.x+.24-1.5*cell.y*cell.y);
  float scale=1.-smoothstep(.0,.06+fwidth(edge)*.3,edge);
  float light=sin(21.*v.x+sin(16.*v.y)-1.5*t)*.5+.5;
  c=mix(vec3(.26,.08,.56),vec3(.89,.38,.72),.27+.54*light+.19*cell.x);
  c=mix(c,vec3(1.,.8,.72),smoothstep(.23,.49,.5-abs(v.y-.5)));
  c*=.59+.47*diff;
  gold=scale*.75+.55*pow(abs(sin(6.283*v.y)),48.);
  c+=vec3(.33,.48,.68)*rim;
 }else{
  float a=kind==4.?v.y:v.x,b=kind==4.?v.x:v.y;
  float freq=kind==1.||kind==5.?75.:34.;
  float vein=abs(sin(a*freq*3.14159+.52*sin(b*6.+a*20.-t)));
  float band=sin(a*39.-t+b*3.);
  c=mix(vec3(.27,.055,.69),vec3(1.,.24,.65),.23+.46*b+.23*band);
  c*=.78+.4*diff;
  c+=vec3(.18,.35,.47)*(rim+.65*pow(vein,14.));
  gold=.64*(1.-smoothstep(.025,.135,vein))+.88*smoothstep(.943,1.,b);
  alpha=.78+.17*vein;
 }
 gl_FragColor=vec4(mix(c,vec3(1.,.82,.47),clamp(gold,0.,1.)),alpha);
}`;
export function makeDrake() {
  const group = new THREE.Group(),
    time = { value: 0 };
  for (let k = 0; k < 6; k++) {
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      side: THREE.DoubleSide,
      transparent: k !== 0,
      depthWrite: k === 0,
      uniforms: { t: time, kind: { value: k } },
    });
    m.forceSinglePass = true;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1, 160, k === 4 ? 110 : 36),
      m,
    );
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const skin = makeMat({
    colA: "#b26bc1",
    colB: "#f4b4d7",
    colC: "#ffbb69",
    glow: 0.4,
    fres: 0.75,
  });
  const head = buildHead(skin, skin);
  group.add(head);
  function update(t) {
    time.value = t;
    skin.uniforms.uTime.value = t;
    head.userData.eyeMat.uniforms.uTime.value = t;
    head.position.set(
      -2.39,
      0.65 * Math.sin(-0.46) + 0.18 * Math.sin(-1.6 * t),
      0.4 + 0.26 * Math.sin(-1.9 * t),
    );
    head.rotation.set(
      0.04 * Math.sin(t),
      0.27 + 0.1 * Math.sin(t * 1.4),
      0.15 + 0.09 * Math.sin(t * 1.6),
    );
  }
  return { group, update };
}
