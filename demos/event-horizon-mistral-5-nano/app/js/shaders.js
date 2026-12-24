// shaders.js — all GLSL ES 3.00 shader sources for EVENT HORIZON.
// Units: Schwarzschild radius rs = 1, c = 1, GM = 0.5.
// No shadow samplers are used anywhere, so no sampler2DShadow precision is required.

const COMMON = `
float hash11(float p){ p = fract(p*0.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash13(vec3 p3){ p3 = fract(p3*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec3 hash33(vec3 p3){ p3 = fract(p3*vec3(0.1031,0.1030,0.0973)); p3 += dot(p3, p3.yxz+33.33); return fract((p3.xxy+p3.yxx)*p3.zyx); }
float vnoise(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
  float a = hash13(i+vec3(0.0,0.0,0.0));
  float b = hash13(i+vec3(1.0,0.0,0.0));
  float c = hash13(i+vec3(0.0,1.0,0.0));
  float d = hash13(i+vec3(1.0,1.0,0.0));
  float e = hash13(i+vec3(0.0,0.0,1.0));
  float g = hash13(i+vec3(1.0,0.0,1.0));
  float h = hash13(i+vec3(0.0,1.0,1.0));
  float k = hash13(i+vec3(1.0,1.0,1.0));
  return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(e,g,f.x),mix(h,k,f.x),f.y), f.z);
}
float fbm(vec3 p){
  float s = 0.0; float a = 0.5;
  for (int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03+vec3(1.7); a *= 0.5; }
  return s;
}
`;

// ---------------------------------------------------------------- fullscreen
export const FULLSCREEN_VS = `#version 300 es
precision highp float;
const vec2 verts[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
out vec2 vUV;
void main(){
  vec2 p = verts[gl_VertexID];
  vUV = p*0.5+0.5;
  gl_Position = vec4(p,0.0,1.0);
}
`;

// ------------------------------------------------- black hole raymarch (main)
export const BH_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform vec2  uResolution;
uniform vec3  uCamPos;
uniform mat3  uCamBasis;      // columns: right, up, forward
uniform float uTanHalfFov;
uniform float uTime;          // scaled simulation time
uniform float uDiskBoost;     // transient flare energy
uniform float uDoppler;       // 0/1 relativistic beaming toggle
uniform float uLensing;       // geodesic deflection multiplier
uniform float uSpin;          // frame-dragging flavour (disk shear + jets)
uniform float uTemp;          // disk temperature slider
uniform int   uPalette;       // 0 gold, 1 quasar, 2 crimson
uniform float uDiskInner;
uniform float uDiskOuter;

out vec4 fragColor;

${COMMON}

vec3 paletteRamp(float t){
  t = clamp(t, 0.0, 1.0);
  vec3 c0, c1, c2;
  if (uPalette == 0)      { c0 = vec3(0.20,0.05,0.01); c1 = vec3(1.00,0.45,0.08); c2 = vec3(1.00,0.93,0.75); }
  else if (uPalette == 1) { c0 = vec3(0.02,0.05,0.20); c1 = vec3(0.25,0.45,1.00); c2 = vec3(0.90,0.95,1.00); }
  else                    { c0 = vec3(0.12,0.00,0.00); c1 = vec3(0.85,0.08,0.12); c2 = vec3(1.00,0.75,0.45); }
  return t < 0.5 ? mix(c0,c1,t*2.0) : mix(c1,c2,(t-0.5)*2.0);
}

vec3 starLayer(vec3 dir, float scale, float density, float bright, float sharp){
  vec3 p = dir*scale;
  vec3 id = floor(p);
  vec3 f = fract(p);
  float h = hash13(id);
  if (h > density) return vec3(0.0);
  vec3 sp = hash33(id+17.0);
  float d = length(f-(0.15+0.7*sp));
  float core = exp(-d*d*sharp);
  float halo = exp(-d*d*sharp*0.3)*0.05;
  float tw = 0.8+0.2*sin(uTime*2.0+h*50.0);
  float hc = hash13(id+5.0);
  vec3 tint = mix(vec3(1.0,0.82,0.62), vec3(0.65,0.78,1.0), hc);
  tint = mix(tint, vec3(1.0,0.55,0.35), step(0.85, hash13(id+9.0)));
  return (core+halo)*bright*tw*tint;
}

