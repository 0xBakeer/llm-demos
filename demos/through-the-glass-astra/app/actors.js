"use strict";
// The centre is a radius beyond the far edge of the painted line at GOAL.
// At CONTACT the front of the sphere meets the sloping rear net.
function indentation(t){
  const u=max(0,t-CONTACT);
  const a=clamp(u/.36);
  const release=max(0,u-.36);
  return .69*(1-pow(1-a,1.34))*(1+7.6*release)*exp(-7.6*release);
}
function ballPosition(t){
  const u=t-GOAL;
  if(t<=CONTACT)return [2.46+.246*u-.036*u*u,1.818-.267*u-.013*u*u,-.177-2.57*u];
  const d=t-CONTACT;
  const x=2.591+.25*(1-exp(-2*d))+.091*sin(2.1*d)*exp(-d);
  let y=1.659-.283*d-.71*d*d;
  if(d>1.291){
    const bounce=d-1.291;
    y=.11+max(0,sin(min(PI,bounce*4.85)))*.216+max(0,sin(clamp(bounce-.648,0,.32)*9.817))*.06;
  }
  const z=-1.668-indentation(t)-.07*smooth(0,.41,d)+.92*smooth(.42,1.91,d);
  return [x,max(.11,y),z];
}
function stadiumCamera(t,ball){
  // Circle around the travelling ball, then stay on the pitch side of the
  // posts for the save attempt. The crane move starts only after the rebound.
  const orbit=smooth(9.2,15.8,t);
  const pull=smooth(13.45,18.86,t);
  const angle=PI*.955-2.775*orbit+.16*smooth(15.7,18.3,t);
  const dist=1.32-.684*smooth(1.3,9.85,t)+.45*orbit+2.92*pull;
  let offset=mul([sin(angle),0,cos(angle)],dist);
  offset[1]=dist*(-.148+.052*orbit+.15*pull);
  let eye=add(ball,offset);
  let target=add(ball,[0,-.038*orbit,0]);
  const freeze=ballPosition(18.9);
  let ease=smooth(18.1,19.67,t);
  eye=blend(eye,add(freeze,[.72,.32,3.8]),ease);
  target=blend(target,[2.19,1.33,-1.23],smooth(18.46,19.51,t));
  const crane=clamp((t-19.35)/10.65);
  const rise=crane*crane*(3-2*crane);
  const arc=sin(PI*rise);
  eye=add(eye,[-19*rise+5.6*arc,11.3*rise+2.5*arc,34.8*rise+4.*arc]);
  target=blend(target,[.15,1.15,0],smooth(19.2,22.7,t));
  target=add(target,[0,8.3*smooth(21.3,28.75,t),5.*rise]);
  const preview=smooth(13.45,15.3,t)*(1-smooth(15.65,17.42,t));
  const fov=46+6*sin(orbit*PI)+8*pull+7*arc+7*rise+7*preview;
  target[1]+=.087*preview;
  eye[1]+=smooth(18.14,19.65,t)*(.69-.69*smooth(20.,24.,t));
  eye[0]-=1.28*smooth(18.17,19.73,t)*(1.-smooth(20.,23.4,t));
  const roll=-.127*sin(PI*orbit)+.048*sin(PI*pull)+.045*arc;
  const portrait=clamp((1.36-aspect)/.84);
  // Widen the vertical view on phones while preserving the flight axis.
  return camera(eye,target,fov+portrait*(17+22*pull),roll,.035,290);
}

