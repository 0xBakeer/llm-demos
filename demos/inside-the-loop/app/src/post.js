// Inside the Loop — post-processing: DoF, bloom, filmic output, subtle lens grade, adaptive resolution.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  name: 'LoopGradeShader',
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.34 },
    uAberration: { value: 0.0022 }, uGrain: { value: 0.014 }, uFade: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    precision highp float;
    uniform sampler2D tDiffuse; uniform float uTime, uVignette, uAberration, uGrain, uFade;
    varying vec2 vUv;
    void main(){
      vec2 uv = vUv;
      vec2 d = uv - 0.5;
      float r2 = dot(d, d);
      // very gentle radial chromatic split
      vec2 off = d * (0.35 + r2 * 2.6) * uAberration;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + off).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - off).b;
      // filmic colour polish: cool shadows, warm highlights, gentle saturation
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 1.07);
      col = mix(col, col * vec3(1.025, 1.0, 0.972), smoothstep(0.35, 1.0, l));
      col = mix(col * vec3(0.975, 0.995, 1.035), col, smoothstep(0.0, 0.38, l));
      col = (col - 0.5) * 1.025 + 0.5;
      // vignette
      float vig = smoothstep(0.92, 0.22, sqrt(r2) * 1.12);
      col *= mix(1.0, vig, uVignette);
      // fine animated grain
      float n = fract(sin(dot(uv * vec2(1920.0, 1080.0) + vec2(uTime * 71.3, uTime * 37.9), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += n * uGrain * (1.0 - 0.55 * l);
      col = mix(col, vec3(0.0), uFade);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.maxScale = Math.min(window.devicePixelRatio || 1, 1.5);
    this.scale = this.maxScale;
    this.w = 1; this.h = 1;
    this.fps = 60; this.ms = 16.7;
    this.emaMs = 16.7; this.lowTimer = 0; this.highTimer = 0;
    this.dofEnabled = true;
    this.autoQuality = true;

    const w = window.innerWidth, h = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(Math.floor(w * this.scale), Math.floor(h * this.scale), {
      type: THREE.HalfFloatType, samples: 4, depthBuffer: true,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(this.scale);
    this.composer.setSize(w, h);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.bokehPass = new BokehPass(scene, camera, { focus: 60, aperture: 0.00004, maxblur: 0.0034 });
    this.bokehPass.enabled = true;
    this.composer.addPass(this.bokehPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w * this.scale, h * this.scale), 0.28, 0.42, 1.14);
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);

    this.w = w; this.h = h;
  }

  setDofEnabled(v) {
    this.dofEnabled = !!v;
    this.bokehPass.enabled = this.dofEnabled;
    if (this.dofEnabled) this.bokehPass.enabled = true;
  }
  setFocus(dist) {
    this.bokehPass.uniforms.focus.value = Math.max(4, dist);
  }
  setAperture(aperture, maxblur) {
    this.bokehPass.uniforms.aperture.value = aperture;
    if (maxblur !== undefined) this.bokehPass.uniforms.maxblur.value = maxblur;
  }
  setSize(w, h) {
    this.w = w; this.h = h;
    this._applyScale();
  }
  _applyScale() {
    const w = this.w, h = this.h;
    // cap internal pixels around 3.6M
    let s = this.scale;
    const px = w * h * s * s;
    if (px > 3.7e6) s *= Math.sqrt(3.7e6 / px);
    this.composer.setPixelRatio(s);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(Math.max(2, Math.floor(w * s)), Math.max(2, Math.floor(h * s)));
    this.renderScaleEffective = s;
  }
  update(dt) {
    // adaptive resolution based on smoothed frame time
    this.emaMs = this.emaMs * 0.94 + dt * 1000 * 0.06;
    this.ms = dt * 1000; this.fps = 1 / Math.max(dt, 1e-4);
    if (this.autoQuality) {
      if (this.emaMs > 21.5) { this.lowTimer += dt; this.highTimer = 0; } else if (this.emaMs < 14.5) { this.highTimer += dt; this.lowTimer = 0; } else { this.lowTimer = 0; this.highTimer = 0; }
      if (this.lowTimer > 1.6 && this.scale > 0.58 * this.maxScale) {
        this.scale = Math.max(0.58 * this.maxScale, this.scale * 0.88); this.lowTimer = 0; this._applyScale();
      } else if (this.highTimer > 5.0 && this.scale < this.maxScale - 0.01) {
        this.scale = Math.min(this.maxScale, this.scale * 1.08); this.highTimer = 0; this._applyScale();
      }
    }
  }
  render(time, focus, fade = 0) {
    this.gradePass.uniforms.uTime.value = time;
    this.gradePass.uniforms.uFade.value = fade;
    if (this.dofEnabled) this.setFocus(focus);
    this.composer.render();
  }
  setBloom(strength, radius, threshold) {
    if (strength !== undefined) this.bloomPass.strength = strength;
    if (radius !== undefined) this.bloomPass.radius = radius;
    if (threshold !== undefined) this.bloomPass.threshold = threshold;
  }
}
