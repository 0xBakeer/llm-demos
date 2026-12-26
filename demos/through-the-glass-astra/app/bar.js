"use strict";
const room=target(true), defocused=target(), pub=new Mesh();
function buildBar(){
  const random=seed(572),rail=[.26,.105,.052],brass=[.62,.36,.15],black=[.07,.04,.027];
  pub.box([0,0,-3.4],[14,7,.14],[.19,.075,.045]);
  for(let i=-2;i<3;i++){
    let y=i*.76-.24;
    pub.box([0,y,-2.61],[12,.11,.73],rail);
    pub.box([0,y+.045,-2.23],[12,.014,.025],brass);
    pub.box([0,y-.064,-2.55],[12,.018,.05],[1,.52,.1],right,up,front,1);
    pub.box([0,y+.12,-2.99],[12,.36,.05],[1,.41,.035],right,up,front,2);
    for(let x=-4;x<4;x+=.19+random()*.09){
      if(random()<.18)continue;
      let h=.29+random()*.29,r=.063+random()*.038;
      const color=[[.16,.19,.085],[.35,.105,.024],[.68,.29,.05],[.095,.055,.048],[.06,.17,.13]][random()*5|0];
      let p=[x,y+.055,-2.45-random()*.26];
      pub.loft(p,up,[[0,r],[h*.58,r],[h*.67,r*.86],[h*.71,.033],[h,.032]],color,10,right,front,3);
      pub.tube(add(p,[0,h*.95,0]),add(p,[0,h*1.03,0]),.038,random()<.45?brass:black,10);
      let label=[.82,.59,.34];
      if(random()<.36)label=random()<.5?[.23,.104,.055]:[.5,.04,.014];
      pub.tube(add(p,[0,h*.15,0]),add(p,[0,h*.46,0]),r+.002,label,10);
    }
  }
  for(let i=-3;i<4;i++){
    const x=i*1.66+.22;
    pub.box([x,0,-2.35],[.12,5,.34],black);
    pub.box([x+.04,0,-2.16],[.02,5,.025],brass);
  }
  // Pendant lamps, copper shades and a row of small tungsten bulbs.
  for(const [x,h,z] of [[-1.21,.67,-1.2],[1.34,.83,-1.86],[-2.08,.54,-2.1]]){
    const p=[x,h,z];
    pub.tube(p,[x,3,z],.014,black);
    pub.loft(p,up,[[0,.315],[.025,.32],[.052,.26],[.16,.112],[.26,.071],[.28,.031]],brass,24);
    pub.loft(p,up,[[-.032,0],[-.021,.239],[.008,.315]],[1,.67,.26],20,right,front,1);
    pub.loft(p,up,[[-.139,0],[-.108,.066],[-.045,.075],[0,.05]],[1,.87,.58],14,right,front,1);
  }
  for(let i=-14;i<=14;i++){
    let x=i*.215,y=.41+.28*cos(i*.4);
    pub.tube([x,y,-2],[x,y+.039,-2],.019,[1,.45+random()*.34,.09],8,.022,1);
  }
  // Brass draught tower and handles.
  for(let x of [-1.76,1.12]){
    let z=-1.32;
    pub.tube([x,-.75,z],[x,.49,z],.09,brass,16);
    pub.tube([x-.25,.46,z],[x+.25,.46,z],.078,brass,18);
    for(let i=-1;i<=1;i++){
      const p=[x+i*.178,.46,z+.06];
      pub.tube(p,add(p,[0,-.1,.1]),.033,brass,10);
      pub.tube(p,add(p,[0,.24,.14]),.014,black,10,.037);
    }
  }
  // Ridged amber votive.
  const wax=[-.756,0,-.24];
  pub.loft(wax,up,[[0,.122],[.015,.145],[.265,.145],[.27,.138]],[.78,.26,.02],32,right,front,4);
  pub.loft(wax,up,[[.25,0],[.263,.132],[.27,.14]],[1,.54,.11],32,right,front,1);
  pub.loft(wax,up,[[.262,0],[.28,.022],[.35,.002]],[1,.91,.56],10,right,front,5);
  pub.loft([1.11,0,-.28],up,[[0,.16],[.03,.185],[.65,.18],[.78,.1],[.82,.065],[1.2,.06]],[.12,.071,.016],24,right,front,3);
  pub.upload();
}
const drawPub=program(meshVS+`
void main(){
  P=position;N=normal;C=color;U=info;
  if(info.z==5.)P.x+=sin(time*8.)*.005*smoothstep(.27,.35,P.y);
  gl_Position=project(P);
}`,meshFS+`
void main(){
  vec3 n=normalize(N),v=normalize(eye-P);
  float lighting=.52+.36*n.x+.34*n.y+.22*n.z+.17*sin(P.x*5.);
  float spec=pow(max(0.,dot(n,normalize(vec3(-.69,.2,.73)))),38.);
  vec3 c=C*vec3(1.,.84,.68)*lighting+vec3(1.,.67,.33)*spec*.85;
  if(U.z==1.||U.z==5.)c=C;
  if(U.z==2.)c=C*(1.-U.y*.92);
  if(U.z==3.)c+=C*vec3(1.7,.98,.44)*(1.-abs(n.x))+.21*pow(1.-abs(dot(n,v)),3.);
  if(U.z==4.)c=C*(.52+.26*sin(U.x*155.)+1.3*smoothstep(0.,.32,P.y))+.45*smoothstep(.24,.27,P.y);
  pixel=vec4(c,step(-.7,P.z));
}`);
// Weighted aperture sampling preserves the bright circles of the filament lights.
const blurPub=pass(`
uniform sampler2D scene;
void main(){
  vec2 stepSize=vec2(1./aspect,1.);
  vec4 sum=vec4(0);
  float total=0.;
  vec2 d=vec2(0.,1.);
  for(int i=0;i<80;i++){
    d=mat2(-.73737,.67549,-.67549,-.73737)*d;
    vec4 c=texture(scene,uv+stepSize*d*sqrt((float(i)+.5)/80.)*.021);
    float w=1.+12.*pow(c.g,4.);
    sum+=w*c;total+=w;
  }
  pixel=sum/total;
}`);
// The table is intersected per pixel. Grain follows individual planks, including
// the reflected highlights where the varnish changes roughness.
const wood=`
vec3 table(vec3 p,vec3 r){
  vec2 q=p.xz*mat2(.983,.182,-.182,.983);
  float row=floor(q.y/.338);
  float seam=abs(fract(q.y/.338+.5)-.5);
  q.x+=hash(vec2(row,3.))*95.;
  float rings=noise(q*vec2(2.,11.));
  q.y+=.018*rings+.0035*sin(q.x*5.+row)+.002*noise(q*51.);
  float grain=noise(q*vec2(8.,175.)), fine=noise(q*vec2(49.,505.));
  float pores=smoothstep(.53,.86,noise(q*vec2(66.,390.)));
  float band=sin(850.*q.y+6.*grain+5.*rings);
  float flecks=noise(q*vec2(165.,770.));
  float v=.58+.34*rings+.48*grain+.25*fine+.094*band-.26*pores+.18*flecks;
  v*=.8+.25*hash(vec2(row,6.));
  v*=.4+.6*smoothstep(.001,.014,seam);
  vec3 c=vec3(.39,.166,.061)*v;
  float L=length(p.xz);
  float fall=1.-smoothstep(.0,1.6,L);
  c*=.43+fall*.65;
  float glint=pow(fine*.54+grain*.32+flecks*.43,3.);
  vec3 refl=reflect(r,vec3(0,1,0));
  float lamp=exp(-sq((p.x+.78)*6.))*exp(-abs(p.z+.23)*1.3);
  float key=exp(-sq((p.x-.49)*3.2))*exp(-abs(p.z)*1.8);
  c+=(.28+.335*glint)*vec3(1.,.56,.225)*(lamp*1.28+key*.52);
  c+=vec3(.74,.37,.11)*pow(sat(dot(refl,normalize(vec3(.05,.4,-1)))),36.)*glint;
  float shadow=exp(-sq((p.x+.3*p.z)*5.5)-sq(p.z*1.32))*smoothstep(-.2,.1,p.z);
  c*=1.-.77*shadow;
  c*=.12+.88*smoothstep(.135,.245,L);
  float caustic=sq(sat(1.-abs(p.z-.285)*4.))*exp(-sq((p.x+.065)*4.8));
  c+=vec3(1.,.5,.035)*caustic*(.35+.56*glint+.27*cos(44.*L));
  c+=vec3(.64,.36,.084)*exp(-abs(L-.195)*113.)*(.62+.47*sin(54.*p.x));
  c*=1.-.85*exp(-sq(length((p.xz-vec2(-.756,-.24))*vec2(5.,6.))));
  // A faint old water ring and isolated wet spots.
  c*=1.-.27*exp(-abs(length(p.xz-vec2(.48,.28))-.205)*303.)*flecks;
  vec2 id=floor(p.xz*18.);
  vec2 drop=fract(p.xz*18.)-.18-.62*hash2(id);
  float d=length(drop);
  if(hash(id+16.)>.77&&d<.116){
    c=c*.53+vec3(1.,.79,.48)*pow(sat(-drop.y*8.6),5.);
  }
  return c;
}
`;
const pintPass=pass(wood+`
uniform sampler2D back, matchView;
uniform float reveal, through, imageWidth;
vec3 surroundings(vec2 q){
  vec3 c=texture(back,q).rgb;
  vec4 a=project(vec3(-.756,.29,-.24));
  vec2 b=(q-.5-.5*a.xy/a.w)*vec2(aspect,1.);
  c+=vec3(.69,.31,.06)*exp(-length(b)*9.);
  return c;
}
float line(float x,float w){return exp(-abs(x)/w);}
float strip(float x,float p,float w,float blur){
  return 1.-smoothstep(w,w+blur,abs(x-p));
}
// A pair of cone intersections gives both silhouettes and the visible rim
// ellipses, even as the lens descends to the beer's centre.
vec2 cone(vec3 p,vec3 r,float base,float taper){
  float R=base+taper*p.y;
  float a=dot(r.xz,r.xz)-sq(taper*r.y);
  float b=dot(p.xz,r.xz)-taper*r.y*R;
  float D=b*b-a*(dot(p.xz,p.xz)-R*R);
  if(D<0.)return vec2(-1.);
  return (-b+vec2(-1,1)*sqrt(D))/a;
}
// Gas streams in three layers. Individual bubbles have a dark rim and a
// bright underside, with varying speed due to size.
float gas(vec2 p,float scale){
  vec2 q=p*scale;
  float col=hash(vec2(floor(q.x),scale));
  q.y-=time*(1.9+col*4.4);
  vec2 id=floor(q);
  vec2 local=fract(q)-.5-(hash2(id)-.5)*.64;
  float R=.037+.099*pow(hash(id+2.),2.);
  float d=length(local)/R;
  float bright=pow(hash(id+43.),1.92);
  return bright*((.18-local.y/R*.44)*exp(-1.6*d*d)+.38*line(d-.84,.17)-.11*line(d-1.22,.19));
}
// Coordinates and coverage of spherical water caps in independent size bands.
vec4 drops(vec2 p,float scale,float density){
  vec2 tile=p*scale;
  vec2 id=floor(tile);
  vec2 q=fract(tile)-.5-(hash2(id)-.5)*.59;
  float size=.046+.14*pow(hash(id+7.),2.);
  q.y*=.72+.38*hash(id-3.);
  q/=size;
  float d=length(q);
  float cover=step(1.-density,hash(id+13.))*(1.-smoothstep(.88,1.08,d));
  return vec4(q,cover,size);
}
float foamCells(vec2 p){
  vec2 id=floor(p);
  float m=3.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 k=id+vec2(i,j);
    m=min(m,length(p-k-hash2(k)));
  }
  return m;
}
vec3 head(vec2 coord,float h,float top,float edge){
  float coarse=noise(coord*21.);
  float clump=noise(coord*54.);
  float grain=hash(floor(coord*525.));
  float cell=foamCells(coord*115.);
  float airy=foamCells(coord*248.);
  float occlusion=1.-.24*(1.-smoothstep(.0,.54,cell))-.15*(1.-smoothstep(.06,.6,airy));
  float bubbles=mix(.96,occlusion,.31+.8*clump);
  float light=(.816+.12*coarse+.095*clump+.158*grain)*bubbles;
  light*=1.-edge*.31;
  vec3 c=mix(vec3(.82,.48,.166),vec3(1.,.876,.63),smoothstep(-.012,.045,h))*light;
  c+=vec3(.06,.1,.153)*smoothstep(.015,.083,h);
  c+=vec3(.058,.068,.077)*top;
  return c;
}
vec3 glass(vec3 rayDir,vec2 span,vec3 bg){
  vec3 p=eye+span.x*rayDir,farSide=eye+span.y*rayDir;
  vec2 axis=normalize(eye.xz);
  vec2 across=vec2(axis.y,-axis.x);
  float y=p.y;
  float radius=.179+.074*y;
  float x=dot(p.xz,across)/radius;
  float angle=asin(clamp(x,-1.,1.))+atan(axis.x,axis.y);
  float edge=smoothstep(.72,1.,abs(x));
  vec2 st=vec2(angle*radius,y);
  vec2 center=project(vec3(0,.499,0)).xy/project(vec3(0,.499,0)).w*.5+.5;
  
  float backLip=farSide.y;
  vec3 gold=vec3(1.,.51,.035);
  vec3 c=bg;
  vec3 n=normalize(vec3(p.x,-.075*radius,p.z));
  vec3 reflected=reflect(rayDir,n);
  float bands=noise(vec2(reflected.x*5.,reflected.y*2.));
  vec3 bar=surroundings(.5+vec2(-.37*reflected.x,.45*reflected.y));
  // The foam surface behind the near lip, viewed slightly from above.
  bool top=y>1.;
  float foamLow=.85+.024*noise(st*26.)+.011*noise(st*70.)+.009*noise(st*208.)-.01;
  float foamHigh=.982+.012*noise(st*36.)+.005*noise(st*146.);
  if(top){
    vec3 surface=eye+rayDir*((.988-eye.y)/rayDir.y);
    float d=length(surface.xz);
    c=head(surface.xz,.12,1.,smoothstep(.195,.249,d));
    c=mix(c,bg,smoothstep(.24,.254,d));
    c+=vec3(.88,.7,.5)*line(backLip-.998,.006);
    c+=vec3(.42,.34,.275)*line(backLip-.988,.012);
  }else{
    // Capillary lenses warp both the liquid and the live reflected scene.
    // One large drop runs slowly through a wet channel.
    float fall=.747-.182*smoothstep(.6,8.5,time);
    vec2 drip=vec2(st.x+.073+.0016*sin(40.*st.y),st.y-fall);
    float trail=line(drip.x,.004)*smoothstep(.0,.027,drip.y)*(1.-smoothstep(.0,.159,drip.y));
    vec4 bead=drops(st,15.,.41);
    vec4 smallDrop=drops(st,33.,.53);
    vec4 micro=drops(st,74.,.45);
    if(bead.z<.02)bead=smallDrop;
    if(bead.z<.02)bead=micro;
    vec2 qDrip=drip*vec2(119.,78.);
    if(length(qDrip)<1.)bead=vec4(qDrip,1.,.2);
    bead.z*=1.-.6*trail;
    bead.z*=smoothstep(.06,.17,y)*(1.-smoothstep(.92,.983,y));
    vec2 bend=clamp(bead.xy,vec2(-1),vec2(1))*bead.z;
    vec2 w=st+.009*bend;
    float u=x+bend.x*.09;
    float thickness=sqrt(max(0.,1.-u*u));
    float low=y-.077-.014*x*x+.005*cos(10.*x);
    float path=thickness*smoothstep(-.015,.06,low);
    // Beer-lit core, darker prism bands where light meets the sidewalls.
    float glow=.31+.55*exp(-sq((u+.28)*2.1))+.33*exp(-sq((u-.39)*4.));
    glow*=.76+.24*noise(w*vec2(8.,4.));
    glow+=.26*exp(-sq((y-.18)*4.));
    c=vec3(1.22,.633,.041)*glow*vec3(1.,.97,.83)+vec3(.209,.037,.002);
    c*=vec3(.97,.79+.18*path,.55+.33*path);
    c*=1.-.45*smoothstep(.57,.98,abs(u));
    c+=vec3(.32,.24,.055)*line(abs(u)-.77,.061);
    c*=1.-.48*strip(abs(u),.883,.016,.045);
    c+=gold*.8*strip(abs(u),.941,.008,.021);
    c+=bar*vec3(.35,.25,.081)*(.44+.37*edge);
    c+=gold*.58*exp(-sq((low-.031)*37.));
    c+=vec3(.99,.88,.47)*(gas(w,29.)+gas(w+.7,48.)*.86+gas(w,91.)*.63);
    // Nucleation trails.
    for(int i=0;i<8;i++){
      float k=float(i);
      float sx=(hash(vec2(k,11.))-.5)*.48;
      float v=w.y*35.-time*(3.+k*.52);
      float dx=(w.x-sx)*80.+sin(w.y*26.+k)*.24;
      vec2 q=vec2(dx,fract(v)-.5)+(hash2(vec2(floor(v),k))-.5)*.6;
      c+=vec3(1,.87,.58)*.54*exp(-dot(q,q)*60.);
    }
    float f=y-foamLow;
    c*=1.-.24*exp(-sq(f*67.));
    float lace=smoothstep(.53,.87,noise(st*143.))*.95;
    c+=lace*vec3(.62,.54,.42)*exp(-abs(f+.009)*53.);
    if(f>-.016){
      vec3 cap=head(st,f,0.,edge);
      float h=smoothstep(-.007,.004,f+.003*bend.y);
      c=mix(c,cap,h);
      c=mix(c,mix(bar,vec3(.4,.26,.092),.3),smoothstep(foamHigh-.002,foamHigh+.005,y));
      c+=vec3(.33,.31,.27)*line(y-foamHigh,.003);
    }
    // Solid, rounded heel. Alternating inverted and upright copies of the bar
    // are seen in the foot through multiple internal reflections.
    if(low<.018){
      float foot=sat(y/.087);
      vec3 reflectedFoot=surroundings(vec2(.5-.78*x,.5+.39*cos(foot*8.6)));
      vec3 base=mix(reflectedFoot,bar,.36)+vec3(.082,.069,.056);
      base*=.43+.56*sq(sin(foot*12.+x*x*4.));
      base+=gold*(line(low+.008,.008)+.47*line(y-.019,.004));
      base+=vec3(1.,.89,.71)*(.68*line(low+.02,.003)+.83*line(y-.009,.002)+.47*line(y-.035+.019*cos(x*3.),.004));
      base+=vec3(.65,.53,.42)*pow(sat(bands),2.)*pow(abs(sin(x*21.+sin(y*96.))),6.);
      c=mix(base,c,smoothstep(-.003,.009,low));
    }
    float side=smoothstep(.955,.978,abs(x));
    c=mix(c,bar*.54+vec3(.12,.078,.054),side);
    c+=vec3(.86,.75,.68)*line(abs(x)-.991,.007);
    // Cylindrical mapping to the same perspective render that fills the
    // screen after traversal. Both the radial warp and the magnification
    // converge to the identity before switching off the optical pass.
    float halfWidth=.108*lens/length(eye.xz);
    vec2 rel=(uv-center)*vec2(aspect,1.)/halfWidth;
    float h=1.68*halfWidth;
    // Smooth saturation prevents a spike in the projected ball radius.
    float scale=mix(min(h,1.)-.15*sq(sat(1.-abs(h-1.)/.6)),1.,through);
    vec2 lensUV=(uv-mix(center,vec2(.5),through))/scale;
    lensUV*=1.+(1.-through)*(.49*sq(rel.x)+.115*sq(rel.y));
    lensUV.y+=(1.-through)*(.115*sq(rel.x)+.036*rel.y*rel.y);
    lensUV+=.5+.035*bend*(1.-through);
    vec2 sampleUV=vec2(.5+(lensUV.x-.5)*aspect/imageWidth,lensUV.y);
    vec3 stadium=texture(matchView,sampleUV).rgb;
    float mask=(1.-smoothstep(.6,.946,abs(x)))*(1.-smoothstep(.29,.50,abs(lensUV.y-.5)));
    mask*=smoothstep(.095,.21,y)*(1.-smoothstep(.74,.86,y));
    float amount=mix(mask*reveal,1.,through);
    c=mix(c,stadium*mix(vec3(1.04,.91,.72),vec3(1.),reveal),amount);
    // Reflected windows, fixtures and the bright meniscus.
    float s=x+bend.x*.16;
    c+=vec3(.27,.29,.26)*trail*(1.-through);
    float spec=strip(s,-.68,.016,.019)*.53+strip(s,-.74,.008,.012)*.51;
    spec+=.25*strip(s,-.70,.066,.10);
    spec*=smoothstep(.14,.46,y)*(1.-smoothstep(.85,1.06,y));
    spec+=.3*strip(s,.57,.03,.044)*smoothstep(.29,.83,y);
    spec+=.51*strip(s,.82,.005,.021);
    spec+=.79*line(abs(s)-.97,.017)+.56*line(s+.79,.009);
    spec+=.39*line(y-.995,.005)+.85*line(y-.999,.0016);
    spec+=.097*pow(bands,3.);
    vec3 glassLight=vec3(1.,.922,.806)*spec*(1.-.6*smoothstep(.83,.88,y));
    c+=glassLight*(1.-through);
    c+=vec3(1.,.913,.735)*(.71*line(y-.997,.0017)+.42*line(y-.991,.002));
    if(bead.z>.0){
      vec2 q=bead.xy;
      float d=length(q);
      vec3 water=c*(.74+.28*sat(q.y-.15*q.x));
      water*=1.-.55*line(d-.84,.19);
      water+=vec3(1.,.85,.56)*line(d-.72,.2)*sat(-q.y+.23);
      water+=vec3(1.,.99,.92)*(1.12*exp(-sq(length(q-vec2(-.33,.46))*4.3))+.66*exp(-sq(length(q-vec2(.51,.21))*6.)));
      c=mix(c,water,bead.z*(1.-through));
    }
  }
  return c;
}
void main(){
  vec3 r=ray(uv);
  vec3 bg=surroundings(uv);
  vec3 tablePos=eye-r*eye.y/r.y;
  if(r.y<0.&&tablePos.z> -1.02){
    float coverage=texture(back,uv).a;
    
    float visible=smoothstep(-1.02,-.88,tablePos.z)*(1.-smoothstep(.0,.87,coverage));
    bg=mix(bg,table(tablePos,r),visible);
  }
  vec2 hit=cone(eye,r,.179,.074);
  if(hit.x>0.){
    float y=eye.y+r.y*hit.x;
    float y2=eye.y+r.y*hit.y;
    if(y>=0.&&min(y,y2)<=1.)bg=glass(r,hit,bg);
  }
  pixel=vec4(bg,1.);
}`);
function renderBar(time,matchView){
  const progress=clamp(time/10.5);
  const push=.14*progress+.86*pow(progress,2.38);
  const z=mix(2.42,.258,push);
  const angle=mix(-.196,.024,smooth(0,10.5,time));
  const eye=[sin(angle)*z,.499+.681*pow(1.-push,1.45),cos(angle)*z];
  const cam=camera(eye,[-.096*smooth(.44,1.35,aspect)*(1-smooth(0,8.7,time)),.499,0],29.4*max(1,.562/aspect),0,.005,16);
  room.bind(Math.ceil(width*.6),Math.ceil(height*.6));
  gl.clearColor(.044,.018,.012,0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  clearDepth();
  drawPub({...cam,time});pub.draw();
  defocused.bind(Math.ceil(width*.45),Math.ceil(height*.45));
  blurPub({},{scene:room.color});
  film.bind();
  pintPass({...cam,time,imageWidth:max(2.12,aspect),reveal:.079+.921*smooth(1.35,9.1,time),through:smooth(7.7,10.33,time)},
    {back:defocused.color,matchView});
}
