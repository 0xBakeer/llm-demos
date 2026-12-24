import * as T from "./three.js";
// Pelagic comb jellies, seen through the haze behind the specimen.
export function drifters(scene) {
  const group = new T.Group();
  scene.add(group);
  const geom = new T.BufferGeometry(),
    verts = [],
    idx = [];
  const n = 72;
  for (let j = 0; j <= 24; j++)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 6.2831853,
        h = j / 24;
      const k = verts.length / 3;
      verts.push(a, h, -1);
      if (i * j) idx.push(k, k - 1, k - n - 1, k - n - 1, k - 1, k - n - 2);
    }
  for (let s = 0; s < 19; s++)
    for (let j = 0; j <= 32; j++) {
      const k = verts.length / 3;
      for (let side of [-1, 1]) verts.push(s * 2.4, j / 32, side * 0.018);
      if (j) idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  geom.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  geom.setIndex(idx);
  for (let i = 0; i < 11; i++) {
    const mat = new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
      uniforms: {
        time: { value: 0 },
        strength: { value: i === 0 ? 0.52 : i === 1 ? 0.4 : 0.24 },
      },
      vertexShader: `
 uniform float time;
 varying vec3 uvw;
 void main(){
 float a=position.x,h=position.y,flag=position.z;
 float pulse=sin(time*2.5);
 float r=sin(h*1.63)*(.96+.09*pulse);
 vec3 p;
 if(flag<-.5){
 p=vec3(r*cos(a),cos(h*1.62)*(.81-.08*pulse)+.045*sin(a*12.)*pow(h,6.),r*sin(a));
 }else{
 r=(.49+.32*sin(a*32.))*(1.+.13*sin(time*2.5-h*3.));
 p=vec3(r*cos(a)+h*(.56*sin(h*5.-time+a*.5)+.74*sin(time*.8-h*4.))+flag,-h*(1.9+.9*cos(a))-.03,r*sin(a)+h*.46*cos(a+h*6.+time));
 }
 uvw=position;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `
 varying vec3 uvw;
 uniform float strength;
 void main(){
 float a=uvw.x,h=uvw.y;
 float g=uvw.z<-.5?.105+.14*pow(abs(cos(a*6.)),22.)+.32*pow(1.-h,3.)+.66*pow(h,18.):.48*pow(1.-h,1.4);
 gl_FragColor=vec4(.19,.85,1.,g*strength);}`,
    });
    const m = new T.Mesh(geom, mat);
    m.frustumCulled = false;
    group.add(m);
  }
  return (t, yaw, aspect) => {
    group.children.forEach((m, i) => {
      const time = t * (0.54 + 0.03 * i) + i * 21;
      m.material.uniforms.time.value = time;
      let size =
        i === 0 ? 0.46 : i === 1 ? 0.33 : 0.15 + 0.115 * Math.sin(i * 1.9) ** 2;
      let z = -3 - i * 0.76;
      let h = (8 - z) * 0.396;
      let x =
        (i % 2 === 0 ? 1 : -1) *
        (0.49 + 0.38 * Math.sin(i * 13.39 + 0.65) ** 2);
      let y = i === 0 ? -0.12 : i === 1 ? 0.26 : 0.48 * Math.sin(i * 73);
      m.position.set(
        (x + 0.08 * Math.sin(time * 0.49) + 0.11 * Math.sin(yaw + i)) *
          h *
          aspect,
        (y + 0.09 * Math.sin(time * 0.47) - 0.013 * Math.cos(time * 2.5)) * h,
        z,
      );
      m.rotation.set(-0.2, 0.23 * time, 0.38 * Math.sin(0.53 * time + 1));
      m.scale.setScalar(size * Math.min(1, aspect + 0.25));
    });
  };
}