vec3 skyColor(vec3 dir){
  vec3 galN = normalize(vec3(0.35,0.9,0.25));
  float bd = dot(dir, galN);
  float band = exp(-bd*bd/0.035);
  vec3 gc = normalize(vec3(1.0,0.15,-0.35));
  float core = pow(max(dot(dir,gc),0.0), 6.0)*band;
  vec3 p = dir*3.5;
  float w = fbm(p+vec3(fbm(p*1.7)));
  float n1 = fbm(p*1.3+vec3(w*2.0));
  float dust = fbm(p*3.1+vec3(7.0));
  vec3 neb = mix(vec3(0.03,0.02,0.08), vec3(0.20,0.07,0.30), n1);
  neb += vec3(0.04,0.14,0.22)*pow(n1,3.0);
  neb += vec3(0.35,0.18,0.08)*core*0.8;
  neb *= band*(0.35+0.65*dust);
  neb *= 1.0-0.65*smoothstep(0.55,0.8,dust)*band;
  neb += vec3(0.02,0.015,0.05)*fbm(dir*1.2+vec3(3.0));
  float bandBoost = 0.45+0.55*band;
  vec3 stars = starLayer(dir, 70.0, 0.08, 1.0, 220.0)
             + starLayer(dir, 140.0, 0.05, 0.4, 380.0)*bandBoost
             + starLayer(dir, 280.0, 0.03, 0.22, 600.0)*bandBoost;
  return neb + stars;
}

vec4 sampleDisk(vec3 hit, vec3 nObs, float r){
  float phi = atan(hit.z, hit.x);
  float omega = sqrt(0.5/(r*r*r))*(1.0+uSpin*1.2);
  float phiS = phi - omega*uTime*2.0 + 2.0*log(r);
  vec2 dp = vec2(cos(phiS), sin(phiS))*r;
  float n  = fbm(vec3(dp*0.35, uTime*0.08));
  float n2 = fbm(vec3(dp*0.9+n*1.8, uTime*0.12));
  float fil = smoothstep(0.30, 0.85, n2);
  float bands = 0.65+0.35*sin(r*7.0+n*6.0-uTime*0.6);
  float density = (0.22+0.78*fil)*bands;
  float x = uDiskInner/r;
  float temp = pow(x,0.75)*pow(max(1.0-sqrt(x),0.0),0.25)/0.488;
  vec3 phiHat = normalize(cross(vec3(0.0,1.0,0.0), hit));
  float v = sqrt(0.5/r);
  float gam = inversesqrt(max(1.0-v*v, 0.05));
  float D = 1.0/(gam*(1.0-dot(phiHat*v, nObs)));
  float grav = sqrt(max(1.0-1.0/r, 0.0));
  float shift = mix(1.0, D*grav, uDoppler);
  float boost = mix(1.0, pow(clamp(D,0.25,3.0),3.0), uDoppler);
  float tt = temp*uTemp*shift;
  vec3 c = paletteRamp(clamp(tt,0.0,1.0));
  c = mix(c, vec3(1.0), clamp(tt-1.0,0.0,1.0)*0.7);
  float edge = smoothstep(uDiskInner, uDiskInner*1.25, r)*(1.0-smoothstep(uDiskOuter*0.75, uDiskOuter, r));
  float alpha = clamp(density*edge*0.9, 0.0, 1.0);
  vec3 emit = c*(0.5+1.5*density)*boost*(1.0+uDiskBoost)*1.4;
  return vec4(emit, alpha);
}

