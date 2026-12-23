#include <metal_stdlib>
#include <metal_raytracing>
#define BIOME 4
#define CLOUD_ON 0
#define AURORA 1.3
#define HORIZON float3(.62,.43,.40)
#define WATER_ABS float3(.9,.30,.20)

#ifndef WLV
#define WLV .5
#endif
#ifndef JUNG
#define JUNG .95
#endif
#ifndef CAUSTIC
#define CAUSTIC 0
#endif
#ifndef WGD
#define WGD float3(0)
#define WGN float3(0)
#endif
#ifndef OASIS
#define OASIS float2(99,99)
#endif
#ifndef BIOME
#define BIOME 0
#endif
#ifndef CLOUD_Y
#define CLOUD_Y 6.05
#endif
#ifndef CLOUD_R
#define CLOUD_R 3.0
#endif
#ifndef CLOUD_C
#define CLOUD_C float2(-.4,-.1)
#endif
#ifndef CLOUD_ON
#define CLOUD_ON 1
#endif
#ifndef CLOUD_COVER
#define CLOUD_COVER -.36
#endif
#ifndef WATER_ABS
#define WATER_ABS float3(1.25,.30,.22)
#endif
#ifndef HORIZON
#define HORIZON float3(.62,.41,.29)
#endif
#ifndef FALLX
#define FALLX 99.
#define FALLZ 99.
#endif
#ifndef AURORA
#define AURORA 1.
#endif
#ifndef CAMDAY
#define CAMDAY 1.
#endif
using namespace metal;
using namespace raytracing;

struct Vtx { packed_float3 p; packed_float3 n; packed_float2 a; };
struct Inst { uint vOff; uint iOff; uint mat; float seed; packed_float3 n0; float s0; packed_float3 n1; float s1; packed_float3 n2; float s2; };
struct Light { packed_float3 p; float r; packed_float3 day; float pad; packed_float3 night; float pad2; };
struct Uni {
  float4 camPos, camR, camU, camF; // camF.w = tan(fov/2), camR.w = aspect, camU.w = lens radius, camPos.w = focus
  float4 sunDir;  float4 sunCol;   // w: cos radius
  float4 moonDir; float4 moonCol;
  uint w, h, sample, spp; uint nLights; uint frame; float cloudRot; float pad;
};

enum { TERRAIN=0, WALL, SKIRT, AGATE, RIND, CRYSTAL, WATER, FOAM, NEEDLE, BARK, ROCK, WOOD, ROOF, WINDOW, WALNUT, BRASS, TABLE, CLOTH, LANTERN, GRASS, PLAQUE, STONE, PAINT, EMIT, METAL, LEAF, OAKBARK, BOOK, SKIN, SHELL, SNOW, BRICK, GLASSY };

// ---------- random ----------
struct Rng { uint s; };
inline uint pcg(thread Rng& r){ uint st=r.s; r.s=st*747796405u+2891336453u; uint w=((st>>((st>>28u)+4u))^st)*277803737u; return (w>>22u)^w; }
inline float rnd(thread Rng& r){ return float(pcg(r)>>8)*(1.0/16777216.0); }
inline uint hashu(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }

// ---------- noise ----------
inline float h31(int3 p){ uint h=uint(p.x)*374761393u+uint(p.y)*668265263u+uint(p.z)*2147483647u*3u; h=(h^(h>>13))*1274126177u; h^=h>>16; return float(h&0xffffffu)/16777215.0; }
float vn(float3 p){ float3 i=floor(p), f=p-i; f=f*f*f*(f*(f*6-15)+10); int3 q=int3(i);
  float a=mix(mix(mix(h31(q),h31(q+int3(1,0,0)),f.x),mix(h31(q+int3(0,1,0)),h31(q+int3(1,1,0)),f.x),f.y),
              mix(mix(h31(q+int3(0,0,1)),h31(q+int3(1,0,1)),f.x),mix(h31(q+int3(0,1,1)),h31(q+int3(1,1,1)),f.x),f.y),f.z);
  return a; }
float fbm(float3 p,int o){ float s=0,a=.5; for(int i=0;i<o;i++){ s+=a*vn(p); p=float3(p.y*1.7+p.z*1.1+3.1, p.z*1.7-p.x*1.1+7.7, p.x*1.7+p.y*0.6-2.3); a*=.5; } return s/(1-pow(.5,float(o))); }
float ridge(float3 p){ float s=0,a=.5; for(int i=0;i<4;i++){ s+=a*(1-abs(vn(p)*2-1)); p=float3(p.y*1.7+p.z*1.1+3.1,p.z*1.7-p.x*1.1+7.7,p.x*1.7+p.y*.6-2.3); a*=.5; } return s; }
float3 crag(float3 p,float3 n,float amt){ float3 k=float3(3.6,1.9,3.6); float e=.02; float b=ridge(p*k); float3 g=float3(ridge((p+float3(e,0,0))*k)-b,ridge((p+float3(0,e,0))*k)-b,ridge((p+float3(0,0,e))*k)-b)/e; g-=n*dot(g,n); return normalize(n-g*amt); }
float3 bump(float3 p,float3 n,float f,float amt,int o){ float e=.35/f; float b=fbm(p*f,o); float3 g=float3(fbm((p+float3(e,0,0))*f,o)-b, fbm((p+float3(0,e,0))*f,o)-b, fbm((p+float3(0,0,e))*f,o)-b)/e;
  g-=n*dot(g,n); return normalize(n-g*amt/f); }

// ---------- sampling ----------
void basis(float3 n, thread float3& t, thread float3& b){ float s=n.z>=0?1:-1; float a=-1/(s+n.z); float c=n.x*n.y*a; t=float3(1+s*n.x*n.x*a,s*c,-s*n.x); b=float3(c,s+n.y*n.y*a,-n.y); }
float3 cosDir(float3 n, thread Rng& r){ float u=rnd(r), v=6.2831853*rnd(r); float q=sqrt(u); float3 t,b; basis(n,t,b); return normalize(t*q*cos(v)+b*q*sin(v)+n*sqrt(max(0.,1-u))); }
float3 coneDir(float3 d,float cm, thread Rng& r){ float z=1-rnd(r)*(1-cm); float s=sqrt(max(0.,1-z*z)); float v=6.2831853*rnd(r); float3 t,b; basis(d,t,b); return normalize(t*s*cos(v)+b*s*sin(v)+d*z); }
float3 ggxH(float3 n,float a, thread Rng& r){ float u=rnd(r), v=6.2831853*rnd(r); float c=sqrt((1-u)/(1+(a*a-1)*u)); float s=sqrt(max(0.,1-c*c)); float3 t,b; basis(n,t,b); return normalize(t*s*cos(v)+b*s*sin(v)+n*c); }
float ggxD(float nh,float a){ float a2=a*a; float d=nh*nh*(a2-1)+1; return a2/(3.14159265*d*d); }
float smithV(float nl,float nv,float a){ float k=a*.5; return 1/(4*(nl*(1-k)+k)*(nv*(1-k)+k)); }

