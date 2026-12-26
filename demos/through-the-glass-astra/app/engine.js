"use strict";
// World space is right-handed. In the stadium distances are metres.
const canvas = document.querySelector("canvas");
const gl = canvas.getContext("webgl2", {
  alpha: false, antialias: false, preserveDrawingBuffer: false, powerPreference: "high-performance"
});
function problem(message) {
  const box = document.querySelector("output");
  box.hidden = false;
  box.textContent = message;
  throw Error(message);
}
if (!gl) problem("This film needs WebGL 2. Please enable graphics acceleration in your browser.");
const {sin, cos, sqrt, abs, PI, hypot, min, max, pow, exp} = Math, TAU=2*PI;
const clamp = (x, a=0, b=1) => max(a,min(b,x));
const mix = (a,b,f) => a+(b-a)*f;
function smooth(a,b,x) {
  const q=clamp((x-a)/(b-a));
  return q*q*(3-2*q);
}
function seed(s) {
  return () => (s=Math.imul(s,1664525)+1013904223>>>0)/4294967296;
}
const add = (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const sub = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const mul = (a,k) => [a[0]*k,a[1]*k,a[2]*k];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm = a => mul(a,1/(hypot(...a)||1));
const blend = (a,b,f) => [mix(a[0],b[0],f),mix(a[1],b[1],f),mix(a[2],b[2],f)];
const up=[0,1,0], right=[1,0,0], front=[0,0,1];
let width, height, aspect, small;
function camera(eye,target,degrees,roll=0,near=.045,far=280) {
  const f=norm(sub(target,eye)), x=norm(cross(f,up)), y=cross(x,f);
  const a=add(mul(x,cos(roll)),mul(y,sin(roll))), b=cross(a,f);
  return {eye, basis:[...a,...b,...f], lens:1/Math.tan(degrees*PI/360), near,far};
}
const header=`#version 300 es
precision highp float;
precision highp int;
uniform float time, aspect, lens, near, far;
uniform mat3 basis;
uniform vec3 eye;
uniform vec2 res;
const float PI=3.14159265;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
vec4 project(vec3 p){
  vec3 q=(p-eye)*basis;
  return vec4(q.xy*vec2(lens/aspect,lens), ((far+near)*q.z-2.*far*near)/(far-near),q.z);
}
vec3 ray(vec2 uv){return normalize(basis*vec3((uv*2.-1.)*vec2(aspect,1.),lens));}
float hash(vec2 p){
  vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
vec2 hash2(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.xx+a.yz)*a.zy);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
`;
const planeVS=`
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
function program(vsrc,fsrc){
  const prog=gl.createProgram();
  function compile(type,src){
    const sh=gl.createShader(type);
    gl.shaderSource(sh,header+src);
    gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) problem(gl.getShaderInfoLog(sh));
    gl.attachShader(prog,sh);
    gl.deleteShader(sh);
  }
  compile(gl.VERTEX_SHADER,vsrc);
  compile(gl.FRAGMENT_SHADER,fsrc);
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) problem(gl.getProgramInfoLog(prog));
  const loc={};
  for(let i=0;i<gl.getProgramParameter(prog,gl.ACTIVE_UNIFORMS);i++){
    const u=gl.getActiveUniform(prog,i);
    loc[u.name]=gl.getUniformLocation(prog,u.name);
  }
  return (params={},textures={})=>{
    gl.useProgram(prog);
    const set=(name,v)=>{
      const l=loc[name];
      if(!l)return;
      if(typeof v==="number") gl.uniform1f(l,v);
      else if(v.length>9)gl.uniformMatrix4fv(l,false,v);
      else if(v.length===9) gl.uniformMatrix3fv(l,false,v);
      else if(v.length===3) gl.uniform3fv(l,v);
      else if(v.length===4) gl.uniform4fv(l,v);
      else gl.uniform2fv(l,v);
    };
    set("aspect",aspect);
    set("res",[width,height]);
    for(const k in params)set(k,params[k]);
    let i=0;
    for(const name in textures){
      gl.activeTexture(gl.TEXTURE0+i);
      gl.bindTexture(gl.TEXTURE_2D,textures[name]);
      gl.uniform1i(loc[name],i++);
    }
  };
}
function pass(src) {
  const use=program(planeVS,"in vec2 uv; out vec4 pixel;\n"+src);
  return (params,textures)=>{
    gl.disable(gl.DEPTH_TEST);
    use(params,textures);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}
function texture(linear=true,wrap=gl.CLAMP_TO_EDGE){
  const tex=gl.createTexture(), t=gl.TEXTURE_2D;
  gl.bindTexture(t,tex);
  for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(t,p,linear?gl.LINEAR:gl.NEAREST);
  for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(t,p,wrap);
  return tex;
}
function target(depth=false){
  const f=gl.createFramebuffer(),color=texture(),z=depth?texture(false):null;
  let w,h;
  return {color,z,bind(x=width,y=height){
    gl.bindFramebuffer(gl.FRAMEBUFFER,f);
    gl.viewport(0,0,x,y);
    if(x===w&&y===h)return;
    w=x;h=y;
    const set=(tex,internal,format,type,attachment)=>{
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,internal,w,h,0,format,type,null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,attachment,gl.TEXTURE_2D,tex,0);
    };
    set(color,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,gl.COLOR_ATTACHMENT0);
    if(z)set(z,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,gl.DEPTH_ATTACHMENT);
  }};
}
function clearDepth() {
  gl.enable(gl.DEPTH_TEST);
  gl.clear(gl.DEPTH_BUFFER_BIT);
}
function additive(on){
  if(on){
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE);
    gl.depthMask(false);
  } else {
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
}

// Indexed meshes with position, normal, albedo and three material-specific parameters.
class Mesh {
  constructor() {
    this.data=[];this.index=[];
    this.vao=gl.createVertexArray();
    this.vertices=gl.createBuffer();this.faces=gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.faces);
    for(let i=0;i<4;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,48,12*i);
    }
    gl.bindVertexArray(null);
  }
  vertex(p,n,c,u=zero){
    this.data.push(...p,...n,...c,...u);
    return this.data.length/12-1;
  }
  quad(a,b,c,d,col,kind=0,s=1,t=1,offset=0){
    const normal=norm(cross(sub(b,a),sub(d,a)));
    const i=this.vertex(a,normal,col,[offset,0,kind]);
    this.vertex(b,normal,col,[s+offset,0,kind]);
    this.vertex(c,normal,col,[s+offset,t,kind]);
    this.vertex(d,normal,col,[offset,t,kind]);
    this.index.push(i,i+1,i+2,i,i+2,i+3);
  }
  box(p,size,c,x=right,y=up,z=front,kind=0){
    const axes=[mul(x,size[0]/2),mul(y,size[1]/2),mul(z,size[2]/2)];
    for(let i=0;i<3;i++)for(let sign of [-1,1]){
      const q=add(p,mul(axes[i],sign)),a=mul(axes[(i+1)%3],sign),b=axes[(i+2)%3];
      this.quad(sub(sub(q,a),b),sub(add(q,a),b),add(add(q,a),b),add(sub(q,a),b),c,kind);
    }
  }
  // Loft a set of elliptical rings along a local axis. Each section gives
  // distance along axis, width radius and optionally depth radius.
  loft(p,y,profile,col,sides=10,x=right,z=front,kind=0){
    let idx=this.data.length/12;
    for(let j=0;j<profile.length;j++){
      const [h,r,s=r]=profile[j],center=add(p,mul(y,h));
      const b=profile[max(0,j-1)],e=profile[min(profile.length-1,j+1)];
      const slope=(b[1]-e[1])/(e[0]-b[0]||.00001);
      for(let i=0;i<sides;i++){
        const a=i*TAU/sides,dx=cos(a),dz=sin(a);
        const point=add(add(center,mul(x,r*dx)),mul(z,s*dz));
        const normal=norm(add(add(mul(x,dx),mul(z,dz*r/(s||.0001))),mul(y,slope)));
        let k=this.vertex(point,normal,col,[i/sides,h,kind]);
        if(j>0){
          const l=idx+(i+1)%sides;
          this.index.push(k,l,l-sides,k,l-sides,k-sides);
        }
      }
      idx+=sides;
    }
  }
  tube(a,b,r,c,sides=6,end=r,kind=0){
    const v=sub(b,a),axis=norm(v),x=norm(cross(axis,abs(axis[2])>.94?up:front));
    this.loft(a,axis,[[0,r],[hypot(...v),end]],c,sides,x,cross(x,axis),kind);
  }
  upload(dynamic=false){
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.vertices);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(this.data),dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
    this.count=this.index.length;
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(this.index),dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.data.length=this.index.length=0;
    return this;
  }
  draw(instances=1){
    gl.bindVertexArray(this.vao);
    gl.drawElementsInstanced(gl.TRIANGLES,this.count,gl.UNSIGNED_INT,0,instances);
    gl.bindVertexArray(null);
  }
}
const zero=[0,0,0];
const meshVS=`
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
layout(location=3) in vec3 info;
out vec3 P,N,C,U;
`;
const meshFS=`
in vec3 P,N,C,U;
out vec4 pixel;
`;