void main(){
  vec2 uv = (gl_FragCoord.xy-0.5*uResolution)/uResolution.y;
  vec3 dir = normalize(uCamBasis*vec3(uv*2.0*uTanHalfFov, 1.0));

  vec3 pos = uCamPos;
  vec3 vel = dir;
  vec3 hv = cross(pos, vel);
  float h2 = dot(hv, hv);
  float camDist = length(uCamPos);
  float escapeR = camDist+10.0;

  vec3 col = vec3(0.0);
  float trans = 1.0;
  float rMin = 1e9;
  bool captured = false;

  for (int i=0;i<320;i++){
    float r2 = dot(pos,pos);
    float r = sqrt(r2);
    rMin = min(rMin, r);
    if (r < 1.0){ captured = true; break; }
    if (r > escapeR && dot(pos,vel) > 0.0) break;

    float dt = clamp(0.06*r, 0.02, 1.1);
    vec3 prev = pos;
    vec3 acc = (-1.5*uLensing*h2/(r2*r2*r))*pos;   // null-geodesic deflection (rs=1)
    vel += acc*dt;
    pos += vel*dt;

    // sharp disk plane crossing (gives the lensed far-side arc over/under the shadow)
    if (prev.y*pos.y < 0.0){
      float t = prev.y/(prev.y-pos.y);
      vec3 hit = mix(prev, pos, t);
      float rr = length(hit.xz);
      if (rr > uDiskInner && rr < uDiskOuter){
        vec4 dsk = sampleDisk(hit, normalize(uCamPos-hit), rr);
        col += dsk.rgb*dsk.a*trans;
        trans *= (1.0-dsk.a);
      }
    }

    // cheap volumetric halo around the plane
    float rr2 = length(pos.xz);
    if (rr2 > uDiskInner && rr2 < uDiskOuter){
      float hgt = 0.08+0.025*rr2;
      float ay = abs(pos.y);
      if (ay < hgt*4.0){
        float g = exp(-ay*ay/(hgt*hgt));
        vec3 phiHat = normalize(cross(vec3(0.0,1.0,0.0), pos));
        float v = sqrt(0.5/max(rr2,1.0));
        float D = 1.0/(inversesqrt(max(1.0-v*v,0.05))*(1.0-dot(phiHat*v, normalize(uCamPos-pos))));
        D = mix(1.0, clamp(D,0.3,2.5), uDoppler);
        float x = uDiskInner/rr2;
        float temp = pow(x,0.75)*pow(max(1.0-sqrt(x),0.0),0.25)/0.488;
        vec3 c = paletteRamp(clamp(temp*uTemp*D,0.0,1.0));
        float a = g*0.020*dt*trans;
        col += c*(0.8+pow(D,3.0)*0.6)*(1.0+uDiskBoost)*a*2.2;
        trans *= (1.0-a);
      }
    }
    if (trans < 0.02) break;
  }

  if (!captured){
    col += skyColor(normalize(vel))*trans;
    float ring = exp(-pow((rMin-1.5)/0.055, 2.0));
    col += paletteRamp(1.0)*ring*0.7*(0.4+0.6*uLensing);
  }

  fragColor = vec4(col, 1.0);
}
`;

// ------------------------------------------------------------------ bloom
export const BRIGHT_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uTex;
uniform float uThreshold;
void main(){
  vec3 c = texture(uTex, vUV).rgb;
  float l = max(c.r, max(c.g, c.b));
  float k = max(l-uThreshold, 0.0)/max(l, 1e-4);
  fragColor = vec4(c*k, 1.0);
}
`;

export const BLUR_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform vec2 uDir;
void main(){
  vec2 s = uTexel*uDir;
  vec3 c = texture(uTex, vUV).rgb*0.227027;
  c += (texture(uTex, vUV+s*1.3846).rgb + texture(uTex, vUV-s*1.3846).rgb)*0.316216;
  c += (texture(uTex, vUV+s*3.2308).rgb + texture(uTex, vUV-s*3.2308).rgb)*0.070270;
  fragColor = vec4(c, 1.0);
}
`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uScene;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform vec2 uResolution;
uniform float uTime;
uniform float uExposure;

vec3 aces(vec3 x){
  const float a=2.51; const float b=0.03; const float c=2.43; const float d=0.59; const float e=0.14;
  return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
}
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx)*0.1031);
  p3 += dot(p3, p3.yzz+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
void main(){
  vec3 scene = texture(uScene, vUV).rgb;
  vec3 bloom = texture(uBloom1, vUV).rgb*0.55 + texture(uBloom2, vUV).rgb*0.45;
  vec3 col = (scene + bloom*0.9)*uExposure;
  col = aces(col);
  vec2 q = vUV-0.5;
  float vig = smoothstep(0.95, 0.35, length(q)*1.25);
  col *= mix(0.82, 1.0, vig);
  float g = hash12(vUV*uResolution+fract(uTime)*137.0)-0.5;
  col += g*0.012;
  col = pow(max(col, 0.0), vec3(1.0/2.2));
  fragColor = vec4(col, 1.0);
}
`;