// ---------- environment (gallery) : group day, night ----------
void envL(float3 d, thread float3& D, thread float3& N){
  float up=d.y;
  float g=smoothstep(-.25,.9,up);
  D=mix(float3(.115,.085,.062),float3(.23,.30,.42),g);
  // huge soft overhead scrim, warm horizon behind the key
  D+=float3(1.0,1.02,1.08)*1.25*smoothstep(.62,.95,up);
  float3 k=normalize(float3(-.85,.32,.55)); D+=float3(1.0,.60,.30)*1.1*pow(max(0.,dot(d,k)),6.);
  float3 k2=normalize(float3(.8,.25,-.7)); D+=float3(.35,.48,.75)*.8*pow(max(0.,dot(d,k2)),5.);
  N=mix(float3(.0075,.009,.016),float3(.022,.034,.075),g);
  N+=float3(.10,.17,.38)*.55*smoothstep(.60,.97,up);
  N+=float3(.10,.16,.36)*.5*pow(max(0.,dot(d,normalize(float3(.7,.3,-.8)))),5.);
}
// what the camera sees directly behind the model: a warm horizon by day, stars and a faint aurora by night
void backdrop(float3 d, thread float3& D, thread float3& N){
  float y=d.y; float v=exp(-pow((y+.045)/.115,2.)); float up=smoothstep(-.05,.35,y);
  D=mix(float3(.045,.052,.068),HORIZON,v)+float3(.03,.07,.13)*up;
  N=mix(float3(.0030,.0042,.0085),float3(.016,.026,.060),v)+float3(.002,.004,.010)*up;
  if(y>-.03){ float vis=smoothstep(-.03,.05,y); float an=atan2(d.x,d.z);
    float2 g=float2(an*150,asin(y)*150); float2 c=floor(g); float hh=h31(int3(int(c.x),int(c.y),7)); if(hh>.86){ float2 o=float2(h31(int3(int(c.x),int(c.y),8)),h31(int3(int(c.x),int(c.y),9)))*.7+.15; float r=length((g-c)-o); float b=pow(h31(int3(int(c.x),int(c.y),10)),5.)*1.3+.10; N+=mix(float3(.7,.8,1.),float3(1.,.85,.7),h31(int3(int(c.x),int(c.y),11)))*b*vis*exp(-r*r*260)*1.6; }
    float3 q=float3(d.x,0,d.z)*3.2; float w=vn(q*1.3)*1.0+vn(q*3.1)*.35; float base=.012+.055*w; float rayz=.45+.55*vn(float3(d.x*46,y*2,d.z*46)); float cur=smoothstep(base-.015,base+.02,y)*exp(-max(0.,y-base)*13.); cur*=smoothstep(.25,.6,vn(q*1.7+9));
    N+=mix(float3(.05,.42,.22),float3(.30,.10,.50),smoothstep(0.,.14,y-base))*cur*rayz*.21*vis*AURORA; }
}

struct Surf { float3 alb; float rough; float metal; float3 n; float trans; float3 emD; float3 emN; float coat; };

float3 rockCol(float3 p, float seed){
  float s=fbm(p*float3(.9,5.5,.9)+seed,4); float g=fbm(p*9+seed*3,3); float c=fbm(p*1.3+11,3);
  float3 a=mix(float3(.085,.085,.092),float3(.265,.258,.255),smoothstep(.3,.7,s));
  a=mix(a,float3(.235,.175,.125),smoothstep(.52,.74,c)*.55);
  float cr=fbm(p*float3(7,2.2,7)+seed,5), cr2=abs(fbm(p*float3(3.1,1.6,3.1)+seed+4,5)*2-1); a*=mix(.40,1.12,smoothstep(.32,.58,cr))*mix(.55,1.,smoothstep(0.,.07,cr2));
  float li=smoothstep(.62,.75,fbm(p*4.2+31,4)); a=mix(a,float3(.30,.31,.25),li*.35);
  return a*(.5+1.0*g);
}
float3 walnut(float3 p, float3 axisScale){
  float3 q=p*axisScale; float w=fbm(q*.8,3); float r=q.y*3.2+w*7; float ring=.5+.5*sin(r*6.2831853*.55);
  float pore=smoothstep(.62,.8,vn(p*axisScale*float3(3,38,38)));
  float3 c=mix(float3(.052,.024,.012),float3(.155,.078,.038),ring*.7+.3*fbm(q*float3(1,9,9),3));
  return c*(1-.45*pore);
}

