# Origami Metamorphosis

Sunlit WebGL2 Japanese gallery built from scratch with closed-form rigid-fold Miura-Ori canopy kinematics, 132 hinged washi cranes with 3D boid murmuration, Waterbomb geodesic bloom with a gold stamen and scalloped rim, concentric pleated hyperbolic saddle, two-sided fiber/foil paper shaders, PCF shadows, ribbon crease blueprints, and three gallery themes.

![Origami Metamorphosis preview](preview.webp)

## Features

- Four live kinematic modes: closed-form rigid-fold Miura-Ori Canopy with pointer ripples and radial waves, 132 hinged washi cranes with 3D boid murmuration, Waterbomb Geodesic Bloom with gold stamen and scalloped rim, and concentric pleated Hyperbolic Saddle.
- Two-sided fibrous paper and brushed metallic foil GLSL shaders, PCF shadow mapping, procedural travertine gallery with shoji screen, volumetric sunbeams, floating dust motes, and ribbon crease lines.
- Mountain/valley Crease Blueprint overlay, 0–100% fold phase scrubber, auto-breathe toggle, wind and tempo sliders, three gallery lighting themes, and hideable frosted corner dock.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Flash (Preview)` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-flash` |
| Quantization | `Cloud API` |
| Context window | 1,048,576 tokens |
| Hardware | Cloud API |
| Agent harness | Mistral Vibe CLI |
| Reasoning effort | `max` |
| Finished | `2026-12-25T12:03:42Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 142 |
| Total wall time | 53m 17s (3196.8 s) |
| Output tokens | 319,299 |
| Prompt tokens | 38,678,396 (93.6% prefix cache hit) |
| Output code | 7 files, 4,462 lines, 131.5 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/main.js`, `app/js/math.js`, `app/js/origami.js`, `app/js/renderer.js`, `app/package.json`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/origami-metamorphosis-mistral-5-flash/app/index.html
```
