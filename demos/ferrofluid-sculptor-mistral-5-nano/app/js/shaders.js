// FERROFLUID SCULPTOR — GLSL ES 3.00 shader sources.
// All rendering is procedural: no textures, no external assets.

export const VS_FULLSCREEN = `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FS_SCENE = `#version 300 es
precision highp float;
precision highp int;

out vec4 fragColor;

uniform vec2  uRes;
uniform float uTime;
uniform vec3  uCamPos;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform vec3  uCamFwd;
uniform float uTanFov;
uniform int   uMode;
uniform int   uMaterial;
uniform float uField;
uniform float uSharp;
uniform float uSpeed;
uniform float uLev;
uniform float uSurgeT;
uniform float uFlux;
uniform vec3  uAttractor;
uniform float uAttract;
uniform int   uOrbCount;
uniform vec3  uOrbPos[8];
uniform float uOrbPol[8];

const float DISH_R = 1.0;
const float PI2 = 6.2831853;

// ---------------- SDF helpers ----------------

float smin(float a, float b, float k){
  float h = clamp(0.5 + 0.5*(b-a)/k, 0.0, 1.0);
  return mix(b, a, h) - k*h*(1.0-h);
}
float smax(float a, float b, float k){ return -smin(-a, -b, k); }

float sdCapsule(vec3 p, vec3 a, vec3 b, float r){
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa,ba)/max(dot(ba,ba),1e-6), 0.0, 1.0);
  return length(pa - ba*h) - r;
}
float sdTorus(vec3 p, vec2 t){
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}
float sdCylinder(vec3 p, float r, float h){
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x,d.y),0.0) + length(max(d,0.0));
}
float sdRoundCylinder(vec3 p, float r, float h, float rad){
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r-rad, h-rad);
  return min(max(d.x,d.y),0.0) + length(max(d,0.0)) - rad;
}
vec3 palette(float t){
  return vec3(0.5) + vec3(0.5)*cos(PI2*(t + vec3(0.0, 0.33, 0.67)));
}

// ---------------- procedural studio environment ----------------

vec3 softbox(vec3 r, vec3 L, vec2 size, vec3 col, float intensity){
  float d = dot(r, L);
  if(d <= 0.0) return vec3(0.0);
  vec3 up = abs(L.y) > 0.99 ? vec3(1.0,0.0,0.0) : vec3(0.0,1.0,0.0);
  vec3 t = normalize(cross(up, L));
  vec3 b = cross(L, t);
  vec2 uv = vec2(dot(r,t), dot(r,b)) / d;
  float mx = 1.0 - smoothstep(size.x, size.x*1.2, abs(uv.x));
  float my = 1.0 - smoothstep(size.y, size.y*1.3, abs(uv.y));
  return col * intensity * mx * my * smoothstep(0.0, 0.2, d);
}

vec3 env(vec3 r){
  float y = r.y;
  vec3 c = mix(vec3(0.003,0.004,0.007), vec3(0.020,0.026,0.040), clamp(y*0.5+0.5, 0.0, 1.0));
  // broad dim overhead dome so flat liquid reads as a mirror
  c += softbox(r, vec3(0.0,1.0,0.0), vec2(1.5,1.5), vec3(0.45,0.50,0.60), 0.28);
  // sculptural overhead softbox strips
  c += softbox(r, normalize(vec3( 0.12, 1.00,  0.22)), vec2(0.55, 0.10), vec3(1.00,0.97,0.92), 4.0);
  c += softbox(r, normalize(vec3(-0.35, 0.90, -0.50)), vec2(0.40, 0.07), vec3(0.90,0.95,1.00), 2.2);
  // cool-cyan and warm-gold rim strips
  c += softbox(r, normalize(vec3(-0.85, 0.35,  0.30)), vec2(0.30, 0.06), vec3(0.25,0.75,1.00), 2.4);
  c += softbox(r, normalize(vec3( 0.80, 0.30, -0.45)), vec2(0.30, 0.06), vec3(1.00,0.65,0.25), 2.0);
  // induction coil horizon glow beneath the dish
  c += vec3(0.10,0.50,0.80) * exp(-abs(y + 0.06)*22.0) * 0.35;
  // faint floor bounce
  c += vec3(0.02,0.025,0.035) * smoothstep(0.1, -0.6, y);
  return c;
}