Surf shade(uint mat, float3 p, float3 n, float2 a, float seed, float3 V, texture2d<float> plaque, float dist, float3 tint){
  Surf s; s.alb=float3(.5); s.rough=.6; s.metal=0; s.n=n; s.trans=0; s.emD=0; s.emN=0; s.coat=0;
  switch(mat){
  case TERRAIN: case ROCK: {
    float3 bn=bump(p,n,mat==ROCK?14.:9.,mat==ROCK?.35:.55,5); if(mat==TERRAIN) bn=crag(p,bn,.22*(1-smoothstep(.70,.88,n.y)));
    float n1=fbm(p*1.7,4), n2=fbm(p*7.3+5,4), n3=vn(p*42);
    float slope=n.y; float hgt=p.y+(n1-.5)*1.7+(n2-.5)*.7;
    float3 rock=rockCol(p,mat==ROCK?seed*9:0);
    float3 dirt=mix(float3(.11,.075,.045),float3(.22,.16,.10),n2)*(.7+.6*n3);
    float3 gr=mix(float3(.052,.085,.020),float3(.16,.17,.045),smoothstep(.3,.7,n1*.6+n2*.4));
    gr=mix(gr,float3(.24,.17,.06),smoothstep(.55,.75,fbm(p*2.9+20,3))*.6)*(.55+.9*n3);
    float grassy=smoothstep(.70,.86,slope+(n2-.5)*.25)*(1-smoothstep(3.0,4.6,hgt));
    if(mat==ROCK) grassy=smoothstep(.72,.95,bn.y+(n2-.5)*.7)*.75*(1-smoothstep(3.0,4.6,hgt));
    float3 c=mix(rock,dirt,smoothstep(.60,.8,slope+(n2-.5)*.3)*.7);
    c=mix(c,gr,grassy);
    if(BIOME==2){ // red desert: banded sandstone and rippled sand
      float b=fbm(float3(p.x*.25,p.y*2.6+n1*.5,p.z*.25),5); float3 rs=mix(float3(.30,.085,.040),float3(.58,.255,.120),smoothstep(.30,.62,b)); rs=mix(rs,float3(.70,.47,.30),smoothstep(.60,.70,b)*.8); rs=mix(rs,float3(.17,.050,.032),smoothstep(.40,.34,b)*.55);
      float str=fbm(p*float3(6,1.3,6)+seed*9,4); rs*=mix(.55,1.12,smoothstep(.3,.6,str))*(.72+.5*n2);
      float rip=.5+.5*sin((p.x*.8+p.z*1.0)*26+n1*22); float3 sa=mix(float3(.50,.255,.120),float3(.66,.39,.21),n1)*(.86+.12*rip)*(.85+.25*n3);
      float f=smoothstep(.74,.92,slope+(n2-.5)*.16)*(mat==ROCK?.0:1.); c=mix(rs,sa,f); float ga=smoothstep(.95,.60,length(p.xz-OASIS)/3.2+(n2-.5)*.6)*f; c=mix(c,gr*1.1,ga*(mat==ROCK?0.:1.)); }
    if(BIOME==1){ float3 sa=mix(float3(.62,.50,.33),float3(.80,.70,.52),n2)*(.8+.3*n3); float jung=smoothstep(JUNG,JUNG+.4,p.y+(n1-.5)*.5)*smoothstep(.55,.75,slope); float3 lush=mix(float3(.035,.085,.018),float3(.13,.20,.035),n2)*(.6+.8*n3); c=mix(rock*float3(1.0,.95,.85),sa,smoothstep(.6,.8,slope)); c=mix(c,lush,jung); }
    if(BIOME==3){ float3 lf=mix(float3(.32,.12,.022),float3(.52,.30,.05),vn(p*31)); lf=mix(lf,float3(.30,.05,.02),step(.7,vn(p*27+7))); c=mix(c,lf*(.6+.6*n3),smoothstep(.45,.62,fbm(p*2.1+3,4))*smoothstep(.65,.85,slope)*.85); }
    // shoreline: wet sand & pebbles
    float sh=1-smoothstep(.0,.16,p.y-WLV+(n2-.5)*.12); 
    float3 sand=mix(float3(.25,.215,.16),float3(.42,.37,.29),n2)*(.6+.7*n3);
    if(mat==TERRAIN) c=mix(c,sand,sh*smoothstep(.55,.8,slope));
    float wet=1-smoothstep(.0,.07,p.y-WLV); c*=mix(1.,BIOME==1?.8:.52,wet); if(BIOME==1&&mat==TERRAIN) c=mix(c,mix(float3(.60,.52,.38),float3(.78,.70,.54),n2),wet*smoothstep(.55,.8,slope)*.8);
    s.rough=mix(.82,.35,wet*step(WLV,p.y+.05));
    // snow
    float sn=smoothstep(3.9,5.6,hgt+(slope-.5)*1.8)*smoothstep(.30,.47,bn.y*.2+slope*.8+(n1-.5)*.25);
    sn=max(sn, smoothstep(7.2,8.2,hgt)*smoothstep(.28,.45,slope)); if(BIOME==4) sn=smoothstep(.42,.62,slope+(n2-.5)*.22); if(BIOME>0&&BIOME<4) sn=0;
    c=mix(c,float3(.86,.885,.92),sn); s.rough=mix(s.rough,.55,sn);
    s.n=normalize(mix(bn,n,sn*.75)); s.alb=c; break; }
  case WALL: {
    float3 c=rockCol(p,3.); float layers=fbm(float3(p.x*.35,p.y*3.4,p.z*.35)+40,4);
    c=mix(c,c*float3(1.25,1.0,.80),smoothstep(.45,.7,layers)); c*=mix(.55,1.15,smoothstep(.25,.6,fbm(p*3.1,4)));
    float n2=fbm(p*7.3+5,4);
    float moss=smoothstep(.55,.8,n.y+(n2-.5)*.8)*(1-smoothstep(3.2,4.6,p.y)); c=mix(c,float3(.075,.10,.03),moss*.8);
    float sn=smoothstep(4.6,5.6,p.y+n2)*smoothstep(.30,.55,n.y+(n2-.5)*.3); if(BIOME==4) sn=smoothstep(.22,.42,n.y+(n2-.5)*.3); else if(BIOME>0) sn=0; if(BIOME==2){ float b=fbm(float3(p.x*.25,p.y*2.6,p.z*.25),5); c=mix(float3(.30,.085,.040),float3(.60,.27,.13),smoothstep(.30,.62,b))*(.55+.7*n2); moss=0; } c=mix(c,float3(.86,.885,.92),sn);
    float wet=1-smoothstep(.55,.95,p.y+(n2-.5)*.3); c*=mix(1.,.5,wet);
    s.rough=mix(.8,.35,wet); s.n=crag(p*float3(1,1.8,1),bump(p,n,8.,.5,4),.16); s.alb=c; break; }
  case SKIRT: {
    float d=a.x; float n1=fbm(p*float3(2.2,6,2.2),4), n3=vn(p*38), n4=vn(p*13+9);
    float3 soil=mix(float3(.085,.052,.030),float3(.17,.108,.062),n1)*(.6+.8*n3);
    float3 sub=mix(float3(.13,.085,.05),float3(.23,.16,.10),fbm(p*float3(.8,9,.8),3))*(.7+.5*n3);
    float3 rk=rockCol(p*float3(.7,3.2,.7),7.);
    float3 c=mix(soil,sub,smoothstep(.22,.40,d+(n1-.5)*.35)); c=mix(c,rk,smoothstep(.75,1.1,d+(n1-.5)*.9)); if(BIOME==2){ float b=fbm(float3(p.x*.3,p.y*4.,p.z*.3),4); c=mix(float3(.33,.11,.05),float3(.62,.33,.17),smoothstep(.3,.65,b))*(.65+.6*n1); } if(BIOME==1){ c=mix(float3(.50,.39,.25),float3(.70,.58,.41),n1)*(.7+.5*n3); c=mix(c,mix(float3(.26,.20,.15),float3(.46,.38,.29),fbm(p*float3(.8,9,.8),3))*(.7+.5*n3),smoothstep(.55,.85,d+(n1-.5)*.8)); c=mix(c,rk*1.2,smoothstep(1.35,1.8,d+(n1-.5)*1.2)); }
    float3 cp=p*9+fbm(p*3,2)*.6; float3 ci=floor(cp); float best=9; float idp=0; for(int k=0;k<8;k++){ float3 cc=ci+float3(k&1,(k>>1)&1,k>>2)-step(cp-ci,.5); int3 iq=int3(cc); if(h31(iq+40)<.66) continue; float3 o=float3(h31(iq),h31(iq+17),h31(iq+31))*.5+.25; float r=.13+.24*h31(iq+77); float dd=length((cp-cc-o)*float3(1,1.5,1))/r; if(dd<best){best=dd;idp=h31(iq+5);} }
    float peb=smoothstep(1.05,.9,best)*step(.12,d); c=mix(c,mix(float3(.13,.12,.115),float3(.33,.28,.23),idp)*(.55+.6*n3)*(1.05-.45*best),peb);
    if(d<(BIOME==4?.11:.05)) c=BIOME==4?float3(.84,.87,.92):(BIOME==2||BIOME==1?c:float3(.06,.085,.025)*(.5+n3));
    s.alb=c; s.rough=.85; s.n=bump(p,n,16.,.5,3); break; }
  case AGATE: {
    float w=a.x+(fbm(p*2.2,3)-.5)*.16; float b=sin(w*46)*.5+.5; float b2=sin(w*121+2)*.5+.5; float t=clamp(w,0.,1.);
    float3 outer=float3(.13,.062,.036), mid=float3(.66,.36,.17), wht=float3(.84,.74,.66), vio=float3(.30,.10,.52);
    float3 c=t<.3?mix(outer,mid,t/.3):(t<.65?mix(mid,wht,(t-.3)/.35):mix(wht,vio,(t-.65)/.35));
    c*=mix(.55,1.12,b*.65+b2*.35); s.alb=clamp(c,0.,.9); s.rough=.09; s.coat=1; s.n=n; break; }
  case RIND: { float g=fbm(p*11,3); s.alb=mix(float3(.06,.018,.13),float3(.38,.20,.60),g*g*1.4); s.rough=.22; s.n=bump(p,n,20.,1.4,2);
    s.emN=float3(.30,.07,.75)*.012; break; }
  case FOAM: { s.alb=float3(.70,.77,.82); s.rough=.25; s.trans=.5; break; }
  case NEEDLE: {
    float t=vn(float3(seed*77,3,1)); float3 c;
    if(seed>1) c=mix(float3(.42,.20,.025),float3(.56,.40,.07),t); else c=mix(float3(.032,.075,.030),float3(.085,.135,.042),t);
    c*=.65+.75*a.x; 
    float sn=smoothstep(3.6,4.8,p.y+(vn(p*9)-.5)+(BIOME==4?3.:0.))*smoothstep(.1,.6,abs(n.y))*.85*((BIOME==0||BIOME==4)?1.:0.); c=mix(c,float3(.84,.87,.9),sn);
    s.alb=c; s.rough=.5; s.trans=.35; break; }
  case BARK: { s.alb=float3(.12,.075,.048)*(.5+fbm(p*30,3)); s.rough=.9; break; }
  case GRASS: { float t=fract(seed*7.31); float3 c=mix(float3(.09,.14,.025),float3(.30,.25,.07),t*t); c*=.35+.9*a.x;
    if(seed>1 && a.x>.93) c=fract(seed*3.7)<.5?float3(.75,.62,.12):(fract(seed*9.1)<.5?float3(.80,.78,.82):float3(.42,.18,.62));
    s.alb=c; s.rough=.6; s.trans=.45; break; }
  case WOOD: { float g=fbm(p*float3(22,60,22),3); s.alb=mix(float3(.115,.062,.030),float3(.30,.175,.092),g)*(seed>0.?seed:1.); s.rough=.62; s.n=bump(p,n,40.,.3,2); break; }
  case ROOF: { float g=vn(p*34); s.alb=mix(float3(.065,.050,.045),float3(.16,.115,.09),g); s.rough=.75; if(BIOME==4&&n.y>.3){ s.alb=float3(.85,.88,.92); } break; }
  case STONE: { float g=fbm(p*24,3); s.alb=mix(float3(.14),float3(.42,.40,.37),g); s.rough=.85; s.n=bump(p,n,26.,.8,2); break; }
  case WINDOW: { s.alb=float3(.3,.2,.1); s.rough=.2; s.emD=float3(1.,.52,.18)*1.6; s.emN=float3(1.,.50,.16)*9; break; }
  case LANTERN: { s.alb=float3(.8); s.emD=float3(1.,.6,.25)*6; s.emN=float3(1.,.58,.22)*26; break; }
  case WALNUT: { float an=atan2(p.z,p.x); s.alb=walnut(float3(an*3.,p.y*1.1+length(p.xz)*.5,length(p.xz)*.6),float3(1,1,1)); s.rough=.24; s.coat=1; break; }
  case BRASS: { s.metal=1; s.alb=float3(.86,.62,.30); s.rough=.20+.12*fbm(p*float3(3,40,3),3); break; }
  case PLAQUE: { constexpr sampler sm(filter::linear,address::clamp_to_edge); float t=plaque.sample(sm,a).r; s.metal=1-t*.9; s.alb=mix(float3(.88,.65,.33),float3(.025,.015,.01),t); s.rough=mix(.48,.7,t); break; }
  case PAINT: { s.alb=tint*(.82+.36*fbm(p*18,3)); s.rough=seed; if(seed>=2){ s.emN=tint*(seed-2)*(.5+.9*vn(p*9)); s.rough=.5; } break; }
  case EMIT: { s.alb=float3(.3); s.emN=tint*seed; s.emD=s.emN*.18; break; }
  case METAL: { float w=fbm(p*float3(5,5,5),4), sc=vn(p*float3(60,9,60)); s.metal=1; float pat=smoothstep(.50,.72,w); s.alb=tint*mix(1.,.55,pat)*(.85+.2*sc); s.alb=mix(s.alb,float3(.10,.19,.15),pat*.14); s.rough=seed+.28*pat+.06*sc; break; }
  case LEAF: { float t=vn(float3(seed*77,3,1)); s.alb=tint*(.55+.8*t)*(.7+.5*a.x); s.rough=.5; s.trans=.45; break; }
  case OAKBARK: { float f=ridge(p*float3(3.4,.85,3.4)); float c=smoothstep(.45,.85,f); s.alb=mix(float3(.045,.030,.022),float3(.225,.160,.115),c)*(.6+.8*fbm(p*17,3)); float mo=smoothstep(.55,.72,fbm(p*1.6+9,4)+n.y*.22); s.alb=mix(s.alb,float3(.070,.105,.022)*(.6+.8*vn(p*40)),mo*.8); s.rough=.88; s.n=crag(p*float3(1,.45,1),bump(p,n,16.,.4,3),.20); break; }
  case BOOK: { s.alb=tint*(.7+.5*vn(p*30)); s.rough=.55; if(a.x>.5) s.alb=float3(.62,.54,.40)*(.6+.5*vn(p*float3(9,160,9))); else if(a.y>.30&&a.y<.36){ s.alb=float3(.80,.58,.22); s.metal=.9; s.rough=.3; } break; }
  case SKIN: { float3 q=p*tint.x; float3 ci=floor(q); float d1=9,d2=9; for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){ float3 c=ci+float3(i,j,k); int3 iq=int3(c); float dd=length(c+float3(h31(iq),h31(iq+17),h31(iq+31))-q); if(dd<d1){d2=d1;d1=dd;} else if(dd<d2) d2=dd; }
    float e=smoothstep(.03,.22,d2-d1); float3 c=mix(float3(.055,.075,.050),float3(.26,.33,.19),smoothstep(.3,.7,fbm(p*1.6,4))); c=mix(float3(.42,.40,.26)*.8,c,e); s.alb=c*(.75+.5*vn(p*22)); s.rough=.42; break; }
  case SHELL: { float g=ridge(p*2.3); float al=smoothstep(.40,.7,fbm(p*1.8+4,4)); float3 c=mix(float3(.085,.055,.030),float3(.34,.22,.10),smoothstep(.45,.9,g)); c=mix(c,float3(.055,.10,.045),al*.7); s.alb=c*mix(.35,1.,a.x)*(.7+.6*vn(p*19)); s.rough=.38; s.n=bump(p,n,7.,.45,4); break; }
  case SNOW: { s.alb=float3(.86,.885,.92); s.rough=.55; s.n=bump(p,n,10.,.16,3); break; }
  case BRICK: { float3 q=float3(a.x,a.y,0); float row=floor(q.y); float2 f=float2(fract(q.x+.5*fmod(row,2.)),fract(q.y)); float id=h31(int3(int(floor(q.x+.5*fmod(row,2.))),int(row),3)); float m=min(min(f.x,1-f.x)*2.2,min(f.y,1-f.y)); float e=smoothstep(.03,.10,m); s.alb=mix(float3(.16,.15,.14),tint*(.6+.7*id),e)*(.75+.5*fbm(p*14,3)); s.rough=mix(.85,.42,e*tint.z); break; }
  case CLOTH: { s.alb=seed>1.5?float3(.60,.40,.29):(seed>.5?float3(.62,.075,.045):float3(.05,.06,.10)); s.rough=.8; break; }
  case TABLE: { s.alb=float3(.030,.027,.026)*(.8+.4*fbm(p*float3(.6,1,.6),3)); s.rough=.30+.06*fbm(p*2.,2); break; }
  }
  return s;
}

