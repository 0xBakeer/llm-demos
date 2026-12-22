# Ferrofluid Sculptor

Real-time WebGL2 SDF-raymarched magnetic ferrofluid studio with 32-step secondary reflections, 4 morphing field modes (Rosensweig Crown, Spiral Vortex, Crystalline Lattice, Zero-G Levitation), 4 liquid-metal PBR materials, interactive magnetic attractor probe, persistent North/South orbs with Bézier liquid bridges, depth-tested 3D RK4 flux ribbons, EM Surge, and HDR bloom.

![Ferrofluid Sculptor preview](preview.webp)

## Features

- Unified cylinder-bounded WebGL2 SDF raymarcher (160 steps + 8x bisection + real 32-step secondary reflection ray) inside a brushed anodized titanium containment dish with glowing stator coils.
- Four smooth-morphing electromagnetic modes: Rosensweig Crown, Spiral Vortex, Crystalline Lattice, and Zero-G Levitation (lifts free into a 26-axis spiked hovering sphere).
- Four liquid-metal materials (Obsidian Mercury, Iridescent Bismuth thin-film interference, Molten Gold, Plasma Cobalt) rendered through an RGBA16F HDR bloom + ACES Filmic pipeline.
- Interactive magnetic probe hover/drag crown pull, click-to-spawn persistent North/South orbs with 5-segment Bézier liquid bridges, depth-tested 3D RK4 flux-line ribbons, and EM Surge pulses.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Gemini 4 Helium` |
| Deployment | `cloud` |
| Provider | Google DeepMind |
| Checkpoint | `gemini-4-helium` |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | Antigravity |
| Reasoning effort | `xhigh` |
| Finished | `2026-12-22T18:39:13Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Output code | 7 files, 3,488 lines, 114.3 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1440x900 desktop) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/main.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/js/ui.js`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/ferrofluid-sculptor-gemini-helium/app/index.html
```