// ---------------- magnetic dipole flux overlay ----------------
// Dipole field lines (axis = local Y) are level sets of C = r^3 / rho^2.
// For the nearest line parameter L, the signed offset is
// f = r - L sin^2(theta) = (C - L) sin^2(theta), and |grad f| =
// sqrt(1 + (2 L rho y / r^3)^2), giving a clean distance to the curve.

float dipoleLineGlow(vec3 q, float dL, float sigma){
  float r = length(q);
  float rho = length(q.xz);
  if(r < 1e-3 || rho < 1e-3) return 0.0;
  float sinT = rho / r;
  float C = r / (sinT*sinT);
  float L = floor(C/dL + 0.5) * dL;   // safe: |C-L| is continuous at the switch
  float f = (C - L) * sinT * sinT;
  float g = 2.0*L*rho*q.y/(r*r*r);
  float dist = abs(f) / sqrt(1.0 + g*g);
  float glow = exp(-dist*dist/(sigma*sigma));
  // fade where lines converge on the axis and far from the dipole
  glow *= smoothstep(0.04, 0.12, rho) * smoothstep(1.0, 0.3, r);
  return glow;
}

vec3 fluxOrbLines(vec3 p){
  vec3 g = vec3(0.0);
  for(int i=0;i<8;i++){
    if(i >= uOrbCount) break;
    vec3 oq = p - uOrbPos[i];
    float rr = length(oq);
    vec3 oc = uOrbPol[i] > 0.0 ? vec3(0.3,0.8,1.0) : vec3(1.0,0.6,0.25);
    g += oc * dipoleLineGlow(oq, 0.22, 0.008) * 0.6 * smoothstep(0.8, 0.15, rr);
  }
  return g;
}

vec3 fluxGlow(vec3 p){
  if(uFlux < 0.5) return vec3(0.0);
  vec3 g = vec3(0.0);
  // central dipole at the dish
  vec3 q = p - vec3(0.0, 0.05, 0.0);
  float r = length(q);
  vec3 col = mix(vec3(0.2,0.7,1.0), vec3(1.0,0.7,0.3), 0.5+0.5*sin(uTime*0.7));
  g += col * dipoleLineGlow(q, 0.42, 0.012) * 0.4 * smoothstep(1.0, 0.3, r);
  g += fluxOrbLines(p);
  return g;
}

// ---------------- ferrofluid surface height ----------------

vec2 hexOffset(vec2 p){
  vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s*0.5;
  vec2 b = mod(p - s*0.5, s) - s*0.5;
  return dot(a,a) < dot(b,b) ? a : b;
}