// ---------- cloud wreath ----------
float cloudD(float3 p, constant Uni& u, texture3d<float> nt){
  constexpr sampler sm(filter::linear,address::repeat);
  float cy=CLOUD_Y; float2 q=p.xz-CLOUD_C; float r=length(q); float an=atan2(q.y,q.x);
  float cr=CLOUD_R+.35*sin(an*2+u.cloudRot);
  float2 e=float2((r-cr)/1.55,(p.y-cy-.18*sin(an*3-u.cloudRot))/.62); float m=1-dot(e,e); if(m<=0) return 0;
  float ca=cos(u.cloudRot), sa=sin(u.cloudRot); float3 w=float3(ca*q.x-sa*q.y,p.y,sa*q.x+ca*q.y);
  float cover=nt.sample(sm,w*.085+.3).r; 
  float n=nt.sample(sm,w*.17).r*.6+nt.sample(sm,w*.41).r*.27+nt.sample(sm,w*.95).r*.13;
  float d=m*.62+(n-.5)*3.1+(cover-.5)*1.7+CLOUD_COVER; return clamp(d*1.9,0.,1.)*smoothstep(0.,.40,m);
}
bool cloudRange(float3 o,float3 d,thread float& t0,thread float& t1){ // cylinder slab
  if(!CLOUD_ON) return false; float y0=CLOUD_Y-.85,y1=CLOUD_Y+.9; float a=(y0-o.y)/d.y,b=(y1-o.y)/d.y; t0=max(t0,min(a,b)); t1=min(t1,max(a,b)); if(t0>=t1) return false;
  float2 q=o.xz-CLOUD_C; float A=dot(d.xz,d.xz),B=dot(q,d.xz),C=dot(q,q)-(CLOUD_R+1.95)*(CLOUD_R+1.95); float D=B*B-A*C; if(D<=0) return false; D=sqrt(D); t0=max(t0,(-B-D)/A); t1=min(t1,(-B+D)/A); return t0<t1; }
