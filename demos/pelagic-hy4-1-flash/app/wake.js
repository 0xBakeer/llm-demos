import * as T from "./three.js";
// Short-lived flashes of bioluminescence around a moving pointer.
export function wake(scene, renderer) {
  const count = 1400,
    geo = new T.BufferGeometry();
  const loc = new T.BufferAttribute(new Float32Array(count * 3).fill(-10), 3),
    seed = new T.BufferAttribute(
      Float32Array.from({ length: count * 3 }, () => Math.random()),
      3,
    );
  geo.setAttribute("position", loc);
  geo.setAttribute("seed", seed);
  const mat = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      time: { value: 0 },
      pixel: { value: 1 },
      aspect: { value: 1 },
      light: { value: 0 },
    },
    vertexShader: `uniform float time,pixel,aspect,light;attribute vec3 seed;varying float strength;varying vec3 tone;
 void main(){
 float age=time-position.z;
 float phase=seed.x*6.283+age*2.;
 vec2 amp=vec2(1./aspect,1.)*(.018+.12*age)*seed.y;
 vec2 xy=position.xy+amp*vec2(cos(phase),sin(phase))+vec2(0.,age*.056);
 gl_Position=vec4(xy,0.,1.);
 gl_PointSize=(2.+14.*pow(seed.z,4.))*pixel;
 tone=mix(vec3(.13,.5,1.),vec3(.31,1.,.72),seed.y);
 strength=light*(1.-smoothstep(.0,1.65,age))*(.48+.38*sin(11.*age+phase));}`,
    fragmentShader: `varying float strength;varying vec3 tone;
 void main(){vec2 p=gl_PointCoord-.5;float r=dot(p,p);gl_FragColor=vec4(tone,strength*(exp(-r*48.)+.22*exp(-r*14.)));}`,
  });
  const swarm = new T.Points(geo, mat);
  swarm.frustumCulled = false;
  swarm.renderOrder = 200;
  scene.add(swarm);
  let idx = 0,
    x = 0,
    y = 0,
    last = -5;
  function ripple(a, b, t) {
    const length = Math.hypot(x - a, y - b);
    if (t - last > 0.12 || length > 0.45) {
      x = a;
      y = b;
    }
    const n = Math.min(45, 5 + Math.floor(length * 360));
    for (let j = 0; j < n; j++) {
      loc.setXYZ(idx, x + ((a - x) * j) / n, y + ((b - y) * j) / n, t);
      idx = (idx + 1) % count;
    }
    x = a;
    y = b;
    last = t;
    loc.needsUpdate = true;
  }
  function animate(t, night, aspect) {
    swarm.visible = night > 0.01 && t - last < 1.7;
    mat.uniforms.time.value = t;
    mat.uniforms.light.value = night;
    mat.uniforms.aspect.value = aspect;
    mat.uniforms.pixel.value = renderer.getPixelRatio();
  }
  return { ripple, animate };
}