float heightAt(vec2 xz){
  float t = uTime;
  float r = length(xz);
  float theta = atan(xz.y, xz.x);

  // pool base + surface-tension meniscus climbing the dish wall
  float h = 0.022;
  h += 0.012 * (1.0 - smoothstep(0.0, DISH_R, r));
  h += 0.055 * smoothstep(DISH_R*0.82, DISH_R, r);
  // capillary waves
  h += 0.006 * sin(xz.x*17.0 + t*1.6) * sin(xz.y*15.0 - t*1.2);
  h += 0.004 * sin(r*20.0 - t*2.0);
  h += 0.002 * sin(xz.x*31.0 - xz.y*27.0 + t*2.6);

  float amp = 0.0;
  float sharp = mix(2.0, 8.0, uSharp);
  vec2 q = xz;

  if(uMode == 1){
    // spiral vortex: swirl the lattice sampling coordinates
    float ang = 3.2 * uField * r + t * uSpeed * 1.4;
    float c = cos(ang), s = sin(ang);
    q = mat2(c, -s, s, c) * xz;
  }

  // magnetic attractor probe: local spike boost + lean toward the probe
  float ab = 0.0;
  if(uAttract > 0.001){
    vec2 ad = xz - uAttractor.xz;
    ab = exp(-dot(ad,ad)*12.0) * uAttract;
    vec2 pull = normalize(uAttractor.xz - xz + vec2(1e-4, 0.0));
    q -= pull * ab * 0.05;
  }

  vec2 ho = hexOffset(q * 6.0) / 6.0;
  float d = length(ho);
  vec2 cell = q - ho;
  // continuous per-cell pseudo-random (a floored hash would sit on a
  // knife-edge exactly at spike tips and tear the surface)
  float rnd = 0.5 + 0.5*sin(cell.x*41.0 + cell.y*67.0 + 2.0*sin(cell.x*23.0 - cell.y*31.0));

  if(uMode == 0){
    // Rosensweig crown: pulsating central dipole
    float pulse = 0.55 + 0.45*sin(t*uSpeed*2.4 - r*5.0 + rnd*6.2831);
    float radial = exp(-r*r*0.55);
    amp = uField * (0.30 + 0.70*pulse) * (0.22 + 0.78*radial);
    amp += uField * 0.85 * exp(-r*r*7.0) * (0.6 + 0.4*sin(t*uSpeed*3.1));
  } else if(uMode == 1){
    // Spiral vortex: helical arms
    float arm = 0.5 + 0.5*sin(3.0*theta - r*9.0 + t*uSpeed*2.2 + rnd*2.0);
    amp = uField * (0.15 + 0.85*arm);
    h += 0.03 * sin(5.0*theta - r*13.0 + t*uSpeed*3.0) * smoothstep(0.05, 0.8, r);
  } else if(uMode == 2){
    // Crystalline lattice: standing-wave interference grid
    float stand = 0.5 + 0.5*sin(cell.x*15.0 + t*uSpeed) * sin(cell.y*15.0 - t*uSpeed*0.8);
    amp = uField * (0.15 + 0.85*stand*stand);
    sharp += 3.0;
  } else {
    // Zero-G: pool calms while the mass levitates as a blob
    amp = uField * 0.22 * (1.0 - uLev);
  }

  // organic per-cell height variation
  amp *= 0.75 + 0.5*rnd;
  amp += ab * uField * 1.7;

  // floating magnet orbs spike towers beneath them
  for(int i=0;i<8;i++){
    if(i >= uOrbCount) break;
    vec2 od = xz - uOrbPos[i].xz;
    float ob = exp(-dot(od,od)*9.0);
    amp += ob * uField * 0.85 * clamp(1.5 - uOrbPos[i].y, 0.25, 1.0);
  }

  // EM surge: global oscillation + expanding capillary shockwave ring
  float age = t - uSurgeT;
  if(age > 0.0 && age < 5.0){
    float envl = exp(-age*1.2);
    amp += envl * uField * 1.1 * (0.5 + 0.5*sin(t*22.0));
    float ringR = age * 2.3;
    h += 0.028 * sin((r - ringR)*42.0) * exp(-abs(r - ringR)*5.0) * envl;
  }

  amp = min(amp, 2.5);
  float rad = 0.11;
  float x = clamp(1.0 - d/rad, 0.0, 1.0);
  float spike = pow(x, sharp);
  h += spike * amp * 0.20;
  return h;
}

// ---------------- scene SDF ----------------

float sdLiquid(vec3 p){
  float h = heightAt(p.xz);
  // slab: between dish floor and the surface height
  float d = max(p.y - h, -0.018 - p.y);
  // contain within the dish with a rounded surface-tension rim
  float dr = length(p.xz) - (DISH_R - 0.012);
  d = smax(d, dr, 0.025);
  // Zero-G levitating blob with crystalline spikes
  if(uLev > 0.01){
    vec3 c = vec3(0.0, mix(0.12, 0.80, uLev) + 0.05*sin(uTime*1.1), 0.0);
    float R = mix(0.06, 0.34, uLev);
    vec3 dir = normalize(p - c + vec3(1e-5));
    vec3 sq = dir * 12.0;
    float s = sin(sq.x)*sin(sq.y)*sin(sq.z);
    float disp = uField * 0.09 * pow(max(s,0.0), 4.0) * uLev;
    float db = length(p - c) - (R + disp);
    d = smin(d, db, 0.12 * uLev);
  }
  // NB: raw distance — the march loop applies its own safety factor and
  // bisects on overshoot, so AO/normals get the true field value.
  return d;
}

float sdDish(vec3 p){
  float outer = sdRoundCylinder(p - vec3(0.0, 0.02, 0.0), DISH_R + 0.035, 0.085, 0.02);
  float inner = sdCylinder(p - vec3(0.0, 0.14, 0.0), DISH_R, 0.16);
  return max(outer, -inner);
}