constant float SIG=7.0;

typedef intersector<triangle_data, instancing> Isect;
struct Scene { instance_acceleration_structure as; device const Vtx* v; device const uint* ix; device const Inst* in; device const Light* li; texture2d<float> plaque; texture3d<float> nt; };

float3 shadow(float3 o,float3 d,float tmax, thread Scene& S, constant Uni& u, thread Rng& r){
  float3 T=1; float3 o0=o; float tm=tmax;
  for(int i=0;i<10;i++){
    Isect is; is.assume_geometry_type(geometry_type::triangle); is.force_opacity(forced_opacity::opaque);
    ray ry(o,d,.0008,tm); auto h=is.intersect(ry,S.as);
    if(h.type==intersection_type::none) break;
    uint m=S.in[h.instance_id].mat;
    if(m==CRYSTAL) T*=float3(.80,.62,.90); else if(m==WATER){ T*=float3(.93,.965,.97); if(CAUSTIC>0){ float3 q=o+d*h.distance; if(fabs(d.y)>.2){ float2 w=q.xz*1.5; w+=.55*float2(vn(float3(w*1.3,3)),vn(float3(w*1.3,9))); float c1=1-fabs(vn(float3(w*1.6,1))*2-1), c2=1-fabs(vn(float3(w*1.6+7.3,5))*2-1); T*=.45+3.1*pow(c1*.5+c2*.5,7.); } } } else return 0;
    o=o+d*(h.distance+.0005); tm-=h.distance+.0005; if(i==9) return 0;
  }
  float t0=0,t1=tmax; if(cloudRange(o0,d,t0,t1)){ float t=t0; for(int i=0;i<64;i++){ t-=log(1-rnd(r))/SIG; if(t>=t1) break; T*=1-cloudD(o0+d*t,u,S.nt); if(T.x<.02) return 0; } }
  return T;
}

