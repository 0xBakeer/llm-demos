# Ferrofluid Sculptor

Real-time WebGL2 HDR SDF raymarched magnetic ferrofluid dish inside an obsidian induction chamber with thin-film iridescence, GGX studio reflections, pinnable North/South magnetic orbs, dipole flux ribbons, EM surge pulses, temporal AA, and four field topologies and liquid-metal materials.

![Ferrofluid Sculptor preview](preview.webp)

## Features

- HDR SDF raymarched ferrofluid with smooth metaball unions, hexagonal Rosensweig cone lattices, square-pyramid standing waves, zero-G spiked sphere, capillary ripples, and orbital pinch-off droplets.
- Procedural studio softbox lighting with GGX specular, thin-film iridescence, Fresnel reflections, soft shadows, AO, temporal AA with neighborhood clamping, HDR bloom, and ACES tone mapping.
- Interactive magnetic probe, pinnable North and South orbiting magnetic orbs with liquid bridges, depth-tested additive dipole flux ribbons, and EM surge shockwaves.
- Four switchable field topologies and four liquid-metal shaders verified across all 16 combinations with zero console or WebGL errors.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `HY4.1 Flash` |
| Deployment | `cloud` |
| Provider | Tencent Hunyuan |
| Checkpoint | `hy4-flash-dev-1215` |
| Quantization | `Cloud API` |
| Context window | 983,040 tokens |
| Hardware | Cloud API |
| Agent harness | omp CLI |
| Reasoning effort | `high` |
| Finished | `2026-12-24T18:01:50Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Agent steps | 89 |
| Tool calls | 88 |
| Total wall time | 25m 52s (1552.4 s) |
| Output tokens | 81,834 |
| Prompt tokens | 7,038,400 (95.5% prefix cache hit) |
| Peak context | 108,250 tokens |
| Output code | 7 files, 2,226 lines, 75.6 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/main.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/js/ui.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/ferrofluid-sculptor-hy4-1-flash/app/index.html
```