vec2 map(vec3 p){
  float d = sdLiquid(p);
  float mat = 0.0;

  // levitating chrome droplets (pinch-off / re-merge via smooth union)
  for(int i=0;i<4;i++){
    float fi = float(i);
    float sp = (uMode == 1) ? 2.2 : 1.0;
    float a = uTime * (0.45 + 0.15*fi) * uSpeed * sp + fi*1.7;
    float rad = 0.5 + 0.18*sin(fi*2.3 + 1.0);
    float yBase = mix(0.20, 0.80, uLev) + 0.07*sin(uTime*1.2 + fi*2.1);
    vec3 dc = vec3(cos(a)*rad, yBase, sin(a)*rad);
    float dr2 = 0.032 + 0.012*sin(fi*3.1 + uTime*0.7);
    d = smin(d, length(p - dc) - dr2, 0.05);
  }

  // liquid-metal bridges stretching from orbs down to the pool
  for(int i=0;i<8;i++){
    if(i >= uOrbCount) break;
    vec3 a = uOrbPos[i];
    float hh = heightAt(a.xz);
    vec3 b = vec3(a.x, hh, a.z);
    float br = 0.02 + 0.008*sin(uTime*3.0 + float(i)*1.7);
    d = smin(d, sdCapsule(p, a, b, br), 0.035);
  }

  // containment dish
  float dd = sdDish(p);
  if(dd < d){ d = dd; mat = 2.0; }

  // electromagnetic induction coils beneath the dish
  float dc1 = sdTorus(p - vec3(0.0,-0.072,0.0), vec2(DISH_R*0.92, 0.011));
  float dc2 = sdTorus(p - vec3(0.0,-0.072,0.0), vec2(DISH_R*0.72, 0.009));
  float dcoil = min(dc1, dc2);
  if(dcoil < d){ d = dcoil; mat = 3.0; }

  // floating magnetic orbs (mat 1 = north, 4 = south)
  for(int i=0;i<8;i++){
    if(i >= uOrbCount) break;
    float dob = length(p - uOrbPos[i]) - 0.05;
    if(dob < d){ d = dob; mat = uOrbPol[i] > 0.0 ? 1.0 : 4.0; }
  }

  return vec2(d, mat);
}

vec3 calcNormal(vec3 p){
  vec2 e = vec2(0.0015, 0.0);
  return normalize(vec3(
    map(p+e.xyy).x - map(p-e.xyy).x,
    map(p+e.yxy).x - map(p-e.yxy).x,
    map(p+e.yyx).x - map(p-e.yyx).x));
}

float calcAO(vec3 p, vec3 N){
  float occ = 0.0;
  float sca = 1.0;
  for(int i=0;i<5;i++){
    float h = 0.01 + 0.06*float(i);
    float d = map(p + N*h).x;
    occ += (h - d) * sca;
    sca *= 0.7;
  }
  return clamp(1.0 - 3.0*occ, 0.0, 1.0);
}

// ---------------- shading ----------------

