"use strict";
const GOAL=18.5, CONTACT=19.08;
const stands=new Mesh(), pennants=new Mesh(), lamps=new Mesh(), net=new Mesh();
const white=[.92,.963,1.], steel=[.31,.385,.48], dark=[.055,.084,.144], navy=[.018,.047,.106];
const blue=[.046,.34,1.], red=[.96,.102,.136];
function panel(w,h){
  const element=document.createElement("canvas");
  element.width=w;element.height=h;
  const ctx=element.getContext("2d");
  const map=texture(true,gl.REPEAT);
  function paint(){
    gl.bindTexture(gl.TEXTURE_2D,map);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,element);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    return map;
  }
  return {ctx,paint};
}
function advert(goal){
  const {ctx:g,paint}=panel(4096,128);
  const sponsors=["N O V A","VELOCITY","ARCTIC","AERON"];
  const colors=["#18217a","#ef3c25","#0080d6","#4316a9"];
  for(let i=0;i<8;i++){
    const x=i*512,j=i%4;
    g.fillStyle=goal?(i%2?"#1352fc":"#001990"):colors[j];
    g.fillRect(x,0,512,128);
    g.fillStyle="#fff";
    g.font="italic 950 70px Arial, sans-serif";
    g.textAlign="center";
    g.fillText(goal?"G O A L !":sponsors[j],x+296,91,380);
    for(let k=0;k<3;k++){
      g.beginPath();
      g.moveTo(x+14+k*22,94);
      g.lineTo(x+42+k*22,31);
      g.lineTo(x+60+k*22,31);
      g.lineTo(x+32+k*22,94);
      g.fill();
    }
  }
  return paint();
}
function scorecard(goal){
  const {ctx:g,paint}=panel(1536,470);
  g.fillStyle="#040c22";g.fillRect(0,0,1536,470);
  for(let i=0;i<2;i++){
    g.fillStyle=i?"#e92e42":"#0657ff";
    g.fillRect(i*1070,80,466,301);
    g.fillStyle="#fff";
    g.textAlign="center";g.font="900 99px Arial,sans-serif";
    g.fillText(i?"ROVERS":"AZURE",233+i*1070,265,430);
  }
  g.font="bold 288px Arial,sans-serif";
  g.fillText(goal?"2 - 1":"1 - 1",768,328,520);
  g.fillStyle=goal?"#ffce44":"#f3faff";g.font="900 68px Arial,sans-serif";
  g.fillText(goal?"G  O  A  L  !":"C U P   F I N A L",768,63);
  g.fillStyle="#a5ceff";g.font="bold 59px Arial,sans-serif";
  g.fillText("2 N D    H A L F",768,449);
  return paint();
}
// Cloth hung over the front rail of each section.
function banner(away){
  const {ctx:g,paint}=panel(1024,176);
  g.fillStyle=away?"#b21832":"#0a41bd";g.fillRect(0,0,1024,176);
  g.fillStyle="#edf5ff";
  g.fillRect(0,6,1024,9);g.fillRect(0,161,1024,9);
  g.font="italic 900 111px Arial, sans-serif";g.textAlign="center";
  g.fillText(away?"R O V E R S":"A Z U R E",512,128,678);
  for(const x of [3,868])for(let i=0;i<3;i++){
    const u=x+i*48;
    g.beginPath();g.moveTo(u,143);g.lineTo(u+35,33);
    g.lineTo(u+60,33);g.lineTo(u+25,143);g.fill();
  }
  return paint();
}
const homeBanner=banner(false), awayBanner=banner(true);
const boards=[advert(false),advert(true)], scores=[scorecard(false),scorecard(true)];