// direct lighting. returns day & night. f(l)=brdf*cos evaluated by caller through struct
struct Bx { float3 n, V, dif; float3 F0; float a; float trans; bool phase; };
float3 evalB(thread const Bx& b,float3 l){
  if(b.phase){ float g=.35; float c=dot(l,-b.V); return float3(.0795775*(1-g*g)/pow(1+g*g-2*g*c,1.5)); }
  float nl=dot(b.n,l); float3 f=0;
  if(nl>0){ f=b.dif*(1-b.trans)*nl*.3183099; float3 h=normalize(l+b.V); float nh=max(0.,dot(b.n,h)), nv=max(.02,dot(b.n,b.V)); float3 F=b.F0+(1-b.F0)*pow(1-max(0.,dot(h,b.V)),5.); f+=F*(ggxD(nh,b.a)*smithV(nl,nv,b.a)*nl); }
  else f=b.dif*b.trans*(-nl)*.3183099;
  return f;
}
void direct(float3 p,thread const Bx& b,thread Scene& S,constant Uni& u,thread Rng& r,thread float3& D,thread float3& N){
  D=0;N=0;
  { float3 l=coneDir(u.sunDir.xyz,u.sunDir.w,r); float3 f=evalB(b,l); if(max3(f.x,f.y,f.z)>1e-5) D+=f*u.sunCol.xyz*shadow(p,l,60,S,u,r); }
  { float3 l=coneDir(u.moonDir.xyz,u.moonDir.w,r); float3 f=evalB(b,l); if(max3(f.x,f.y,f.z)>1e-5) N+=f*u.moonCol.xyz*shadow(p,l,60,S,u,r); }
  float tot=0; float wsel=0; int sel=-1; float x=rnd(r);
  for(uint i=0;i<u.nLights;i++){ float3 q=float3(S.li[i].p)-p; float d2=dot(q,q)+.02; float w=dot(float3(S.li[i].night),float3(.33))/d2; tot+=w; if(w>0){ float pr=w/tot; if(x<pr){ sel=i; wsel=w; x/=pr; } else x=(x-pr)/(1-pr); } }
  if(sel>=0 && wsel>1e-5){ Light L=S.li[sel]; float3 q=float3(L.p)-p; 
    float z=1-2*rnd(r),ph=6.2831853*rnd(r),sr=sqrt(max(0.,1-z*z)); q+=float3(sr*cos(ph),z,sr*sin(ph))*L.r;
    float d2=dot(q,q); float d=sqrt(d2); float3 l=q/d; float3 f=evalB(b,l); if(max3(f.x,f.y,f.z)>1e-6){ float3 T=f*shadow(p,l,d*.985,S,u,r)*(tot/wsel)/max(d2,L.r*L.r); D+=T*float3(L.day); N+=T*float3(L.night);} }
}
inline float3 clampL(float3 c,float m){ float x=max3(c.x,c.y,c.z); return x>m?c*(m/x):c; }