vec3 shadeLiquid(vec3 p, vec3 N, vec3 V, float ao){
  vec3 R = reflect(-V, N);
  float ndv = max(dot(N, V), 0.0);
  float fres = pow(1.0 - ndv, 5.0);

  vec3 base; float film; vec3 troughGlow; vec3 rimGlow;
  if(uMaterial == 0){      // Obsidian Mercury
    base = vec3(0.020,0.022,0.028); film = 0.0;  troughGlow = vec3(0.0);        rimGlow = vec3(0.0);
  } else if(uMaterial == 1){ // Iridescent Bismuth
    base = vec3(0.32,0.30,0.38);  film = 1.0;  troughGlow = vec3(0.0);        rimGlow = vec3(0.0);
  } else if(uMaterial == 2){ // Molten Gold
    base = vec3(1.0,0.70,0.26);   film = 0.25; troughGlow = vec3(0.0);        rimGlow = vec3(1.0,0.55,0.15);
  } else {                   // Plasma Cobalt
    base = vec3(0.04,0.14,0.45);  film = 0.35; troughGlow = vec3(0.1,0.6,1.0); rimGlow = vec3(0.1,0.4,1.0);
  }

  // thin-film interference: thickness varies across curvature and height
  float thick = 320.0 + 180.0*sin(p.x*9.0 + p.z*7.0 + uTime*0.4) + 120.0*sin(p.y*26.0);
  float phase = thick * (0.4 + 0.6*pow(1.0-ndv, 2.0)) * 0.01 * film;
  vec3 irid = palette(phase + fract(p.y*3.0));
  vec3 F0 = mix(base, irid, film * 0.65);

  vec3 col = env(R) * (F0 + (1.0 - F0) * fres);

  // razor-sharp direct glints from the studio strips
  vec3 L1 = normalize(vec3( 0.12, 1.00,  0.22));
  vec3 L2 = normalize(vec3(-0.85, 0.35,  0.30));
  vec3 L3 = normalize(vec3( 0.80, 0.30, -0.45));
  vec3 H;
  H = normalize(L1+V); col += vec3(1.00,0.97,0.92) * pow(max(dot(N,H),0.0), 600.0) * 6.0;
  H = normalize(L2+V); col += vec3(0.25,0.75,1.00) * pow(max(dot(N,H),0.0), 300.0) * 3.0;
  H = normalize(L3+V); col += vec3(1.00,0.65,0.25) * pow(max(dot(N,H),0.0), 300.0) * 2.5;

  // floating orb point lights
  for(int i=0;i<8;i++){
    if(i >= uOrbCount) break;
    vec3 Lv = uOrbPos[i] - p;
    float dist2 = dot(Lv,Lv);
    vec3 Ln = Lv * inversesqrt(max(dist2,1e-4));
    vec3 Hh = normalize(Ln + V);
    vec3 oc = uOrbPol[i] > 0.0 ? vec3(0.3,0.8,1.0) : vec3(1.0,0.6,0.25);
    col += oc * pow(max(dot(N,Hh),0.0), 80.0) * 1.2 / (1.0 + dist2*6.0);
  }

  col += rimGlow * fres * 0.35;

  // Plasma Cobalt: electric flux luminescence in the troughs
  if(uMaterial == 3){
    float trough = clamp((0.045 - p.y)*10.0, 0.0, 1.0);
    col += troughGlow * trough * 0.5 * (0.7 + 0.3*sin(uTime*2.0 + p.x*8.0));
    col += troughGlow * (1.0 - ao) * 0.35;
  }

  col += fluxGlow(p) * 0.35;
  return col * ao;
}

vec3 shadeDish(vec3 p, vec3 N, vec3 V){
  vec3 R = reflect(-V, N);
  float ang = atan(p.z, p.x);
  float brush = 0.5 + 0.5*sin(ang*220.0 + sin(length(p.xz)*90.0)*2.0);
  vec3 base = vec3(0.30,0.31,0.33) * (0.85 + 0.3*brush);
  vec3 envC = env(normalize(mix(R, N, 0.35)));
  float fres = pow(1.0 - max(dot(N,V),0.0), 5.0);
  vec3 col = envC * (base + (1.0-base)*fres) * 0.9;
  col += vec3(0.4,0.5,0.6) * pow(max(dot(N, normalize(vec3(0.2,1.0,0.3))),0.0), 8.0) * 0.15;
  return col;
}

vec3 shadeOrb(vec3 p, vec3 N, vec3 V, float mat){
  vec3 c = mat > 2.0 ? vec3(1.0,0.55,0.2) : vec3(0.3,0.8,1.0);
  float pulse = 0.8 + 0.2*sin(uTime*3.0 + p.x*10.0);
  vec3 R = reflect(-V, N);
  float fres = pow(1.0 - max(dot(N,V),0.0), 3.0);
  return env(R) * 0.6 + c * (1.6*pulse) + c * fres * 1.2;
}

vec3 shadeCoil(vec3 p){
  float pulse = 0.6 + 0.4*sin(uTime*2.0 + length(p.xz)*8.0);
  return vec3(0.15,0.55,0.9) * pulse * 2.0;
}

