import { wake } from "./wake.js";
import { drifters } from "./drifters.js";
import * as T from "./three.js";
import { ocean } from "./sea.js";
import { makeJelly } from "./jelly.js";
import { makeRay } from "./ray.js";
import { makeDrake } from "./drake.js";
const $ = (s) => document.querySelector(s),
  canvas = $("canvas"),
  sin = Math.sin,
  cos = Math.cos,
  clamp = T.MathUtils.clamp;
for (let i = 0; i < 14; i++)
  $("#mark").innerHTML +=
    '<path d="M20 2C31 10 34 21 20 24C15 25 12 20 16 15" transform="rotate(' +
    (i * 360) / 14 +
    ' 20 20)"/>';
let renderer;
try {
  renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
} catch (e) {
  $("#failure").hidden = false;
  throw e;
}
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(43, 1, 0.05, 95);
camera.position.z = 8;
const sea = ocean(scene, camera, renderer);
const drift = drifters(scene);
scene.add(new T.HemisphereLight(0xfffaff, 0x699aff, 1.8));
for (const [x, y, z, c, k] of [
  [4, 7, 3, 0xffebdc, 2.2],
  [-3, 1, -4, 0x5dffff, 2.8],
]) {
  const a = new T.DirectionalLight(c, k);
  a.position.set(x, y, z);
  scene.add(a);
}
const specs = [
  [
    "Ember veil",
    "A pulse travels around the rim of the bell before it reaches the trailing ribbons. Look up through the canopy to see the warm glow at its center.",
    "Drifter • Twilight zone",
    new T.Vector3(0.025, 0.51, 0.73),
    makeJelly,
  ],
  [
    "Glasswing",
    "Each wave moves from the shoulders to the wingtips. Turn the ray around to follow the movement along its long, slender tail.",
    "Glider • Open water",
    new T.Vector3(0.025, 0.59, 0.56),
    makeRay,
  ],
  [
    "Ribbon drake",
    "Watch the curve behind the head pass down the spine. The delicate fins follow a moment later, like silk drawn through water.",
    "Reef dweller • Outer slopes",
    new T.Vector3(0.17, 0.34, 0.73),
    makeDrake,
  ],
];
const creatures = specs.map((s) => {
  const a = s[4]();
  a.pivot = new T.Group();
  a.pivot.add(a.group);
  scene.add(a.pivot);
  return a;
});
let selected = 0,
  zoom = 1,
  zt = 1,
  yaw = 0,
  yt = 0,
  pitch = 0,
  pt = 0,
  t = 0,
  last = performance.now(),
  reduced = matchMedia("(prefers-reduced-motion: reduce)").matches,
  paused = reduced;
const mobile = () => camera.aspect < 0.86;
function size() {
  const w = innerWidth,
    h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(
    Math.min(2, devicePixelRatio, Math.sqrt(3900000 / (w * h))),
  );
  renderer.setSize(w, h);
}
size();
addEventListener("resize", size);
const trail = wake(scene, renderer);
let night = 0,
  afterDark = false;
$("#night").onclick = () => {
  afterDark = !afterDark;
  $("#night").setAttribute("aria-pressed", String(afterDark));
  $("#night").title = afterDark ? "Day dive (N)" : "Night dive (N)";
  $("#night svg").innerHTML = afterDark
    ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>'
    : '<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/><path d="M17 3v5m-2.5-2.5h5"/>';
};
function select(i, dir) {
  selected = (i + 3) % 3;
  const s = specs[selected];
  $("h1").textContent = s[0];
  $("#notes h2").textContent = s[0];
  $("#notes p").textContent = s[1];
  $("#notes small").textContent = s[2];
  $("#counter b").textContent = "0" + (selected + 1);
  $("#progress i").style.transform = "translateX(" + selected * 100 + "%)";
  if (dir && !reduced)
    $("h1").animate(
      [
        { opacity: 0, transform: "translateY(12px)" },
        { opacity: 1, transform: "translateY(0px)" },
      ],
      { duration: 480 },
    );
  yt = pt = 0;
  zt = 1;
  creatures.forEach((a, j) => {
    if (j === selected) {
      a.x = dir && !reduced ? dir * 10 : 0;
      a.pivot.visible = true;
    }
    a.to = j === selected ? 0 : -dir * 11;
    if (!dir || reduced) a.pivot.visible = j === selected;
  });
}
select(0, 0);
$("#next").onclick = () => select(selected + 1, 1);
$("#prev").onclick = () => select(selected - 1, -1);
function pause(value) {
  paused = value;
  const b = $("#play"),
    label = paused ? "Play" : "Pause";
  b.title = label + " (space)";
  b.setAttribute("aria-label", label);
  b.querySelector("svg").innerHTML = paused
    ? '<path fill="currentColor" d="M7 5l11 7-11 7Z"/>'
    : '<path d="M9 6v12M15 6v12" stroke-width="3"/>';
}
pause(paused);
$("#play").onclick = () => pause(!paused);
const closeNotes = () => {
  $("#notes").hidden = true;
  $("#info").setAttribute("aria-expanded", "false");
};
$("#info").onclick = () => {
  if ($("#notes").hidden) {
    $("#notes").hidden = false;
    $("#info").setAttribute("aria-expanded", "true");
  } else closeNotes();
};
const full = $("#full");
if (!document.fullscreenEnabled) full.hidden = true;
full.onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener("fullscreenchange", () => {
  let active = !!document.fullscreenElement;
  full.title = active ? "Exit fullscreen (F)" : "Fullscreen (F)";
  full.setAttribute("aria-label", active ? "Exit fullscreen" : "Fullscreen");
  full
    .querySelector("path")
    .setAttribute(
      "d",
      active
        ? "M4 10h6V4m4 0v6h6m0 4h-6v6m-4 0v-6H4"
        : "M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6",
    );
});
function feed(x, y) {
  if (paused) pause(false);
  sea.feed(x, y, t);
}
$("#feed").onclick = () => feed(0.5 * Math.sin(t * 1.7), 0.12);
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === "ArrowRight") $("#next").click();
  if (e.key === "ArrowLeft") $("#prev").click();
  if (e.code === "Space" && document.activeElement.tagName !== "BUTTON") {
    e.preventDefault();
    pause(!paused);
  }
  if (e.key === "Escape") closeNotes();
  if (e.key === "n") $("#night").click();
  if (e.key === "f") full.click();
  if (e.key === "0") ((yt = pt = 0), (zt = 1));
  if (e.key === "+" || e.key === "=") zt = clamp(zt * 1.2, 0.53, 2.1);
  if (e.key === "-") zt = clamp(zt / 1.2, 0.53, 2.1);
});
const touches = new Map();
let moved = false,
  dist = 0;