const sphere=new Mesh();
function buildBall(){
  let profile=[];
  for(let i=0;i<=52;i++){
    const a=PI*(i/52-.5);
    profile.push([.11*sin(a),.11*cos(a)]);
  }
  sphere.loft(zero,up,profile,white,96);
  sphere.upload();
}
// Intersect a radius with the faces of a truncated icosahedron. The two
// nearest supporting planes also give distance and direction to a seam.
function planes(){
  const phi=(1+sqrt(5))/2;
  const corners=[];
  for(let x of [-1,1])for(let y of [-phi,phi])corners.push(norm([0,x,y]),norm([x,y,0]),norm([y,0,x]));
  let source="";
  function face(normal,height,dark){
    source+="testPlane(d,vec3("+mul(normal,1/height).map(x=>x.toFixed(7)).join(",")+"),"+dark+".,best,other,kind);\n";
  }
  for(const p of corners)face(p,(2+1/sqrt(5))/3,1);
  function near(a,b){return hypot(...sub(a,b))<1.08}
  for(let i=0;i<12;i++)for(let j=i+1;j<12;j++)for(let k=j+1;k<12;k++){
    const a=corners[i],b=corners[j],c=corners[k];
    if(near(a,b)&&near(b,c)&&near(a,c))face(norm(add(a,add(b,c))),.79465447,0);
  }
  return source;
}
const drawBall=program(meshVS+`
uniform float spin;
uniform vec3 center;
void main(){
  vec3 d=position;
  float c=cos(spin),s=sin(spin);
  d.yz=mat2(c,s,-s,c)*d.yz;
  c=cos(spin*.36);s=sin(spin*.36);
  d.xz=mat2(c,s,-s,c)*d.xz;
  P=center+d;
  N=normalize(d);
  U=position;
  gl_Position=project(P);
}`,meshFS+`
void testPlane(vec3 d,vec3 n,float tag,inout float first,inout float second,inout float kind){
  float k=dot(d,n);
  if(k>first){second=first;first=k;kind=tag;}
  else if(k>second)second=k;
}
void main(){
  vec3 d=normalize(U);
  float best=0.,other=0.,kind=0.;
  ${planes()}
  float edge=(best-other)*1.24;
  float aa=clamp(fwidth(edge)*.55,.001,.012);
  float seam=1.-smoothstep(.004-aa,.004+aa,edge);
  float piping=1.-smoothstep(.012-aa,.012+aa,edge);
  float grain=hash(floor(d.xy*381.)+floor(d.z*167.));
  vec3 whiteLeather=vec3(.923,.946,.949);
  vec3 blackLeather=vec3(.022,.036,.069);
  vec3 color=mix(whiteLeather,blackLeather,kind);
  color=mix(color,vec3(.114,.162,.22),piping*.76);
  color=mix(color,vec3(.015,.021,.032),seam);
  color*=.917+grain*.092+.05*smoothstep(.04,.16,edge);
  vec3 n=normalize(N),v=normalize(eye-P);
  vec3 key=normalize(vec3(-.69,.75,.44));
  float diffuse=.57+.35*n.y+.37*max(0.,dot(n,key))+.19*max(0.,n.z);
  float gloss=pow(max(0.,dot(reflect(-key,n),v)),39.);
  float rim=pow(1.-max(0.,dot(n,v)),3.);
  vec3 c=color*diffuse*vec3(.935,.987,1.08);
  c+=vec3(.12,.34,.196)*sat(-n.y)*.44;
  c+=vec3(.76,.863,1.)*(gloss*.43+rim*(.25+.42*sat(n.y+.24)));
  c+=vec3(.25,.5,.68)*pow(sat(dot(n,normalize(vec3(.92,.5,-.4)))),6.)*.37;
  pixel=vec4(c,1.);
}`);
function drawAction(vars,ball){
  athletes(vars,ball);
  const u=vars.time-CONTACT;
  const spin=2.86*min(u,0)+.59*(1-exp(-max(u,0)*4.85))-1.4*smooth(.28,2.1,u);
  drawBall({...vars,spin,center:ball});sphere.draw();
}