// ------------------------------------------------------- overlay: points
export const POINT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in float aSeed;
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCamPos;
uniform float uViewportH;
uniform float uPixelRatio;
uniform vec3 uColor;
uniform float uSize;
uniform int uMode;      // 0 = star, 1 = debris
out vec3 vColor;
out float vAlpha;
out float vSpike;
out float vVisible;

vec3 debrisRamp(float t){
  vec3 c0 = vec3(0.9,0.15,0.05);
  vec3 c1 = vec3(1.0,0.6,0.2);
  vec3 c2 = vec3(0.85,0.92,1.0);
  return t < 0.5 ? mix(c0,c1,t*2.0) : mix(c1,c2,(t-0.5)*2.0);
}

void main(){
  vec4 vp = uView*vec4(aPos,1.0);
  gl_Position = uProj*vp;
  float dist = max(0.1, -vp.z);

  vec3 toP = aPos-uCamPos;
  float tP = length(toP);
  vec3 dirP = toP/max(tP,1e-4);
  vec3 toBH = -uCamPos;
  float tBH = dot(toBH, dirP);
  float b = length(toBH-dirP*tBH);
  vVisible = (tP > tBH && b < 2.6) ? 0.0 : 1.0;

  if (uMode == 0){
    vColor = uColor;
    vAlpha = 1.0;
    vSpike = 1.0;
    gl_PointSize = clamp(uSize*uPixelRatio*clamp(24.0/dist, 0.5, 2.5), 1.0, 96.0);
  } else {
    float r = length(aPos);
    float t = clamp(2.2/max(r,0.9), 0.0, 1.0);
    vColor = debrisRamp(t);
    vAlpha = 0.9;
    vSpike = 0.0;
    gl_PointSize = clamp((2.0+3.0*aSeed)*uPixelRatio*clamp(24.0/dist, 0.35, 1.8), 1.0, 14.0);
  }
}
`;

export const POINT_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
in float vSpike;
in float vVisible;
out vec4 fragColor;
void main(){
  if (vVisible < 0.5) discard;
  vec2 c = gl_PointCoord*2.0-1.0;
  float d2 = dot(c,c);
  if (d2 > 1.0) discard;
  float glow = exp(-d2*3.5);
  float core = exp(-d2*20.0);
  float spike = (exp(-abs(c.x)*16.0)*exp(-abs(c.y)*2.5)
               + exp(-abs(c.y)*16.0)*exp(-abs(c.x)*2.5))*vSpike;
  vec3 col = vColor*(glow*0.55+core*1.6+spike*0.5);
  fragColor = vec4(col*vAlpha, 1.0);
}
`;

// ------------------------------------------------------- overlay: lines
export const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in float aAlpha;
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCamPos;
out float vAlpha;
out float vVisible;
void main(){
  gl_Position = uProj*uView*vec4(aPos,1.0);
  vec3 toP = aPos-uCamPos;
  float tP = length(toP);
  vec3 dirP = toP/max(tP,1e-4);
  vec3 toBH = -uCamPos;
  float tBH = dot(toBH, dirP);
  float b = length(toBH-dirP*tBH);
  vVisible = (tP > tBH && b < 2.6) ? 0.0 : 1.0;
  vAlpha = aAlpha;
}
`;

export const LINE_FS = `#version 300 es
precision highp float;
in float vAlpha;
in float vVisible;
uniform vec3 uColor;
out vec4 fragColor;
void main(){
  if (vVisible < 0.5) discard;
  fragColor = vec4(uColor*vAlpha, 1.0);
}
`;

// ------------------------------------------------------- overlay: grid
export const GRID_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in float aKind;   // 0 ring, 1 spoke, 2 post
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uWell;
uniform float uRippleTime[4];
uniform float uRippleStrength[4];
out float vAlpha;
out float vVisible;
out vec3 vWorld;
out float vR;
void main(){
  float r = length(aPos.xz);
  float funnel = -uWell*3.2/(r+0.55);
  float y = aPos.y + funnel;
  for (int i=0;i<4;i++){
    float t0 = uRippleTime[i];
    float age = uTime-t0;
    if (t0 > -100.0 && age > 0.0 && age < 8.0){
      float rw = age*5.0;
      float env = exp(-pow((r-rw)/1.3, 2.0))*exp(-age*0.65)*uRippleStrength[i];
      y += sin((r-rw)*9.0)*env;
    }
  }
  vec3 wp = vec3(aPos.x, y, aPos.z);
  vWorld = wp;
  vR = r;
  gl_Position = uProj*uView*vec4(wp,1.0);
  vec3 toP = wp-uCamPos;
  float tP = length(toP);
  vec3 dirP = toP/max(tP,1e-4);
  vec3 toBH = -uCamPos;
  float tBH = dot(toBH, dirP);
  float b = length(toBH-dirP*tBH);
  vVisible = (tP > tBH && b < 2.6) ? 0.0 : 1.0;
  float base = aKind < 0.5 ? 0.18 : (aKind < 1.5 ? 0.11 : 0.05);
  vAlpha = base*smoothstep(1.15,1.8,r)*(1.0-smoothstep(20.0,26.0,r));
}
`;

