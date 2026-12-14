# Inside the Loop — How AI Thinks Twice

Step into a miniature clockwork island inside an AI model and follow a glowing sphere of information through seven short chapters. A circular railway visits the same twelve middle workshops three times, revealing how a looped language model such as Inkling 2 Mini reuses its layers — then unlock seven hands-on experiments and a responsive procedural soundtrack.

![Inside the Loop — How AI Thinks Twice preview](preview.webp)

## Features

- Seven-chapter guided story (118.5 s, 27 beats) follows one ambiguous question — "A bat is hanging upside down inside a cave. What kind of bat is it?" — past a living bat and a wooden baseball bat, through the 6 entrance + 12 reused middle × 3 journeys + 6 exit layer architecture, to a flying answer.
- A fully procedural miniature world built with Three.js r180 and custom GLSL: floating islands, brass-and-glass clockwork stations, rotating gears, transparent tubes, tiny robotic workers and flying couriers, a mechanical courier with six gated notebook stops, plus HDR bloom, depth of field, cinematic grading, instanced crowds of trees and particles, and adaptive resolution.
- Seven free-exploration experiments after the story: 1–5 journeys, three roller-coaster follow cameras, a physical loop-to-straight railway transformation, previous-journey clue toggle, four new ambiguous-word question pairs with animated 3D miniatures, X-ray mode, and slow motion with station-by-station stepping.
- Adaptive procedural Web Audio soundtrack "Clockwork Skylark" with eight story/exploration moods, generative music-box bells, pad, sub bass, runtime convolution reverb and mute control — no audio files, unlocked by the first click, tap or key press.
- Includes an optional "For curious minds" drawer with technical vocabulary and explicit scientific caveats, verified by 77/77 interaction checks, 17/17 soundtrack checks and a full 118.5 s automated playback with zero console errors. File and line counts include the local unminified Three.js r180 distribution and 15 addon modules.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `DeepSeek-V4.1-Flash-1214` |
| Deployment | `cloud` |
| Provider | DeepSeek |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | OpenCode (standalone) |
| Finished | `2026-12-14` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 5 |
| Output code | 32 files, 92,114 lines, 2593.6 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (640x360 CI smoke; 1600x900 interaction run) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/THREE-LICENSE.txt`, `app/addons/controls/OrbitControls.js`, `app/addons/geometries/RoundedBoxGeometry.js`, `app/addons/postprocessing/BokehPass.js`, `app/addons/postprocessing/EffectComposer.js`, `app/addons/postprocessing/MaskPass.js`, `app/addons/postprocessing/OutputPass.js`, `app/addons/postprocessing/Pass.js`, `app/addons/postprocessing/RenderPass.js`, `app/addons/postprocessing/ShaderPass.js`, `app/addons/postprocessing/UnrealBloomPass.js`, `app/addons/shaders/BokehShader.js`, `app/addons/shaders/CopyShader.js`, `app/addons/shaders/LuminosityHighPassShader.js`, `app/addons/shaders/OutputShader.js`, `app/addons/utils/BufferGeometryUtils.js`, `app/index.html`, `app/src/core.js`, `app/src/creatures.js`, `app/src/factory.js`, `app/src/island.js`, `app/src/kit.js`, `app/src/main.js`, `app/src/music.js`, `app/src/orb.js`, `app/src/post.js`, `app/src/questions.js`, `app/src/route.js`, `app/src/sky.js`, `app/src/world.js`, `app/three.core.js`, `app/three.module.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/inside-the-loop/app/index.html
```