kernel void trace(uint2 id [[thread_position_in_grid]], constant Uni& u [[buffer(0)]], instance_acceleration_structure as [[buffer(1)]],
  device const Vtx* v [[buffer(2)]], device const uint* ix [[buffer(3)]], device const Inst* in [[buffer(4)]], device const Light* li [[buffer(5)]],
  device float4* accD [[buffer(6)]], device float4* accN [[buffer(7)]], device float4* accA [[buffer(8)]], device float4* accG [[buffer(9)]],
  texture2d<float> plaque [[texture(0)]], texture3d<float> nt [[texture(1)]])
{
  if(id.x>=u.w||id.y>=u.h) return; uint pi=id.y*u.w+id.x;
  Scene S{as,v,ix,in,li,plaque,nt};
  float4 oD=0,oN=0,oA=0,oG=0;
  for(uint sp=0;sp<u.spp;sp++){
    Rng r{hashu(pi*1973u+hashu(u.sample+sp)*9277u+u.frame*26699u)}; pcg(r);
    // tent filter
    float a=rnd(r)*2,b=rnd(r)*2; float jx=a<1?sqrt(a)-1:1-sqrt(2-a), jy=b<1?sqrt(b)-1:1-sqrt(2-b);
    float2 px=((float2(id)+.5+float2(jx,jy)*.85)/float2(u.w,u.h)*2-1)*float2(u.camR.w,-1)*u.camF.w;
    float3 dir=u.camF.xyz+u.camR.xyz*px.x+u.camU.xyz*px.y; float3 fp=u.camPos.xyz+dir*u.camPos.w;
    float lr=sqrt(rnd(r))*u.camU.w, la=6.2831853*rnd(r); float3 o=u.camPos.xyz+u.camR.xyz*lr*cos(la)+u.camU.xyz*lr*sin(la); float3 d=normalize(fp-o);
    float3 T=1,LD=0,LN=0; int med=0; bool spec=true; bool camPath=true; float3 fa=0,fn=0; float fz=0; bool gotG=false, glint=false; int diffB=0; float3 d00=normalize(dir);
    for(int bn=0;bn<18;bn++){
      Isect is; is.assume_geometry_type(geometry_type::triangle); is.force_opacity(forced_opacity::opaque);
      ray ry(o,d,.0006,400); auto h=is.intersect(ry,S.as); bool hit=h.type!=intersection_type::none; float tHit=hit?h.distance:400;
      float cm=bn==0?1e9:(diffB>0?5.:14.);
      if(spec && glint){ for(uint q=0;q<u.nLights;q++){ Light Lq=li[q]; if(Lq.r<.08) continue; float3 oc=float3(Lq.p)-o; float tt=dot(oc,d); if(tt<=0||tt>tHit+Lq.r) continue; float dd=dot(oc,oc)-tt*tt; if(dd<Lq.r*Lq.r){ float k=1/(3.14159*Lq.r*Lq.r); LD+=clampL(T*float3(Lq.day)*k,cm); LN+=clampL(T*float3(Lq.night)*k,cm); } } }
      // cloud
      if(med==0){ float t0=0,t1=tHit; if(cloudRange(o,d,t0,t1)){ float t=t0; bool sc=false; for(int i=0;i<96;i++){ t-=log(1-rnd(r))/SIG; if(t>=t1) break; if(rnd(r)<cloudD(o+d*t,u,nt)){ sc=true; break; } }
        if(sc){ float3 p=o+d*t; T*=.993; Bx bx; bx.phase=true; bx.V=-d; float3 D,N; direct(p,bx,S,u,r,D,N); LD+=clampL(T*D,cm); LN+=clampL(T*N,cm);
          if(!gotG){ gotG=true; fa=.9; fn=float3(0,1,0); fz=t; }
          float g=.35; float q=(1-g*g)/(1-g+2*g*rnd(r)); float c=clamp((1+g*g-q*q)/(2*g),-1.,1.); float s=sqrt(1-c*c),ph=6.2831853*rnd(r); float3 tt,bb; basis(d,tt,bb); d=normalize(tt*s*cos(ph)+bb*s*sin(ph)+d*c); o=p; spec=false; camPath=false; diffB++;
          if(bn>5){ float q2=.9; if(rnd(r)>q2) break; T/=q2; } continue; } } }
      if(!hit){ float3 D,N; if(camPath) backdrop(bn==0?d00:d,D,N); else envL(d,D,N); 
        if(spec && !camPath){ if(dot(d,u.sunDir.xyz)>u.sunDir.w) D+=min(u.sunCol.xyz/(6.2831853*(1-u.sunDir.w)),40.); if(dot(d,u.moonDir.xyz)>u.moonDir.w) N+=min(u.moonCol.xyz/(6.2831853*(1-u.moonDir.w)),12.); }
        LD+=clampL(T*D,cm); LN+=clampL(T*N,cm); if(!gotG){ fa=1; fz=400; fn=-d; gotG=true; } break; }
      Inst I=in[h.instance_id]; uint k=I.iOff+h.primitive_id*3; Vtx A=v[I.vOff+ix[k]],B=v[I.vOff+ix[k+1]],C=v[I.vOff+ix[k+2]];
      float2 bc=h.triangle_barycentric_coord; float w0=1-bc.x-bc.y;
      float3 nl=float3(A.n)*w0+float3(B.n)*bc.x+float3(C.n)*bc.y; float3 gl=cross(float3(B.p)-float3(A.p),float3(C.p)-float3(A.p));
      float3x3 NM=float3x3(float3(I.n0),float3(I.n1),float3(I.n2)); float3 n=normalize(NM*nl), ng=normalize(NM*gl); if(dot(ng,n)<0) ng=-ng;
      float2 au=float2(A.a)*w0+float2(B.a)*bc.x+float2(C.a)*bc.y; float3 p=o+d*tHit;
      if(med==1){ float k=1-exp(-tHit*.16); LD+=clampL(T*k*WGD,cm); LN+=clampL(T*k*WGN,cm); T*=exp(-tHit*WATER_ABS); }
      else if(med==2){ float3 ab=float3(1.25,3.1,.42)*.85; float e=1-exp(-tHit*2.2); LN+=clampL(T*e*float3(.52,.15,1.0)*.10,cm); LD+=clampL(T*e*float3(.42,.11,1.0)*.03,cm); T*=exp(-tHit*ab); }

      if(I.mat==WATER||I.mat==CRYSTAL){
        float3 m=ng; float ior=1.33;
        if(I.mat==WATER){ if(ng.y>.5){ float3 q=float3(p.x,0,p.z); float fr=smoothstep(4.,1.,length(p.xz-float2(FALLX,FALLZ))); m=bump(q,float3(0,1,0),4.,.0045,2); m=bump(q+31,m,15.,.0035+.03*fr,2); if(dot(m,d)*dot(ng,d)<=0) m=ng; } }
        else { ior=1.54; float ro=.03; m=normalize(m+(float3(vn(p*31),vn(p*31+9),vn(p*31+19))-.5)*ro*2); if(dot(m,d)*dot(ng,d)<=0) m=ng; }
        bool ent=dot(d,ng)<0; float3 nn=ent?m:-m; float eta=ent?1/ior:ior; float c=clamp(-dot(d,nn),0.,1.); float s2=eta*eta*(1-c*c); float F=1; float ct=0;
        if(s2<1){ ct=sqrt(1-s2); float rs=(eta*c-ct)/(eta*c+ct), rp=(c-eta*ct)/(c+eta*ct); F=.5*(rs*rs+rp*rp); }
        if(!gotG && (bn>2||F>.5)){ gotG=true; fa=I.mat==WATER?float3(.5):float3(.5,.3,.8); fn=ng; fz=tHit; }
        if(rnd(r)<F){ d=normalize(d+2*c*nn); if(!ent&&s2<1){} } else { d=normalize(eta*d+(eta*c-ct)*nn); med=ent?(I.mat==WATER?1:2):0; }
        o=p+ng*(dot(d,ng)>0?.0007:-.0007); spec=true; glint=I.mat==CRYSTAL; if(bn>0||I.mat==WATER) camPath=false; 
        if(bn>8){ float q=min(.95,max3(T.x,T.y,T.z)); if(rnd(r)>q) break; T/=q; } continue; }

      if(dot(ng,d)>0) { ng=-ng; } if(dot(n,ng)<0) n=-n;
      Surf s=shade(I.mat,p,n,au,I.seed,-d,plaque,tHit,float3(I.s0,I.s1,I.s2)); if(dot(s.n,-d)<.02) s.n=normalize(s.n-d*(dot(s.n,d)+.03)); 
      if(I.mat==TABLE){ // fade the table into the backdrop so there is no hard horizon
        float rr=length(p.xz); float fd=smoothstep(22.,75.,rr); if(rnd(r)<fd){ float3 D,N; backdrop(float3(d.x,min(d.y,-.03),d.z),D,N); if(!camPath){D*=.6;N*=.6;} LD+=clampL(T*D,cm); LN+=clampL(T*N,cm); if(!gotG){gotG=true; fa=s.alb; fn=n; fz=tHit;} break; } }
      if(I.mat==WINDOW||I.mat==LANTERN||I.mat==EMIT){ if(spec||bn==0){ LD+=clampL(T*s.emD,cm); LN+=clampL(T*s.emN,cm);} } else if(any(s.emN>0)){ LN+=clampL(T*s.emN,cm); LD+=clampL(T*s.emN*.25,cm); }
      if(!gotG){ gotG=true; fa=s.alb; fn=s.n; fz=tHit; }
      Bx bx; bx.phase=false; bx.n=s.n; bx.V=-d; bx.dif=s.alb*(1-s.metal); bx.F0=mix(float3(.04),s.alb,s.metal); bx.a=max(.02,s.rough*s.rough); bx.trans=s.trans;
      float3 po=p+ng*.0012; 
      { float3 D,N; direct(po,bx,S,u,r,D,N); LD+=clampL(T*D,cm); LN+=clampL(T*N,cm); }
      // sample
      float nv=max(.001,dot(s.n,-d)); float3 F=bx.F0+(1-bx.F0)*pow(1-nv,5.); float pS=s.metal>.5?1.:clamp(max3(F.x,F.y,F.z)*(1.15-s.rough*.5),.04,.9); if(s.trans>0) pS=.05;
      if(rnd(r)<pS){ float3 hh=ggxH(s.n,bx.a,r); float3 l=reflect(d,hh); if(dot(l,ng)<=0) break; float vh=max(.001,dot(-d,hh)),nlh=max(.0,dot(s.n,l)),nh=max(.001,dot(s.n,hh)); float3 Fh=bx.F0+(1-bx.F0)*pow(1-vh,5.); T*=Fh*(smithV(nlh,nv,bx.a)*4*nlh*vh/nh)/pS; d=l; spec=false; o=po; }
      else { T*=bx.dif/(1-pS); if(rnd(r)<s.trans){ d=cosDir(-s.n,r); o=p-ng*.0012; } else { d=cosDir(s.n,r); if(dot(d,ng)<0) d=reflect(d,ng); o=po; } spec=false; diffB++; }
      camPath=false;
      float q=max3(T.x,T.y,T.z); if(q<.002) break; if(bn>2){ q=min(.95,q); if(rnd(r)>q) break; T/=q; }
    }
    if(any(isnan(LD))||any(isinf(LD))) LD=0; if(any(isnan(LN))||any(isinf(LN))) LN=0;
    float yd=dot(LD,float3(.3,.6,.1)), yn=dot(LN,float3(.3,.6,.1));
    oD+=float4(LD,yd*yd); oN+=float4(LN,yn*yn); oA+=float4(fa,1); oG+=float4(fn,min(fz,100.));
  }
  accD[pi]+=oD; accN[pi]+=oN; accA[pi]+=oA; accG[pi]+=oG;
}

