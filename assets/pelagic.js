// A small camera rig around the original Pelagic scene. The standalone app keeps
// its own controls, camera and render loop.
import * as T from "../demos/pelagic/app/three.js";
import { ocean } from "../demos/pelagic/app/sea.js";
import { drifters } from "../demos/pelagic/app/drifters.js";
import { makeJelly } from "../demos/pelagic/app/jelly.js";
import { makeRay } from "../demos/pelagic/app/ray.js";
import { makeDrake } from "../demos/pelagic/app/drake.js";

export function mount(canvas, motion) {
  const renderer = new T.WebGLRenderer({canvas, antialias: true, powerPreference: "low-power"});
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(43, 1, .05, 95);
  camera.position.z = 8;
  const sea = ocean(scene, camera, renderer);
  const drift = drifters(scene);
  scene.add(new T.HemisphereLight(0xfffaff, 0x699aff, 1.8));
  for (const [x, y, z, color, strength] of [[4, 7, 3, 0xffebdc, 2.2], [-3, 1, -4, 0x5dffff, 2.8]]) {
    const light = new T.DirectionalLight(color, strength);
    light.position.set(x, y, z);
    scene.add(light);
  }

  const species = [
    {name: "Ember veil", create: makeJelly, tilt: -.52, pitch: -.23, scale: 1.19},
    {name: "Glasswing", create: makeRay, tilt: -.24, pitch: .59, scale: .94},
    {name: "Ribbon drake", create: makeDrake, tilt: .16, pitch: .09, scale: .98},
  ];
  const pivot = new T.Group();
  scene.add(pivot);
  const tint = new T.Vector3(.025, .49, .72);
  let index = 0, time = 3.2, last = 0, frameId, yaw = 0, target = 0;
  let visible = false, paused = motion.matches, blocked = false;
  const pause = document.querySelector("#pause");
  const controls = document.querySelector("#creatures");

  function draw(dt = 0) {
    time += dt;
    yaw += (target - yaw) * (1 - Math.exp(-dt * 4));
    const s = species[index];
    s.model.update(time);
    const fit = Math.min(1, camera.aspect * (index ? .77 : .97));
    pivot.scale.setScalar(s.scale * fit);
    pivot.position.y = (index ? -.05 : -.45) + .09 * Math.sin(time);
    pivot.rotation.set(s.pitch + .065 * Math.sin(time * .71),
      yaw + (index ? .32 * Math.sin(time * .45) : .15 * time),
      s.tilt + .085 * Math.sin(time * .81));
    drift(time, yaw, camera.aspect);
    sea.update(time, dt, yaw, 0, tint);
    renderer.render(scene, camera);
  }

  function tick(now) {
    frameId = requestAnimationFrame(tick);
    if (now - last < 1000 / 30 - 1) return;
    draw(Math.min(.06, (now - last) / 1000));
    last = now;
  }

  function sync() {
    cancelAnimationFrame(frameId);
    pause.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
    pause.querySelector("use").setAttribute("href", paused ? "#play" : "#stop");
    if (visible && !paused && !blocked && !document.hidden) {
      last = performance.now();
      frameId = requestAnimationFrame(tick);
    }
  }

  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(1400000 / (w*h))));
    renderer.setSize(w, h, false);
    draw();
  }

  function select(step) {
    index = (index + step + species.length) % species.length;
    const s = species[index];
    s.model ??= s.create();
    pivot.clear().add(s.model.group);
    document.querySelector("#species").textContent = s.name;
    size();
    if (step && !motion.matches) canvas.animate(
      [{transform: "translateX(" + step * 22 + "px) scale(1.06)"}, {transform: "none"}],
      {duration: 450, easing: "ease-out"}
    );
  }

  select(0);
  controls.hidden = false;
  canvas.classList.add("ready");
  document.querySelector("#prev").onclick = () => select(-1);
  document.querySelector("#next").onclick = () => select(1);
  pause.onclick = () => { paused = !paused; sync(); };
  motion.onchange = () => { paused = motion.matches; sync(); };
  canvas.onpointermove = e => {
    if (!paused) target = (e.offsetX / canvas.clientWidth - .5) * 1.5;
  };
  canvas.onpointerleave = () => { target = 0; };
  canvas.onclick = e => {
    if (!paused) sea.feed(2 * e.offsetX / canvas.clientWidth - 1, 1 - 2 * e.offsetY / canvas.clientHeight, time);
  };
  new ResizeObserver(size).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(canvas);
  document.addEventListener("visibilitychange", sync);
  const checkDialogs = () => {
    blocked = !!document.querySelector("dialog[open]");
    sync();
  };
  new MutationObserver(checkDialogs).observe(document.body, {subtree: true, attributeFilter: ["open"]});
  checkDialogs();
  canvas.addEventListener("webglcontextlost", () => {
    paused = true;
    sync();
    controls.hidden = true;
    canvas.classList.remove("ready");
  });
}