// Uniformly spaced sections of a rounded rectangular bowl.
const N=224;
const circle=(()=>{
  const path=[];
  let distance=0;
  for(let i=0;i<=2048;i++){
    const shape=a=>Math.sign(a)*pow(abs(a),.54);
    const a=TAU*i/2048,p=[47*shape(sin(a)),0,52.5-65*shape(cos(a))];
    if(i)distance+=hypot(...sub(p,path[i-1].p));
    path.push({distance,p});
  }
  let j=0;
  return Array.from({length:N},(_,i)=>{
    const d=i*distance/N;
    while(path[j+1].distance<d)j++;
    return blend(path[j].p,path[j+1].p,(d-path[j].distance)/(path[j+1].distance-path[j].distance));
  });
})();
function bowl(i,y,d){
  const p=circle[(i+N)%N];
  const tangent=norm(sub(circle[(i+1+N)%N],circle[(i-1+N)%N]));
  return add(add(p,mul(cross(tangent,up),-d)),[0,y,0]);
}
function ribbon(bottom,top,d,col,type=0,repeat=14,dTop=d){
  for(let i=0;i<N;i++)stands.quad(bowl(i,bottom,d),bowl(i+1,bottom,d),bowl(i+1,top,dTop),bowl(i,top,dTop),col,type,repeat/N,1,i*repeat/N);
}
function glow(p,r,c){
  const k=lamps.data.length/12;
  for(let a of [[-1,-1],[1,-1],[1,1],[-1,1]])lamps.vertex(p,up,c,[...a,r]);
  lamps.index.push(k,k+1,k+2,k,k+2,k+3);
}
function flag(p,dir,r,c,phase){
  const h=r*.78;
  stands.tube(add(p,[0,-.8,0]),add(p,[0,1.25+h,0]),.024,steel,4);
  for(let i=0;i<=13;i++)for(let j=0;j<=4;j++){
    const k=pennants.vertex(add(p,add([0,1.25+j*h/4,0],mul(dir,r*i/13))),cross(dir,up),c,[i/13,j/4,phase]);
    if(i*j)pennants.index.push(k-6,k-5,k,k-6,k,k-1);
  }
}
function buildStadium(){
  const rand=seed(5822);
  const crowdPoints=Array.from({length:28},()=>[]);
  const flareRandom=seed(65421);
  stands.quad([-100,0,142],[100,0,142],[100,0,-38],[-100,0,-38],white,5);
  ribbon(-1,1.3,0,dark);
  for(let i=0;i<N;i++){
    const a=bowl(i,.05,-2),b=bowl(i+1,.05,-2);
    if(abs(a[0])<30)continue;
    stands.quad(a,b,add(b,mul(up,1.08)),add(a,mul(up,1.08)),white,1,24/N,1,i*24/N);
  }
  ribbon(1.13,1.19,-2,steel);
  // Closer boards on the two goal lines.
  for(let i of [0,105]){
    let z=i===0?-6:111;
    stands.quad([-31,.06,z],[31,.06,z],[31,1.16,z],[-31,1.16,z],white,1,3.55);
    stands.box([0,1.16,z],[62,.062,.1],steel);
  }
  for(let tier=0;tier<3;tier++){
    const base=1.36+tier*9.56, d0=tier*11.54;
    const rise=.445+tier*.045;
    for(let row=0;row<14;row++){
      const y=base+row*rise,d=d0+.76*row;
      ribbon(y,y+rise,d,dark);
      ribbon(y+rise,y+rise,d,[.105,.14,.204],0,0,d+.76);
      for(let i=0;i<N;i++){
        const a=bowl(i,y+rise,d+.31),b=bowl(i+1,y+rise,d+.31);
        const dir=norm(sub(b,a));
        if(i%8===4){
          stands.quad(a,b,add(b,mul(up,.076)),add(a,mul(up,.076)),[.65,.612,.462],3);
          if(row===0){
            stands.tube(a,bowl(i,base+rise*14+1,d0+10.5),.034,steel);
          }
          continue;
        }
        if(row<4&&(i%16===11||i%16===12)){
          if(row===3)stands.tube(add(a,up),add(b,up),.068,white,4,.068,3);
          continue;
        }
        const fans=Math.round(hypot(...sub(a,b))/.607);
        const away=i>N*.41&&i<N*.83;
        const color=away?red:blue;
        if(row===0&&i%8===0&&((i/8+tier)%3!==0||i===0)){
          const u=bowl(i,base-.12,d0-.25),v=bowl(i+3,base-.12,d0-.25);
          stands.quad(u,v,add(v,up),add(u,up),white,away?8:7);
          stands.tube(add(u,up),add(v,up),.025,steel,4);
        }
        if(row>0&&flareRandom()<.172){
          glow(add(a,[0,1.4,0]),-1.6,[.64,.85,1.]);
        }
        for(let j=0;j<fans;j++){
          const p=blend(a,b,(j+.28+rand()*.45)/fans);
          const shade=rand();
          let shirt=shade<.14?white:shade<.31?navy:shade<.40?steel:color;
          if((i%8===3||i%8===5)&&row>3&&rand()<.48)shirt=white;
          crowdPoints[Math.floor(i/8)].push([...p,...mul(shirt,.54+.66*rand()),dir[0],dir[2],rand(),rand()]);
        }
        if((row===0&&rand()<.16)||(row>3&&rand()<.011)){
          flag(add(a,[0,.6,0]),dir,1.1+rand()*1.04,color,rand()*13);
        }
      }
    }
    const led=base+7.86;
    ribbon(led-1.6,led+1.79,d0+10.24,navy);
    ribbon(led-.6,led+.44,d0+9.84,white,1,18);
    ribbon(led+.48,led+.53,d0+9.83,white,3);
    for(let i=0;i<N;i++){
      const a=bowl(i,led+1,d0+10.15),b=bowl(i+1,led+1,d0+10.15);
      stands.quad(a,b,add(b,mul(up,.59)),add(a,mul(up,.59)),mul([.68,.84,1.],rand()*.6+.22),3);
      stands.tube(a,add(a,up),.052,dark,4);
    }
  }
  buildCrowd(crowdPoints,rand);
  // The cantilever roof has an open centre, suspended steel trusses and
  // lighting gantries. Each segment has a separate underside panel.
  for(let i=0;i<N;i++){
    const outer=bowl(i,34,36),inner=bowl(i,37,2),next=bowl(i+1,37,2),bottom=bowl(i,34.4,2);
    stands.quad(outer,bowl(i+1,34,36),next,inner,mul(steel,i%4===0?.37:.55));
    stands.tube(outer,inner,.142,steel);
    stands.tube(inner,next,.225,white);
    stands.tube(bottom,bowl(i+1,34.4,2),.12,steel);
    stands.tube(bottom,next,.092,steel);
    if(i%2===0){
      const base=bowl(i,27.5,34);
      stands.tube(base,outer,.28,steel);
      stands.tube(base,inner,.185,steel);
      for(let k=1;k<11;k++){
        stands.tube(blend(base,inner,k/11),blend(outer,inner,(k+(k%2?1:-1))/11),.072,steel,4);
      }
    }
    if(i%7!==3){
      const a=bowl(i,33.18,2),b=bowl(i+1,33.18,2);
      stands.quad(a,b,add(b,up),add(a,up),white,6);
      if(i%2===0)glow(bowl(i,33.64,1.66),8.65,[.245,.398,.58]);
    }
  }
  for(const z of [-32.2,137.2]){
    const y=21.5;
    stands.box([0,y,z],[24.8,8.35,.9],navy);
    const sign=z<0?1:-1;
    const face=z+sign*.49;
    stands.quad([-12*sign,y-3.68,face],[12*sign,y-3.68,face],[12*sign,y+3.68,face],[-12*sign,y+3.68,face],white,2);
    for(let i of [-10,10])stands.tube([i,y,z],[i,37,z],.184,dark);
    stands.tube([-12,y-3.93,face],[12,y-3.93,face],.061,blue,6,.061,3);
  }
  // 7.32 m between posts, 2.44 m under the bar.
  for(let z of [0,105]){
    const dir=z===0?-1:1;
    for(let s of [-1,1]){
      const x=s*3.72;
      stands.tube([x,0,z],[x,2.51,z],.06,white,16);
      stands.tube([x,2.49,z],[x,2.49,z+dir*1.52],.035,white,10);
      stands.tube([x,.02,z],[x,.02,z+dir*2.28],.036,white,8);
      stands.tube([x,2.49,z+dir*1.52],[x,.02,z+dir*2.28],.023,white,8);
    }
    stands.tube([-3.78,2.5,z],[3.78,2.5,z],.06,white,18);
    stands.tube([-3.72,2.49,z+dir*1.52],[3.72,2.49,z+dir*1.52],.022,white,8);
    for(const x of [-34,34]){
      stands.tube([x,0,z],[x,1.5,z],.017,white);
      stands.quad([x,1.19,z],[x+.42,1.14,z],[x+.42,1.46,z],[x,1.5,z],[1,.55,.09]);
    }
    buildNet(z,dir);
  }
  stands.upload();lamps.upload();pennants.upload();net.upload();
}
function buildNet(z,s){
  function grid(n,m,point){
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const k=net.vertex(point(i/n,j/m),up,white,[i,j,0]);
      if(i*j)net.index.push(k-n-2,k-n-1,k,k-n-2,k,k-1);
    }
  }
  grid(72,24,(u,v)=>[7.44*u-3.72,2.49*v,z+s*(2.28-.76*v)]);
  grid(72,15,(u,v)=>[7.44*u-3.72,2.49,z+s*1.52*v]);
  for(let x of [-3.72,3.72])grid(18,24,(u,v)=>[x,2.49*v,z+s*(2.28-.76*v)*u]);
}
const sky=pass(`
void main(){
  vec3 r=ray(uv);
  vec2 p=r.xz/(max(.0,r.y)+.11);
  vec3 c=mix(vec3(.168,.31,.527),vec3(.012,.029,.086),pow(sat(r.y),.52));
  c+=vec3(.022,.048,.095)*noise(p*2.+time*.015)*noise(p*5.);
  pixel=vec4(c,1.);
}`);
const atmosphere=`
vec3 mist(vec3 c,vec3 p){
  float distanceToEye=length(p-eye);
  vec3 fog=vec3(.198,.357,.548)+vec3(.1,.17,.23)*smoothstep(10.,46.,p.y);
  float amount=1.-exp(-distanceToEye*.0043);
  return mix(c,fog,amount);
}
`;
const pitch=`
float cut(float d,float w){
  float a=max(.002,fwidth(d)*.61);
  return 1.-smoothstep(w-a,w+a,abs(d));
}
vec3 turf(vec3 p){
  vec2 q=p.xz;
  float grain=hash(floor(q*420.));
  float d=length(p-eye);
  float rough=noise(q*vec2(134.,65.))*.28+.64*noise(q*4.)+.18*grain;
  float mow=.48+.45*tanh(sin(PI*q.y/5.5)*35.)+.15*sin(q.x*.68);
  vec3 c=mix(vec3(.042,.302,.187),vec3(.104,.456,.236),mow*.58+.32*noise(q*.13));
  c*=.76+rough*.39+.063*grain+.116*noise(q*24.);
  float blades=noise(vec2(q.x*251.+q.y*26.,q.y*83.));
  c*=1.+(.53*blades-.27)*(1.-smoothstep(3.,21.,d));
  c+=vec3(.024,.068,.071)*pow(sat(1.-eye.y/d),4.);
  c*=.93+.15*smoothstep(.0,2.1,sin(q.x*.32)+sin(q.y*.56));
  float x=abs(q.x),z=52.5-abs(q.y-52.5);
  float goalBox=max(x-9.16,z-5.5),penalty=max(x-20.16,z-16.5);
  float paint=cut(max(x-34.,-z),.067);
  paint+=cut(goalBox,.056)*step(0.,z)+cut(penalty,.057)*step(0.,z);
  paint+=cut(length(vec2(x,z-11.))-9.15,.058)*step(16.5,z);
  paint+=cut(length(vec2(x,z-11.)),.135)+cut(length(vec2(x-34.,z))-1.,.055)*step(x,34.)*step(0.,z);
  paint+=cut(length(q-vec2(0,52.5))-9.15,.058)+cut(z-52.5,.057)*step(x,34.);
  c=mix(c,vec3(.82,.93,.91)*(.82+.21*grain),sat(paint));
  float shade=smoothstep(27.,49.,x)+smoothstep(0.,12.,-z);
  c*=1.-.77*sat(shade);
  c*=1.-.26*exp(-sq((x-3.72)*6.)-sq(z*2.7));
  for(int side=-1;side<=1;side+=2){
    float s=float(side);
    float post=exp(-sq((x-3.72+s*z*.62)*15.))*smoothstep(-2.,-.8,z)*step(z,0.);
    float bar=exp(-sq((z+1.62)*8.))*step(abs(q.x-s),3.7);
    c*=1.-.146*(post+bar);
  }
  float mesh=smoothstep(.92,.999,abs(sin(q.x*29.)))+smoothstep(.95,.999,abs(sin(z*27.)));
  c*=1.-.14*sat(mesh)*step(z,-.18)*step(-2.2,z)*step(x,3.7);
  return c;
}
`;
const drawBuilding=program(meshVS+`
void main(){
  P=position;N=normal;C=color;U=info;
  gl_Position=project(P);
}`,meshFS+atmosphere+pitch+`
uniform sampler2D sponsor,score,home,away;
void main(){
  vec3 c=C;
  if(U.z==5.)c=turf(P);
  else if(U.z==1.){
    vec2 uv=U.xy+vec2(time*.049,0.);
    c=texture(sponsor,uv).rgb;
    float lead=fract(uv.x*4.-time*.58);
    c+=vec3(.064,.12,.19)*exp(-abs(lead-.52)*13.);
    c*=.865+.056*sin(P.y*246.);
    // The banks of boards read less brightly through the net.
    if(P.y<1.17)c*=mix(.53,.98,smoothstep(1.,9.,abs(P.x-2.5)));
  }else if(U.z==7.||U.z==8.){
    vec2 uv=U.xy;
    uv.y+=sin(uv.x*9.+time*2.)*.012;
    c=U.z==7.?texture(home,uv).rgb:texture(away,uv).rgb;
    c*=.75+.13*sin(P.x*5.+P.z*5.+sin(time*2.));
  }else if(U.z==2.)c=texture(score,U.xy).rgb*1.14;
  else if(U.z==6.){
    vec2 grid=abs(fract(U.xy*vec2(5.,3.))-.5);
    c=vec3(.6,.81,1.)+.46*(1.-smoothstep(.33,.51,max(grid.x,grid.y)));
  }else if(U.z!=3.){
    vec3 n=normalize(N);
    float r=pow(1.-abs(dot(n,normalize(eye-P))),3.);
    c*=.65+.22*n.y+.24*abs(n.z);
    c+=vec3(.084,.18,.27)*r+.04;
    if(P.y>27.)c*=vec3(.63,.78,1.04);
  }
  pixel=vec4(mist(c,P),1.);
}`);
const drawGlow=program(meshVS+`
uniform float excitement;
void main(){
  vec3 p=position-eye;
  vec3 center=position-normalize(p)*1.1;
  float flash=1.;
  if(info.z<0.){
    float phase=fract(time*.24+hash(position.xz)*3.+position.y);
    flash=excitement*exp(-phase*51.);
  }
  gl_Position=project(center+(basis[0]*info.x+basis[1]*info.y)*info.z);
  C=color*flash;U=info;
}`,meshFS+`
void main(){
  float d=length(U.xy);
  float flare=.92*exp(-d*4.8)+1.4*exp(-d*25.)+.53*exp(-abs(U.y)*130.-abs(U.x)*2.9);
  pixel=vec4(C*flare*(1.-smoothstep(.74,1.,d)),1.);
}`);
const drawFlags=program(meshVS+`
uniform float excitement;
void main(){
  P=position;U=info;C=color;
  float wave=time*(4.+4.*excitement)+info.z;
  P+=normal*info.x*(.52*sin(wave-info.x*4.)+.18*sin(2.*wave-info.x*9.+info.y*1.6));
  P.y+=info.x*(.24*cos(wave-info.x*3.)-.13);
  gl_Position=project(P);
}`,meshFS+atmosphere+`
void main(){
  vec3 c=C;
  if(mod(U.z,3.)<1.){
    if(abs(U.y-.5)<.136)c=vec3(.95);
  }else if(mod(U.z,3.)<2.){
    if(mod(floor(U.x*6.)+floor(U.y*4.),2.)<.5)c=vec3(1.);
  }else {
    vec2 q=(U.xy-.5)*vec2(1.2,1.);
    float d=length(q);
    if(d>.23&&d<.28||d<.17+.054*cos(5.*atan(q.x,q.y)))c=vec3(1);
  }
  c*=.84+.16*sin(U.x*9.-time*6.+U.z);
  pixel=vec4(mist(c,P),1.);
}`);