// ---------- edge-aware a-trous denoise (albedo-demodulated, variance guided) ----------
struct DU { uint w,h; float n; uint step; uint first; };
kernel void prep(uint2 id [[thread_position_in_grid]], constant DU& u [[buffer(0)]], device const float4* acc [[buffer(1)]], device const float4* A [[buffer(2)]], device float4* o [[buffer(3)]]){
  if(id.x>=u.w||id.y>=u.h) return; uint i=id.y*u.w+id.x; float3 c=acc[i].xyz/u.n; float m2=acc[i].w/u.n; float y=dot(c,float3(.3,.6,.1)); float var=max(0.,m2-y*y)/u.n;
  float3 al=A[i].xyz/u.n+.03; o[i]=float4(c/al,var/pow(dot(al,float3(.3,.6,.1)),2.)); }
kernel void atrous(uint2 id [[thread_position_in_grid]], constant DU& u [[buffer(0)]], device const float4* src [[buffer(1)]], device const float4* A [[buffer(2)]], device const float4* G [[buffer(3)]], device float4* dst [[buffer(4)]]){
  if(id.x>=u.w||id.y>=u.h) return; uint i=id.y*u.w+id.x; const float K[3]={.375,.25,.0625};
  float4 c=src[i]; float3 L=float3(.3,.6,.1); float y=dot(c.xyz,L); float3 a0=A[i].xyz/u.n; float4 g0=G[i]/u.n;
  float vb=0,wv=0; for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){ int2 q=clamp(int2(id)+int2(k,j),int2(0),int2(u.w-1,u.h-1)); float w=(k==0?2:1)*(j==0?2:1); vb+=w*src[q.y*u.w+q.x].w; wv+=w; } vb/=wv;
  float sl=2.2*sqrt(vb)+1e-4; float4 s=0; float ws=0, wvs=0;
  for(int j=-2;j<=2;j++)for(int k=-2;k<=2;k++){ int2 q=int2(id)+int2(k,j)*int(u.step); if(q.x<0||q.y<0||q.x>=int(u.w)||q.y>=int(u.h)) continue; uint m=q.y*u.w+q.x;
    float4 v=src[m]; float3 a=A[m].xyz/u.n; float4 g=G[m]/u.n; float w=K[abs(j)]*K[abs(k)]; w*=exp(-abs(dot(v.xyz,L)-y)/sl); w*=exp(-dot(a-a0,a-a0)*260.); w*=exp(-dot(g.xyz-g0.xyz,g.xyz-g0.xyz)*7.); w*=exp(-abs(g.w-g0.w)*1.2);
    s.xyz+=v.xyz*w; wvs+=w*w*v.w; ws+=w; }
  dst[i]=float4(s.xyz/ws,wvs/(ws*ws)); }

// ---------- compose ----------
struct CU { uint w,h; float n; float kd,kn,expo; float seed; float pad; };
kernel void combine(uint2 id [[thread_position_in_grid]], constant CU& u [[buffer(0)]], device const float4* D [[buffer(1)]], device const float4* N [[buffer(2)]], device const float4* A [[buffer(3)]], texture2d<float,access::write> o [[texture(0)]], texture2d<float,access::write> br [[texture(1)]]){
  if(id.x>=u.w||id.y>=u.h) return; uint i=id.y*u.w+id.x; float3 al=A[i].xyz/u.n+.03; float3 c=(D[i].xyz*u.kd+N[i].xyz*u.kn)*al*u.expo; o.write(float4(c,1),id); float m=max3(c.x,c.y,c.z); br.write(float4(min(c*smoothstep(.75,2.2,m),9.),1),id); }
float3 aces(float3 v){ // Hill ACES fit
  const float3x3 a=float3x3(float3(.59719,.07600,.02840),float3(.35458,.90834,.13383),float3(.04823,.01566,.83777));
  const float3x3 b=float3x3(float3(1.60475,-.10208,-.00327),float3(-.53108,1.10813,-.07276),float3(-.07367,-.00605,1.07602));
  v=a*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return saturate(b*v); }
kernel void finish(uint2 id [[thread_position_in_grid]], constant CU& u [[buffer(0)]], texture2d<float> c [[texture(0)]], texture2d<float> b1 [[texture(1)]], texture2d<float> b2 [[texture(2)]], device uchar4* out [[buffer(1)]]){
  if(id.x>=u.w||id.y>=u.h) return; float3 v=c.read(id).xyz+b1.read(id).xyz*.10+b2.read(id).xyz*.13;
  float2 q=(float2(id)+.5)/float2(u.w,u.h)-.5; v*=1-.55*dot(q,q)*1.3; v=aces(v*1.35); v=pow(v,1/2.2);
  Rng r{hashu(id.x+id.y*u.w+uint(u.seed)*7919u)}; pcg(r); v+=(rnd(r)+rnd(r)-1)*(1.6/255.); out[id.y*u.w+id.x]=uchar4(uchar3(saturate(v)*255+.5),255); }