// A small articulated rig. Rigid local meshes share transforms for adjoining
// items of kit. Their overlaps are rounded at the moving joints.
const teams=[],shadeMesh=new Mesh();
const skeleton=program(meshVS+`
uniform mat4 bones[14];
out vec3 local;
void main(){
  mat4 pose=bones[int(info.z)];
  P=(pose*vec4(position,1)).xyz;
  N=normalize(mat3(pose)*normal);
  local=position;U=info;C=color;
  gl_Position=project(P);
}`,meshFS+atmosphere+`
in vec3 local;
uniform float number;
float stroke(vec2 q,vec2 a,vec2 b){
  vec2 ab=b-a;
  return 1.-smoothstep(.007,.012,length(q-a-ab*sat(dot(q-a,ab)/dot(ab,ab))));
}
float digit(vec2 q,float k){
  float t=stroke(q,vec2(-.037,.08),vec2(.037,.08));
  float b=stroke(q,vec2(-.037,-.08),vec2(.037,-.08));
  float m=stroke(q,vec2(-.037,0),vec2(.037,0));
  float r=stroke(q,vec2(.037,-.08),vec2(.037,.08));
  float h=stroke(q,vec2(-.037,0),vec2(-.037,.08));
  float l=stroke(q,vec2(-.037,-.08),vec2(-.037,0));
  if(k==1.)return stroke(q,vec2(.0,-.08),vec2(.0,.08))+stroke(q,vec2(0,.08),vec2(-.025,.059));
  if(k==2.)return t+b+m+l+r*step(0.,q.y);
  if(k==3.)return t+b+r+m;
  if(k==4.)return r+m+h;
  if(k==5.)return t+b+h+m+r*step(q.y,0.);
  if(k==6.)return t+b+m+l+h+r*step(q.y,0.);
  if(k==7.)return t+stroke(q,vec2(.037,.08),vec2(-.022,-.08));
  if(k==9.)return t+b+m+r+h;
  return r+t+b+m+l+h;
}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P),color=C;
  if(U.z==0.&&local.y>.032){
    vec3 ink=number==1.?vec3(.022,.047,.093):vec3(1.);
    vec2 p=local.xy-vec2(0,.296);
    if(local.z<-.079)color=mix(color,ink,sat(digit(p,number)));
    if(local.z>.073){
      float mark=digit(p*1.65,number);
      color=mix(color,ink,sat(mark));
      if(abs(length((p-vec2(-.089,.117))*vec2(1.25,1.))-.023)<.008)color=ink;
    }
    color*=.972+.029*sin(local.y*188.+6.*sin(local.x*38.));
  }
  float lit=.64+.29*n.y+.28*max(0.,dot(n,normalize(vec3(-.6,.5,.5))))+.1*abs(n.z);
  float rim=pow(sat(1.-abs(dot(n,v))),3.);
  vec3 c=color*lit+vec3(.24,.42,.71)*rim*.44;
  c+=vec3(.038,.063,.078)*pow(sat(dot(normalize(vec3(.4,.8,-.4)),n)),6.);
  c*=.77+.23*smoothstep(0.,.32,P.y);
  pixel=vec4(mist(c,P),1.);
}`);
function buildAthlete(kit,skin,hair){
  const m=new Mesh();
  let bone=0;
  const keeper=kit===2;
  const shirt=[blue,red,[.985,.802,.035]][kit],shorts=[white,navy,[.024,.046,.09]][kit];
  const trim=keeper?navy:white;
  const ring=(p,profile,c,n=12)=>m.loft(p,up,profile,c,n,right,front,bone);
  function oval(p,x,y,z,c){
    ring(p,[[-y,0],[-y*.77,x*.71,z*.71],[0,x,z],[y*.77,x*.71,z*.71],[y,0]],c,9);
  }
  ring(zero,[[-.055,.16,.124],[.043,.171,.118],[.186,.152,.108],[.37,.204,.137],[.485,.229,.101],[.539,.131,.086],[.545,.075]],shirt,18);
  ring(zero,[[.497,.091],[.531,.104],[.55,.085]],trim);
  ring(zero,[[-.125,.11,.08],[-.086,.178,.116],[.021,.18,.13],[.044,.168,.117]],shorts);
  ring(zero,[[.489,.083],[.64,.064]],skin);
  // Head, hairline, ears, brow, eyes and jaw.
  bone=1;
  ring(zero,[[-.119,.053,.08],[-.073,.089,.111],[.014,.102,.113],[.092,.092,.103],[.132,.057,.058],[.14,0]],skin,16);
  oval([0,.086,-.013],.113,.081,.127,hair);
  oval([0,.044,-.066],.106,.108,.069,hair);
  for(let s of [-1,1]){
    oval([s*.096,-.012,0],.024,.035,.021,skin);
    oval([s*.041,.016,.102],.024,.007,.006,hair);
    oval([s*.041,-.002,.102],.013,.006,.007,navy);
    oval([s*.056,.086,.061],.055,.041,.045,hair);
  }
  oval([0,-.031,.109],.018,.027,.02,mul(skin,.92));
  oval([0,-.071,.106],.026,.005,.006,mul(skin,.42));
  for(let i=0;i<2;i++){
    bone=2+i*6;
    ring(zero,[[-.062,.018],[0,.109,.111],[.192,.121,.113],[.28,.116,.108],[.288,0]],shorts);
    ring(zero,[[.238,.119,.113],[.261,.119,.111]],shirt);
    ring(zero,[[.192,.098],[.295,.091],[.421,.068],[.458,.06],[.49,0]],skin);
    bone++;
    ring(zero,[[-.048,0],[.005,.069],[.119,.063]],skin);
    ring(zero,[[.066,.068],[.153,.076],[.281,.056],[.412,.041],[.45,.042]],keeper?navy:shirt);
    ring(zero,[[.08,.071],[.106,.074]],trim);
    bone++;
    const bootColor=keeper?[.24,.9,.91]:kit===0?[1,.48,.036]:[.86,.94,.13];
    oval([0,-.02,.049],.066,.065,.148,bootColor);
    oval([0,-.061,.055],.067,.023,.146,navy);
    bone++;
    const armColor=keeper?shirt:skin;
    ring(zero,[[-.076,0],[-.05,.075],[.03,.099],[.16,.088],[.195,.078],[.198,0]],shirt);
    ring(zero,[[.135,.092],[.164,.089]],trim);
    ring(zero,[[.11,.072],[.224,.073],[.31,.052],[.343,.037],[.358,0]],armColor);
    bone++;
    ring(zero,[[-.035,0],[0,.054],[.077,.063],[.251,.037],[.294,.037]],armColor);
    if(keeper)ring(zero,[[.216,.055],[.267,.051],[.285,.056]],navy);
    bone++;
    if(keeper){
      const aqua=[.21,.95,.93];
      oval([0,.054,0],.076,.094,.048,white);
      oval([0,.061,.027],.064,.07,.037,aqua);
      for(let j=0;j<4;j++)oval([.036*j-.055,.14-.006*abs(j-1),0],.019,.067,.029,white);
      oval([i?.072:-.072,.061,.02],.026,.06,.035,white);
    }else oval([0,.053,0],.047,.082,.039,skin);
  }
  return m.upload();
}
function buildTeam(){
  const skins=[[.84,.5,.324],[.43,.228,.135],[.92,.632,.46],[.63,.37,.242]];
  for(let i=0;i<7;i++)teams.push(buildAthlete(i===6?2:i%2,skins[i%4],i===3?[.4,.248,.085]:[.092,.057,.036]));
}
const drawShade=program(meshVS+`
void main(){
  gl_Position=project(position);
  U=info;C=color;
}`,meshFS+`
void main(){
  float d=length((U.xy-.5)*2.);
  pixel=vec4(vec3(.004,.016,.034),C.r*exp(-d*d*4.5)*(1.-smoothstep(.75,1.,d)));
}`);
function shadow(x,z,rx,rz,a){
  shadeMesh.quad([x-rx,.006,z-rz],[x+rx,.006,z-rz],[x+rx,.006,z+rz],[x-rx,.006,z+rz],[a,0,0]);
}
// Soft projections from the two main light banks. Joint shadows get wider
// with height above the grass and tighten around the boots on contact.
function cast(a,b,width){
  for(const s of [-1,1]){
    const flatten=([x,y,z])=>[x+s*.72*y,.006,z-.67*y];
    const p=flatten(a),q=flatten(b);
    const center=blend(p,q,.5);
    const diff=sub(p,q),radius=width+.074*(a[1]+b[1]);
    const dy=mul(norm(diff),.83*hypot(...diff)+radius);
    const dx=mul(norm(cross(dy,up)),radius*1.72);
    shadeMesh.quad(sub(sub(center,dx),dy),sub(add(center,dx),dy),
      add(add(center,dx),dy),add(sub(center,dx),dy),[s===1?.26:.17,0,0]);
  }
}
function rig(vars,model,number,pose){
  const matrices=[];
  function bone(p,x,y,z){matrices.push(...x,0,...y,0,...z,0,...p,1)}
  const {hip,yaw,roll,lean,arms,legs,look}=pose;
  const horizontal=[cos(yaw),0,-sin(yaw)],forward=[sin(yaw),0,cos(yaw)];
  const side=add(mul(horizontal,cos(roll)),mul(up,-sin(roll)));
  const vertical=add(mul(horizontal,sin(roll)),mul(up,cos(roll)));
  const torso=add(mul(vertical,cos(lean)),mul(forward,sin(lean)));
  const facing=cross(side,torso);
  bone(hip,side,torso,facing);
  const head=add(hip,mul(torso,.682));
  const brow=add(mul(side,cos(look)),mul(facing,-sin(look)));
  const tilt=pose.tilt||0;
  const neck=add(mul(torso,cos(tilt)),mul(cross(brow,torso),sin(tilt)));
  bone(head,brow,neck,cross(brow,neck));
  cast(hip,head,.316);
  function limb(origin,dir,x,length,clearance=0){
    const end=add(origin,mul(norm(dir),length));
    if(length>0)end[1]=max(clearance,end[1]);
    const axis=length>0?sub(end,origin):dir;
    const y=norm(axis),z=norm(cross(x,y));
    const stretch=length>0?hypot(...axis)/length:1;
    bone(origin,cross(y,z),mul(y,stretch),z);
    if(length>0)cast(origin,end,length>.4?.166:.113);
    return end;
  }
  for(const s of [-1,1]){
    const [leg,bend,splay]=legs(s);
    const top=add(hip,mul(side,.102*s));
    const legDir=a=>add(mul(vertical,-cos(a)),mul(forward,sin(a)));
    const knee=limb(top,add(legDir(leg),mul(side,s*splay)),side,.431,.073);
    const ankle=limb(knee,add(legDir(leg-bend),mul(side,s*splay*.43)),side,.423,.086);
    bone(ankle,side,vertical,forward);
    shadow(ankle[0],ankle[2],.235,.336,.76*exp(-max(0,ankle[1]-.1)*6.));
    const shoulder=add(add(hip,mul(torso,.462)),mul(side,s*.205));
    const [upper,lower]=arms(s);
    const dir=v=>add(add(mul(side,v[0]),mul(torso,v[1])),mul(facing,v[2]));
    const elbow=limb(shoulder,dir(upper),side,.315,.063);
    const wrist=limb(elbow,dir(lower),side,.27,.078);
    limb(wrist,dir(lower),side,0);
  }
  skeleton({...vars,"bones[0]":matrices,number});teams[model].draw();
}
function keeperPose(t){
  const wind=smooth(16.1,17.26,t),push=smooth(17.16,18.42,t);
  const dive=clamp((t-17.24)/2.59);
  const down=smooth(18.47,19.86,t);
  const sit=smooth(20.62,22.64,t), stand=smooth(23.62,25.9,t);
  const roll=mix(.071*wind+1.092*push+.386*down,.14,sit)-.14*stand;
  const x=-.067+.23*wind+1.89*dive+.189*sin(PI*dive);
  const y=.789-.068*wind+.704*sin(dive*PI)-.457*dive*dive+.212*sit+.41*stand;
  return {
    hip:[x,y,.61-.178*push+.111*down],yaw:-.067+.08*push-.57*sit,roll,
    lean:.2+.16*wind-.38*push+.085*down+.217*sit,look:.17*(1-push)-.19*down,
    tilt:-.41-.31*push+.6*down+.3*sit+.12*stand,
    legs:s=>[mix(mix(.41+.218*wind,s===1?.26:-.4,push),1.18-.98*stand,sit),
      mix(mix(.88+.292*wind,s===1?.72:.17,push),2.18-1.82*stand,sit),.45-.34*push+.103*sit],
    arms:s=>{
      const upper=blend([s*.72,-.83,-.06],[s*.023,1,.1],push);
      const lower=blend([s*.23,-.33,1],[s*.109,1,.04],push);
      return [blend(blend(upper,[-s*.16,.33,.41],down),[s*.23,-1,-.12],sit),
        blend(blend(lower,[-.29,.89,.53],down),[s*.14,-.96,.28],sit)];
    }
  };
}
// Positions at the shot, speeds and start phase vary by player.
const starters=[
  [-4,13.4,1.14,0,9],[5,11.9,.83,1,4],[-8.3,6.6,.68,2,7],
  [-2.7,6.1,.71,3,2],[9.4,7.3,.73,4,8],[.16,10.1,.62,5,6],
  [-14,16.3,.97,0,5],[-10,9.3,.78,1,3],[16.4,14,.86,2,3],
  [13,21,1.12,3,7],[-2.2,24,.81,4,2],[1,30,.97,5,9],
  [19.2,27,.88,0,6],[-15,26,.77,3,8],[-18,34,.97,4,4],
  [-7,36,.86,1,5],[11,39,.63,2,5]
];
function runner(t,index,player){
  const [x0,z0,speed,model,number]=player;
  const u=t-GOAL, attack=model%2===0, seed=index*2.35;
  const cheers=smooth(.19,1.64,u)*Number(attack);
  const slow=smooth(.12,2.4,u);
  const run=1-(attack?.47:.87)*slow;
  const phase=speed*(u-.5*slow*max(0,u))*4.08+seed;
  const stride=sin(phase);
  const z=z0-speed*u*(1-.82*slow)+cos(seed)*.16+cheers*max(0,u-1.6)*.33;
  const x=x0+sin(seed+u*.36)*.38+cheers*max(0,u)*.27;
  const bounce=.049*stride*stride*run+.08*cheers*abs(sin(t*4.4));
  const yaw=PI+.19*sin(seed)+cheers*1.94;
  return {
    hip:[x,.864+bounce+.044*slow,z],yaw,roll:.058*cos(phase),lean:.192*run-.25*cheers,
    look:.33*cos(seed+t*.51),
    legs:s=>[run*(.31+.64*s*stride),.12+run*(.49+.46*s*cos(phase)),.077],
    arms:s=>{
      const swing=-stride*s*run;
      const cheerAngle=.36+.5*sin(seed+u*2.26);
      return [
        blend([s*.33,-.77,swing*.84-.34],[s*.94,cheerAngle,.11],cheers),
        blend([s*.088,.13+swing*.77,.89],[s*.73,cheerAngle+.64,.23],cheers)
      ];
    }
  };
}
function athletes(vars,ball){
  const t=vars.time;
  for(const s of [-1,1])shadow(ball[0]+s*.73*ball[1],ball[2]-.67*ball[1],.28+.134*ball[1],.28+.134*ball[1],.19);
  shadow(ball[0],ball[2],.247+ball[1]*.235,.197+ball[1]*.19,.67/(1+ball[1]));
  for(let i=0;i<starters.length;i++){
    const player=starters[i];
    const pose=runner(t,i,player);
    const [x,y,z]=pose.hip;
    shadow(x,z,1.05,.68,.44);
    rig(vars,player[3],player[4],pose);
  }
  const keeper=keeperPose(t);
  shadow(keeper.hip[0]+.26,keeper.hip[2],1.45,.64,.53);
  rig(vars,6,1,keeper);
  shadeMesh.upload(true);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  drawShade(vars);shadeMesh.draw();
  additive(false);
}