export const GRID_FS = `#version 300 es
precision highp float;
in float vAlpha;
in float vVisible;
in vec3 vWorld;
in float vR;
out vec4 fragColor;
void main(){
  if (vVisible < 0.5) discard;
  if (vR < 1.12) discard;
  vec3 cyan = vec3(0.25,0.85,1.0);
  vec3 violet = vec3(0.55,0.35,1.0);
  vec3 c = mix(cyan, violet, clamp(vR/22.0, 0.0, 1.0));
  c = mix(c, vec3(0.8,0.9,1.0), clamp(-vWorld.y*0.04, 0.0, 0.25));
  fragColor = vec4(c*vAlpha, 1.0);
}
`;

// ------------------------------------------------------- overlay: jets
export const JET_VS = `#version 300 es
precision highp float;
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uSurge;
uniform float uSpin;
uniform float uViewportH;
uniform float uPixelRatio;
out vec3 vColor;
out float vAlpha;
out float vVisible;
${COMMON}
void main(){
  int id = gl_VertexID;
  float fi = float(id);
  float side = mod(fi,2.0) < 1.0 ? 1.0 : -1.0;
  float h1 = hash11(fi*1.7+0.3);
  float h2 = hash11(fi*3.1+11.0);
  float h3 = hash11(fi*5.3+7.0);
  float speed = 0.10+0.08*h2;
  float t = fract(h1 + uTime*speed*(1.0+uSurge*1.5));
  float len = 13.0*(1.0+uSurge*0.6);
  float y = side*(2.8+t*len);
  float coneR = 0.12+t*1.6;
  float ang = h2*6.2832 + t*7.0*(1.0+uSpin*2.0) + side*uTime*1.5;
  float rad = coneR*sqrt(h3);
  vec3 pos = vec3(cos(ang)*rad, y, sin(ang)*rad);
  pos.x += sin(uTime*0.7+y*0.3)*0.15*t;
  pos.z += cos(uTime*0.6+y*0.25)*0.15*t;
  vec4 vp = uView*vec4(pos,1.0);
  gl_Position = uProj*vp;
  float dist = max(0.1, -vp.z);
  vec3 toP = pos-uCamPos;
  float tP = length(toP);
  vec3 dirP = toP/max(tP,1e-4);
  vec3 toBH = -uCamPos;
  float tBH = dot(toBH, dirP);
  float b = length(toBH-dirP*tBH);
  vVisible = (tP > tBH && b < 2.6) ? 0.0 : 1.0;
  float bright = (0.35+0.65*h3)*(1.0+uSurge*2.0);
  vAlpha = bright*0.20*smoothstep(0.0,0.08,t)*(1.0-smoothstep(0.75,1.0,t));
  vec3 cA = vec3(0.35,0.7,1.0);
  vec3 cB = vec3(0.75,0.5,1.0);
  vec3 cC = vec3(1.0,0.95,0.85);
  vColor = mix(cA,cB,h2);
  vColor = mix(vColor, cC, pow(1.0-t,3.0)*0.35);
  gl_PointSize = clamp((1.5+2.5*h3)*(1.0+uSurge*0.8)*uPixelRatio*clamp(24.0/dist, 0.4, 1.6), 1.0, 10.0);
}
`;

export const JET_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
in float vVisible;
out vec4 fragColor;
void main(){
  if (vVisible < 0.5) discard;
  vec2 c = gl_PointCoord*2.0-1.0;
  float d2 = dot(c,c);
  if (d2 > 1.0) discard;
  float glow = exp(-d2*3.0);
  float core = exp(-d2*14.0);
  fragColor = vec4(vColor*(glow*0.5+core*1.2)*vAlpha, 1.0);
}
`;