// Spectators are instanced. Arm endpoints are transformed about each shoulder
// independently of the stand-up and jump movement of the body.
const people=new Mesh();
const fanBuffer=gl.createBuffer(),sections=[];
function buildCrowd(blocks,random){
  let offset=0;
  for(const block of blocks){
    // Randomise within a section, so reduced detail stays evenly distributed.
    for(let i=block.length-1;i>0;i--){
      const j=random()*(i+1)|0;
      [block[i],block[j]]=[block[j],block[i]];
    }
    const center=mul(block.reduce((sum,p)=>add(sum,p),zero),1/block.length);
    const radius=2.4+max(...block.map(p=>hypot(...sub(p,center))));
    sections.push({center,radius,offset,count:block.length});
    offset+=block.length*40;
  }
  people.loft(zero,up,[[.15,.108],[.54,.187],[.65,.084]],white,5);
  people.loft(zero,up,[[.62,.067],[.74,.117],[.86,.079],[.895,0]],white,5,right,front,1);
  for(let side of [-1,1]){
    const v=[.142*side,.56,0];
    people.quad(add(v,[-.054,0,0]),add(v,[.054,0,0]),add(v,[.034,.51,.069]),add(v,[-.034,.51,.069]),white,side*3);
  }
  for(let s of [-1,1]){
    let x=s*.084;
    people.quad([x-.056,-.46,0],[x+.056,-.46,0],[x+.078,.24,0],[x-.078,.24,0],navy,4);
  }
  people.quad([-.42,1.04,0],[.42,1.04,0],[.42,1.16,0],[-.42,1.16,0],white,5);
  people.upload();
  gl.bindVertexArray(people.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,fanBuffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(blocks.flat(2)),gl.STATIC_DRAW);
  for(let i=4;i<=6;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,i===6?4:3,gl.FLOAT,false,40,(i-4)*12);
    gl.vertexAttribDivisor(i,1);
  }
  gl.bindVertexArray(null);
}
// Frustum planes in camera space. Only submit the visible sections.
function audience({basis,eye,lens,aspect:ratio=aspect}){
  const limitX=ratio/lens,limitY=1/lens;
  gl.bindVertexArray(people.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,fanBuffer);
  for(const {center,radius,offset,count} of sections){
    const v=sub(center,eye);
    const dot=i=>v[0]*basis[i]+v[1]*basis[i+1]+v[2]*basis[i+2];
    const z=dot(6);
    if(z< -radius||abs(dot(0))>z*limitX+radius*hypot(1,limitX)
        ||abs(dot(3))>z*limitY+radius*hypot(1,limitY))continue;
    for(let i=4;i<=6;i++){
      gl.vertexAttribPointer(i,i===6?4:3,gl.FLOAT,false,40,offset+(i-4)*12);
    }
    gl.drawElementsInstanced(gl.TRIANGLES,people.count,gl.UNSIGNED_INT,0,Math.floor(count*(small?.74:1)));
  }
  gl.bindVertexArray(null);
}
const drawFans=program(meshVS+atmosphere+`
layout(location=4) in vec3 anchor;
layout(location=5) in vec3 jersey;
layout(location=6) in vec4 data;
uniform float since;
void main(){
  vec3 axis=vec3(data.x,0.,data.y),face=vec3(-data.y,0.,data.x);
  float seed=data.z,wave=data.w;
  float rise=smoothstep(.0,.48,since-seed*.58-.22*sin(anchor.x*.24));
  float party=max(rise,step(.91,wave));
  bool scarf=fract(seed*14.15)<.097;
  vec3 skin=mix(vec3(.32,.147,.079),vec3(1.,.742,.547),wave);
  vec3 p=position;
  vec3 col=jersey;
  float f=time*(5.+wave*4.)+seed*54.;
  if(info.z==5.){
    if(!scarf||party<.82)p=vec3(0);
    col=mix(jersey,vec3(.89),step(.5,info.y));
  }else if(info.z==4.){
    col=vec3(.072,.093,.149);
    p.y=max(p.y,-.038-.394*party);
  }else if(info.z==1.){
    col=mix(skin,vec3(.071,.064,.05),step(.8+.055*seed,position.y));
  }else if(abs(info.z)==3.){
    float side=sign(info.z);
    float a=mix(2.78,scarf?.38:.38+.42*sin(f+side),party);
    float r=p.y-.56;
    p.x+=side*r*sin(a);
    p.y=.56+r*cos(a);
    if(info.y>.5)col=skin;
  }
  p.x+=.052*cos(time*3.+wave*51.);
  p.x*=1.13;
  p.y*=1.08;
  p.y=p.y*(.87+.28*seed)+mix(.025,.43,party)+(.016+.124*party)*sin(f);
  P=anchor+axis*p.x+vec3(0,p.y,0)+face*p.z;
  col*=(.68+.26*normal.y+.18*normal.z)*(.84+.29*cos(anchor.x*.5));
  col*=.81+.21*sin(seed*19.)+.34*smoothstep(.02,1.3,p.y);
  col+=rise*vec3(.04,.087,.164)*pow(sat(sin(anchor.x*.16+time*2.4)),3.);
  C=mist(col,P);
  gl_Position=project(P);
}`,meshFS+`
void main(){pixel=vec4(C,1.);}
`);
const drawNet=program(meshVS+`
uniform float since,tension;
void main(){
  P=position;
  float dt=max(0.,since);
  vec3 hit=vec3(2.59+.14*smoothstep(0.,.42,dt),1.66-.18*smoothstep(.04,.36,dt),-1.77);
  float d=distance(P,hit);
  float wave=.16*sin(19.*dt-6.5*d)*exp(-sq((d-3.65*dt)*1.7)-dt*2.);
  float lock=smoothstep(.0,.26,P.y)*(1.-smoothstep(3.43,3.72,abs(P.x)));
  float strain=tension*exp(-d*d*2.7);
  P.z-=lock*(strain+wave*smoothstep(0.,.105,dt));
  P.xy+=lock*(hit.xy-P.xy)*strain*.88;
  U=info;
  gl_Position=project(P);
}`,meshFS+atmosphere+`
void main(){
  vec2 f=abs(fract(U.xy+.5)-.5);
  vec2 d=max(fwidth(U.xy),vec2(.0001));
  float fibers=min(f.x/d.x,f.y/d.y);
  float opacity=1.-smoothstep(.12,.85,fibers);
  opacity*=min(1.,.17/max(d.x,d.y)+.17);
  pixel=vec4(mist(vec3(.86,.95,1.),P),opacity*.87);
}`);
function renderStadium(time){
  const ball=ballPosition(time), cam=stadiumCamera(time,ball);
  const vars={...cam,time,since:time-GOAL,excitement:smooth(GOAL,GOAL+1,time)};
  const goal=time>=GOAL?1:0;
  let w=width,h=height;
  // Overscan includes rays reflected from the two sides of the pint.
  if(time<10.5){
    vars.aspect=max(2.12,aspect);
    h=Math.round(min(height,sqrt((small?880000:2240000)/vars.aspect))*(time<6?.61:1));
    w=Math.round(h*vars.aspect);
  }
  stadiumFrame.bind(w,h);
  sky(vars);
  clearDepth();
  drawBuilding(vars,{sponsor:boards[goal],score:scores[goal],home:homeBanner,away:awayBanner});stands.draw();
  drawFans(vars);audience(vars);
  drawFlags(vars);pennants.draw();
  drawAction(vars,ball);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  drawNet({...vars,since:time-CONTACT,tension:indentation(time)});net.draw();
  additive(true);
  drawGlow(vars);lamps.draw();
  additive(false);
  return {...cam,viewport:[w,h],aspect:vars.aspect||aspect};
}
