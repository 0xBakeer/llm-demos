"use strict";
const optical=target(), film=target(), stadiumFrame=target(true), aura=target(), haze=target();
const bloom=pass(`
uniform sampler2D frame;
uniform vec2 axis;
uniform float threshold;
void main(){
  vec3 c=vec3(0);float w=0.;
  for(int i=-9;i<=9;i++){
    float s=float(i), g=exp(-.027*s*s);
    vec3 v=texture(frame,uv+s*axis).rgb;
    c+=g*v*smoothstep(threshold-.25,threshold+.12,max(v.g,v.b));w+=g;
  }
  pixel=vec4(c/w,1.);
}`);
const finish=pass(`
uniform sampler2D frame,halo;
uniform float day;
void main(){
  vec2 p=uv-.5;
  float v=dot(p,p);
  vec2 delta=p*.0025*v;
  vec3 c=texture(frame,uv).rgb;
  c.r=texture(frame,uv+delta).r;
  c.b=texture(frame,uv-delta).b;
  // A small directional filter smooths high-contrast subpixel edges
  // (especially goal cords, thin white lines and the rim of the pint).
  vec2 texel=1./res;
  vec3 luma=vec3(.299,.587,.114);
  vec3 a=texture(frame,uv+texel*vec2(-.6,.6)).rgb;
  vec3 b=texture(frame,uv+texel*.6).rgb;
  vec3 d=texture(frame,uv-texel*.6).rgb;
  vec3 e=texture(frame,uv+texel*vec2(.6,-.6)).rgb;
  vec2 change=vec2(dot(a+b-d-e,luma),dot(a+d-b-e,luma));
  float contrast=length(change);
  if(contrast>.15){
    vec2 stepDir=change*texel/contrast;
    vec3 along=(texture(frame,uv-.68*stepDir).rgb+texture(frame,uv+.68*stepDir).rgb)*.5;
    c=mix(c,mix(along,(a+b+d+e)*.25,.25),.55);
  }
  c+=mix(.239,.188,day)*texture(halo,uv).rgb;
  c=(c-.4)*1.075+.393;
  c*=1.-v*mix(.83,.64,day);
  c+=vec3(.014,.017,.024);
  c+=.027*(hash(gl_FragCoord.xy+fract(time)*138.)-.5);
  pixel=vec4(c,1.);
}`);
const stadiumLens=pass(`
uniform sampler2D frame,depth;
uniform float focus,aperture;
void main(){
  vec3 c=texture(frame,uv).rgb;
  float z=texture(depth,uv).r;
  float dist=near*far/(far-z*(far-near));
  float blur=aperture*max(0.,1.-focus/dist-.16);
  vec2 stepSize=vec2(1./aspect,1.)*blur;
  if(blur*res.y>.38){
    float total=1.;
    vec2 d=vec2(0,1);
    for(int i=1;i<=26;i++){
      d=mat2(-.73737,.67549,-.67549,-.73737)*d;
      vec2 q=uv+stepSize*d*sqrt(float(i)/26.);
      vec3 v=texture(frame,q).rgb;
      float w=1.+v.b*v.b*1.6;
      c+=v*w;
      total+=w;
    }
    c/=total;
  }
  pixel=vec4(c,1.);
}`);
function render(time){
  const cam=renderStadium(time);
  if(time>8){
    (time<10.5?optical:film).bind(...cam.viewport);
    stadiumLens({...cam,res:cam.viewport,focus:hypot(...sub(ballPosition(time),cam.eye)),aperture:.0068*smooth(8,10.48,time)*(1-smooth(12.3,18.3,time))},
      {frame:stadiumFrame.color,depth:stadiumFrame.z});
  }
  if(time<10.5)renderBar(time,time>8?optical.color:stadiumFrame.color);
  const a=Math.ceil(width/4),b=Math.ceil(height/4);
  aura.bind(a,b);
  bloom({axis:[1/a,0],threshold:.70},{frame:film.color});
  haze.bind(a,b);
  bloom({axis:[0,1/b],threshold:-1},{frame:aura.color});
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.viewport(0,0,width,height);
  finish({time,day:smooth(6,11,time)},{frame:film.color,halo:haze.color});
}
const main=document.querySelector("main"),slider=document.querySelector("input");
const pause=document.querySelector("#pause"), restart=document.querySelector("#restart");
const full=document.querySelector("#full"), clock=document.querySelector("time");
let running=true, dragging=false, position=0, last=0, idleTimer;
function updateUI(){
  slider.value=position;
  clock.textContent="00:"+String(Math.floor(position)).padStart(2,"0");
  slider.style.setProperty("--p",100*position/30+"%");
  slider.setAttribute("aria-valuetext",clock.textContent);
}
function wake(){
  main.classList.remove("idle");
  clearTimeout(idleTimer);
  if(running&&!dragging)idleTimer=setTimeout(()=>main.classList.add("idle"),2400);
}
function play(go){
  if(go&&position>=30)position=0;
  running=go;
  last=performance.now();
  document.querySelector("#symbol").setAttribute("d",go?"M5 4h5v16H5zM14 4h5v16h-5z":"M6 3l15 9-15 9z");
  pause.ariaLabel=go?"Pause":position>=30?"Replay":"Play";
  pause.title=pause.ariaLabel+" (space)";
  wake();
}
function seek(t){
  position=clamp(t,0,30);
  if(position===30||!running)play(false);
  render(position);
  updateUI();
  last=performance.now();
  wake();
}
function tick(now){
  if(running&&!dragging&&!document.hidden){
    if(last)position=min(30,position+max(0,now-last)*.001);
    if(position===30)play(false);
    updateUI();
    render(position);
  }
  last=now;
  requestAnimationFrame(tick);
}
pause.onclick=canvas.onclick=()=>play(!running);
restart.onclick=()=>{seek(0);play(true)};
slider.onpointerdown=e=>{dragging=true;slider.setPointerCapture(e.pointerId);wake()};
slider.onlostpointercapture=()=>{dragging=false;last=performance.now();wake()};
slider.oninput=()=>seek(+slider.value);
const fullscreenElement=()=>document.fullscreenElement||document.webkitFullscreenElement;
if(!main.requestFullscreen&&!main.webkitRequestFullscreen)full.hidden=true;
let noticeTimer;
full.onclick=async()=>{
  try{
    if(fullscreenElement()){
      if(document.exitFullscreen)await document.exitFullscreen();
      else document.webkitExitFullscreen();
    }else if(main.requestFullscreen)await main.requestFullscreen();
    else if(main.webkitRequestFullscreen)main.webkitRequestFullscreen();
  }catch{
    const notice=document.querySelector("output");
    notice.hidden=false;
    notice.textContent="Fullscreen is unavailable in this window.";
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>notice.hidden=true,2400);
  }
};
document.onfullscreenchange=document.onwebkitfullscreenchange=()=>{
  const large=!!fullscreenElement();
  full.ariaLabel=large?"Exit fullscreen":"Enter fullscreen";
  full.title=full.ariaLabel+" (F)";
  full.querySelector("path").setAttribute("d",large?
    "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5":"M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5");
};
document.onvisibilitychange=()=>{last=0};
document.onpointermove=wake;
document.onpointerdown=wake;
document.onkeydown=e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  switch(e.key.toLowerCase()){
    case " ":pause.click();break;
    case "r":restart.click();break;
    case "f":full.click();break;
    case "arrowleft":seek(position-1);break;
    case "arrowright":seek(position+1);break;
    case "home":seek(0);break;
    case "end":seek(30);break;
    default:return;
  }
  e.preventDefault();
};
function resize(){
  if(!main.clientWidth||!main.clientHeight)return;
  aspect=main.clientWidth/main.clientHeight;
  small=main.clientWidth<760||main.clientHeight<480;
  const scale=min(devicePixelRatio||1,sqrt((small?1000000:2200000)/(main.clientWidth*main.clientHeight)));
  canvas.width=width=Math.round(main.clientWidth*scale);
  canvas.height=height=Math.round(main.clientHeight*scale);
  render(position);
}
buildBar();
buildBall();
buildTeam();
buildStadium();
window.onresize=resize;
resize();
wake();
requestAnimationFrame(tick);
