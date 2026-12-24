import * as T from "./three.js";
const V = T.Vector3,
  sin = Math.sin,
  cos = Math.cos,
  TAU = 2 * Math.PI;
const rand = (a, b) => a + (b - a) * Math.random();
const waterShader = `
varying vec2 v;
uniform float night, time, aspect, turn, pitch;
uniform vec3 tint;
float hash(vec2 p){
 vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 f=fract(p);vec2 i=floor(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}
float fb(vec2 p){return noise(p)*.54+noise(p*2.03)*.26+noise(p*4.04)*.13+noise(p*8.15)*.07;}
void main(){
 vec2 uv=vec2((v.x-.5)*aspect,v.y);
 float t=time*.08;
 float y=clamp(v.y+pitch*.12,0.,1.15);
 float d=1.36-y;
 vec2 p=uv+vec2(.35*sin(turn),0.);
 float x=(p.x-.34)/d+.29;
 float n=fb(vec2(x*7.+t*.42,t));
 float ray=fb(vec2(x*21.-t*.52+n,t*.61));
 float w=(.12+.75*pow(n,2.)+.5*ray*ray+.05*noise(vec2(x*100.+t,t)))*smoothstep(-.25,1.3,y);
 float sun=exp(-length(vec2((p.x-.32)*.92,1.16-y))*2.35);
 vec3 col=vec3(.004,.033,.081)+vec3(.003,.084,.173)*y;
 col+=tint*((w*.57+sun*1.12)*(.16+.96*y)+sun*.32);
 col+=vec3(.2,.52,.57)*pow(sun,2.);
 float wave=fb(vec2((uv.x-.26)*7./d,3./d+t*.35));
 col+=vec3(.35,.76,.9)*(.72+wave)*pow(y,11.)*sun*.62;
 col+=vec3(.4,.8,.82)*smoothstep(.42,.88,wave)*pow(y,22.)*.28;
 float mist=fb(p*3.+t*.18);
 col+=vec3(.003,.06,.113)*mist;
 col*=1.-.53*smoothstep(.22,.81,length(vec2(v.x-.5,v.y-.6)));
 col=mix(col,col*vec3(.25,.135,.32)+vec3(.004,.001,.025),night);
 col+=(hash(gl_FragCoord.xy)-.5)*.014;
 gl_FragColor=vec4(col,1.);
}`;
export function ocean(scene, camera, renderer) {
  const u = {
    night: { value: 0 },
    time: { value: 0 },
    aspect: { value: 1 },
    tint: { value: new V(0.01, 0.45, 0.67) },
    turn: { value: 0 },
    pitch: { value: 0 },
  };
  const sea = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      depthWrite: false,
      depthTest: false,
      vertexShader:
        "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}",
      fragmentShader: waterShader,
    }),
  );
  sea.frustumCulled = false;
  sea.renderOrder = -9999;
  scene.add(sea);
  const layers = new T.Group();
  scene.add(layers);
  const count = 4300,
    dust = new T.BufferGeometry(),
    pos = [],
    extra = [];
  for (let i = 0; i < count; i++) {
    pos.push(rand(-17, 17), rand(-9, 9), rand(-20, 6.6));
    extra.push(rand(0, 6.28), rand(0.5, 2.4), Math.random() ** 3);
  }
  dust.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  dust.setAttribute("params", new T.Float32BufferAttribute(extra, 3));
  const points = new T.Points(
    dust,
    new T.ShaderMaterial({
      uniforms: { time: u.time, ratio: { value: 1 } },
      vertexShader: `attribute vec3 params;uniform float time,ratio;varying float strength,blur;
 void main(){vec3 p=position;float t=time*.3+params.x;
 p.x+=.38*sin(t+p.y)+.4*sin(t*.4+p.z);p.y=mod(9.+p.y+.09*time*params.y,18.)-9.;
 vec4 mv=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mv;
 float dist=-mv.z;blur=1.-smoothstep(1.,6.,dist);
 strength=(.33+.96*params.z)*(.6+.35*sin(t*3.+p.x))*smoothstep(0.,6.,dist)*(1.-smoothstep(12.,28.,dist));
 gl_PointSize=ratio*clamp((params.y+blur*4.)*16./dist,1.,24.);}`,
      fragmentShader: `varying float strength,blur;void main(){float r=length(gl_PointCoord-.5)*2.;
 gl_FragColor=vec4(vec3(.59,.9,1.),strength*((1.-smoothstep(0.,1.,r))*.7+.4*exp(-r*r*16.)));}`,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  points.renderOrder = 90;
  layers.add(points);
  // Schooling lanternfish. Body and tail share a deforming centerline.
  const body = new T.BufferGeometry(),
    verts = [],
    idx = [],
    colors = [];
  function ring(x, h, w, k) {
    const start = verts.length / 3;
    for (let j = 0; j < 8; j++) {
      const a = (j * TAU) / 8;
      verts.push(x, h * sin(a), w * cos(a));
      colors.push(k * (0.65 - 0.3 * sin(a) + 0.32 * cos(a * 2)));
      if (start > 0) {
        let a = start + j,
          b = start + ((j + 1) % 8);
        idx.push(a, b, a - 8, b, b - 8, a - 8);
      }
    }
  }
  ring(-0.64, 0.148, 0.01, 0.58);
  ring(-0.48, 0.085, 0.014, 0.61);
  ring(-0.35, 0.034, 0.022, 0.7);
  ring(-0.12, 0.11, 0.08, 0.91);
  ring(0.16, 0.145, 0.096, 1);
  ring(0.32, 0.107, 0.079, 1.2);
  ring(0.49, 0.005, 0.01, 0.99);
  body.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  body.setAttribute("shade", new T.Float32BufferAttribute(colors, 1));
  body.setIndex(idx);
  const fish = new T.InstancedMesh(
    body,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { time: u.time },
      vertexShader: `uniform float time;attribute float shade;varying vec3 col;
 void main(){
 vec3 p=position;float i=float(gl_InstanceID);
 p.z+=sin(time*(7.+mod(i,5.))+i+p.x*5.)*pow(.54-p.x,2.)*.13;
 vec4 mv=modelViewMatrix*instanceMatrix*vec4(p,1.);
 float depth=smoothstep(8.,20.,-mv.z);
 vec3 pigment=mix(vec3(.16,.56,.67),vec3(.69,.94,.98),.5+.5*sin(i*3.1+time*1.9));
 col=mix(pigment*shade,vec3(.016,.11,.19),.19+depth*.75);
 gl_Position=projectionMatrix*mv;}`,
      fragmentShader:
        "varying vec3 col;void main(){gl_FragColor=vec4(col,1.);}",
    }),
    184,
  );
  fish.frustumCulled = false;
  layers.add(fish);
  const school = Array.from({ length: fish.count }, (_, i) => ({
    phase: rand(0, TAU),
    spread: rand(0.35, 1.4),
    size: rand(0.11, 0.29),
    p: new V(),
    angle: 0,
  }));
  const dummy = new T.Object3D(),
    goal = new V(),
    temp = new V();
  const preyCount = 260,
    food = new T.BufferGeometry(),
    seeds = [];
  for (let i = 0; i < preyCount; i++)
    seeds.push(rand(-1, 1), rand(-1, 1), rand(-1, 1));
  food.setAttribute("position", new T.Float32BufferAttribute(seeds, 3));
  const cloud = new T.Points(
    food,
    new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      uniforms: { age: { value: 0 }, ratio: { value: 1 } },
      vertexShader: `uniform float age,ratio;varying float alpha;
 void main(){float k=length(position);vec3 p=position*(.04+sqrt(age)*.73);
 p.y+=age*(.1+.2*k);p.x+=.19*sin(age*3.+position.z*15.);vec4 mv=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mv;gl_PointSize=(6.+7.*k)*ratio;
 alpha=(.6+.4*sin(age*6.+position.x*40.))*(1.-smoothstep(1.+k,4.+k,age));}`,
      fragmentShader: `varying float alpha;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(.55,1.,.75,alpha*(exp(-d*d*96.)+.24*exp(-d*d*12.)));}`,
    }),
  );
  cloud.frustumCulled = false;
  cloud.renderOrder = 100;
  cloud.visible = false;
  layers.add(cloud);
  let start = -100;
  function feed(x, y, t) {
    const dist = 5.1;
    const unit = dist * Math.tan((camera.fov * Math.PI) / 360);
    goal.set(x * unit * camera.aspect, y * unit, 8 - dist);
    cloud.position.copy(goal);
    cloud.visible = true;
    start = t;
  }
  function update(t, dt, turn, pitch, theme) {
    const age = t - start,
      r = renderer.getPixelRatio();
    u.time.value = t;
    u.aspect.value = camera.aspect;
    u.turn.value = turn;
    u.pitch.value = pitch;
    u.tint.value.lerp(theme, 1 - Math.exp(-dt * 2));
    cloud.material.uniforms.age.value = age;
    cloud.material.uniforms.ratio.value = r;
    cloud.visible = age < 6;
    points.material.uniforms.ratio.value = r;
    for (let i = 0; i < school.length; i++) {
      const a = school[i],
        b = Math.floor(i / 46),
        s = a.phase,
        q = a.spread,
        f = b % 2 ? 1 : -1;
      const theta = t * 0.092 + b * 1.63 + 0.2 * s;
      temp.set(
        10 * sin(theta) + s - 3,
        1.75 * cos(theta * 1.8) +
          f * 1.62 +
          q * cos(s) +
          0.16 * sin(t * 1.6 + i),
        -7 + b * 1.56 + sin(s) * q * 1.7,
      );
      temp.x += 0.4 * sin(turn);
      temp.y += pitch;
      const feeding = age < 5.5 && i % 4 === 0;
      if (feeding) {
        const spin = s + f * age * (1.9 + q * 0.5);
        temp.set(
          goal.x + q * 0.76 * cos(spin),
          goal.y + 0.24 * age + q * 0.55 * sin(spin) + 0.11 * sin(i + t * 2),
          goal.z - 0.35 + sin(spin) * 0.72,
        );
      }
      if (!a.ready) {
        a.p.copy(temp);
        a.ready = true;
      }
      temp.sub(a.p);
      const step = Math.min(
        1 - Math.exp(-dt * (feeding ? 3 : 0.82)),
        (dt * (feeding ? 10 : 4)) / (temp.length() + 0.00001),
      );
      a.p.addScaledVector(temp, step);
      dummy.position.copy(a.p);
      dummy.rotation.order = "YXZ";
      dummy.rotation.set(
        0,
        Math.atan2(-temp.z, temp.x),
        Math.atan2(temp.y, Math.hypot(temp.x, temp.z)),
        "YZX",
      );
      dummy.scale.setScalar(a.size * (feeding ? 0.72 : 1));
      dummy.updateMatrix();
      fish.setMatrixAt(i, dummy.matrix);
    }
    fish.instanceMatrix.needsUpdate = true;
  }
  return { update, feed, night: u.night };
}