// ---------------- main ----------------

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / uRes.y;
  vec3 ro = uCamPos;
  vec3 rd = normalize(uCamFwd + uCamRight*uv.x*uTanFov + uCamUp*uv.y*uTanFov);

  // bounding sphere around the whole sculpture
  vec3 bc = vec3(0.0, 0.4, 0.0);
  float br = 1.5;
  vec3 oc = ro - bc;
  float b = dot(oc, rd);
  float cc = dot(oc,oc) - br*br;
  float hh = b*b - cc;

  vec3 col;
  float mat = -1.0;
  vec3 p = vec3(0.0);

  if(hh < 0.0){
    col = env(rd) * 0.55;
    if(uFlux > 0.5) col += fluxOrbLines(ro + rd*max(-b, 0.0)) * 0.35;
  } else {
    float sq = sqrt(hh);
    float t0 = max(-b - sq, 0.0);
    float t1 = -b + sq;
    float t = t0;
    float tPrev = t0;
    for(int i=0;i<128;i++){
      p = ro + rd*t;
      vec2 m = map(p);
      float eps = 0.0012 + 0.0009*t;
      if(m.x < eps){
        if(m.x < -eps){
          // stepped past the surface into the volume: bisect back to the
          // true crossing so steep spike flanks never tunnel through
          float ta = tPrev, tb = t;
          for(int j=0;j<6;j++){
            float tm = 0.5*(ta+tb);
            if(map(ro + rd*tm).x > 0.0) ta = tm; else tb = tm;
          }
          t = 0.5*(ta+tb);
          p = ro + rd*t;
          mat = map(p).y;
        } else {
          mat = m.y;
        }
        break;
      }
      tPrev = t;
      t += max(m.x*0.5, 0.001);
      if(t > t1) break;
    }
    if(mat < 0.0){
      col = env(rd) * 0.55;
      if(uFlux > 0.5) col += fluxOrbLines(ro + rd*max(-b, 0.0)) * 0.35;
    } else {
      p = ro + rd*t;
      vec3 N = calcNormal(p);
      vec3 V = -rd;
      float ao = calcAO(p, N);
      if(mat < 0.5)       col = shadeLiquid(p, N, V, ao);
      else if(mat < 1.5)  col = shadeOrb(p, N, V, mat);
      else if(mat < 2.5)  col = shadeDish(p, N, V);
      else if(mat < 3.5)  col = shadeCoil(p);
      else                col = shadeOrb(p, N, V, mat);
      col += fluxGlow(p) * 0.35;
    }
  }

  fragColor = vec4(col, 1.0);
}
`;

export const FS_BRIGHT = `#version 300 es
precision highp float;
precision highp sampler2D;

out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold;

void main(){
  // sample the full-res scene with a 4-tap box (downsample to half res)
  vec2 suv = gl_FragCoord.xy * uTexel * 2.0;
  vec3 c = vec3(0.0);
  c += texture(uTex, suv + uTexel*vec2(-1.0,-1.0)).rgb;
  c += texture(uTex, suv + uTexel*vec2( 1.0,-1.0)).rgb;
  c += texture(uTex, suv + uTexel*vec2(-1.0, 1.0)).rgb;
  c += texture(uTex, suv + uTexel*vec2( 1.0, 1.0)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  float k = max(l - uThreshold, 0.0) / max(l, 1e-4);
  fragColor = vec4(c*k, 1.0);
}
`;

export const FS_BLUR = `#version 300 es
precision highp float;
precision highp sampler2D;

out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uDir;

void main(){
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uTex, 0));
  vec3 c = texture(uTex, uv).rgb * 0.227027;
  c += (texture(uTex, uv + uDir*1.3846).rgb + texture(uTex, uv - uDir*1.3846).rgb) * 0.316216;
  c += (texture(uTex, uv + uDir*3.2308).rgb + texture(uTex, uv - uDir*3.2308).rgb) * 0.070270;
  fragColor = vec4(c, 1.0);
}
`;

export const FS_COMPOSITE = `#version 300 es
precision highp float;
precision highp sampler2D;

out vec4 fragColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uRes;
uniform float uTime;
uniform float uBloomStr;

vec3 aces(vec3 x){
  const float a=2.51, b=0.03, c=2.43, d=0.59, e=0.14;
  return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uScene, uv).rgb;
  c += texture(uBloom, uv).rgb * uBloomStr;
  // gallery vignette
  vec2 q = uv - 0.5;
  c *= 1.0 - 0.35*dot(q,q)*1.6;
  c = aces(c);
  c = pow(c, vec3(1.0/2.2));
  // dither to kill banding in the dark gradients
  float n = fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898,78.233)))*43758.5453);
  c += (n - 0.5)/255.0;
  fragColor = vec4(c, 1.0);
}
`;