function pinch() {
  const [a, b] = [...touches.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
}
canvas.onpointerdown = (e) => {
  closeNotes();
  document.activeElement.blur();
  canvas.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = touches.size > 1;
  if (touches.size === 2) dist = pinch();
};
canvas.onpointermove = (e) => {
  if (afterDark && !paused)
    trail.ripple(
      (e.clientX / innerWidth) * 2 - 1,
      1 - (e.clientY / innerHeight) * 2,
      t,
    );
  const p = touches.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  if (!moved && Math.hypot(dx, dy) < 4) return;
  moved = true;
  p.x = e.clientX;
  p.y = e.clientY;
  if (touches.size === 2) {
    const n = pinch();
    zt = clamp((zt * n) / Math.max(1, dist), 0.53, 2.1);
    dist = n;
  } else {
    yt += dx * 0.008;
    pt = clamp(pt + dy * 0.007, -1.23, 1.23);
  }
};
canvas.onpointercancel = (e) => touches.delete(e.pointerId);
canvas.onpointerup = (e) => {
  touches.delete(e.pointerId);
  if (!moved)
    feed((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
};
canvas.onwheel = (e) => {
  e.preventDefault();
  zt = clamp(zt * Math.exp(-e.deltaY * 0.0012), 0.53, 2.1);
};
function frame(now) {
  const dt = Math.min(0.06, (now - last) / 1000);
  last = now;
  if (!paused) t += dt;
  let f = reduced ? 1 : 1 - Math.exp(-dt * 9);
  zoom += (zt - zoom) * f;
  yaw += (yt - yaw) * f;
  pitch += (pt - pitch) * f;
  night += (Number(afterDark) - night) * (reduced ? 1 : 1 - Math.exp(-dt * 3));
  trail.animate(t, night, camera.aspect);
  sea.night.value = night;
  drift(t, yaw, camera.aspect);
  sea.update(t, paused ? 0 : dt, yaw, pitch, specs[selected][3]);
  creatures.forEach((a, j) => {
    if (!a.pivot.visible) return;
    a.x += (a.to - a.x) * (reduced ? 1 : 1 - Math.exp(-dt * 4.4));
    if (j !== selected && Math.abs(a.x - a.to) < 0.14) {
      a.pivot.visible = false;
      return;
    }
    a.update(t);
    const pivot = a.pivot;
    const fit = Math.min(
      mobile() ? 0.76 : 1,
      camera.aspect * [1.47, 0.7, 0.68][j],
    );
    pivot.scale.setScalar(zoom * fit * [0.94, 0.97, 0.92][j]);
    pivot.rotation.set(
      pitch + [-0.18, 0.52, 0.06][j] + 0.085 * sin(t * 0.71),
      yaw + [0.19 * t, -0.28 + 0.36 * sin(t * 0.42), 0.25 * sin(t * 0.63)][j],
      [-0.18, 0.03, 0.07][j] + 0.105 * sin(t * 0.81),
      "XYZ",
    );
    pivot.position.set(
      a.x * (camera.aspect + 0.3) * 0.65 +
        0.13 * sin(t * 0.67) +
        (mobile() ? 0 : 0.22),
      (mobile() ? 0.43 : 0.09) + 0.115 * sin(t * 1.5),
      0,
    );
  });
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
