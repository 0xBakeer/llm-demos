# Origami Metamorphosis

Sunlit WebGL2 kinematic origami gallery with four live folding architectures: Miura-Ori Kinetic Canopy, Crane Flock Awakening, Waterbomb Geodesic Bloom, and Hyperbolic Pleated Saddle, with fold scrubbing, crease blueprints, and three paper themes.

![Origami Metamorphosis preview](preview.webp)

## Features

- Four live kinematic modes: Miura-Ori Kinetic Canopy, Crane Flock Awakening, Waterbomb Geodesic Bloom, and Hyperbolic Pleated Saddle.
- Continuous 0% to 100% fold phase scrubber, auto-breathe cycle, pointer fold ripple, and radial fold wave pulses.
- Mountain and valley Crease Blueprint overlay plus three curated themes (Kintsugi Ivory & Gold, Vermilion & Indigo Washi, Obsidian & Silver Foil).
- Sunlit gallery shadows and procedural floating dust motes.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Qwen4-35B-A3B` |
| Architecture | 35B total / 3B active MoE (10 QSA + 30 GDN hybrid layers) |
| Checkpoint | `RadixArk/Qwen4-35B-A3B-NVFP4` (`7d83fac3c8`) |
| Quantization | `NVFP4` (nvfp4+fp8-ple+fp8-dense) |
| KV cache | `bf16 (10 QSA 16Q/2KV D=256 + 30 GDN states)` |
| Context window | 262,144 tokens |
| Hardware | NVIDIA DGX Spark (GB10 Grace Blackwell, 128 GB unified memory) |
| Inference engine | TandemEngine 0.20.0 |
| Speculative decoding | `dflash2 + lookup` |
| Agent harness | OpenCode (isolated standalone, zero MCP) |
| Reasoning effort | `xhigh` |
| Sampling | temperature `0.6`, top_p `0.95` |
| Finished | `2026-12-07` |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 3 |
| Agent steps | 184 |
| Tool calls | 267 |
| Total wall time | 1h 23m (4993.3 s) |
| Active turn time | 1h 18m (4686.0 s) |
| Generated tokens (total) | 302,811 |
| Output tokens | 92,623 |
| Reasoning tokens | 210,188 |
| Prompt tokens | 20,599,672 (99.1% prefix cache hit) |
| Peak context | 222,928 tokens |
| Average speed (non-shell turns) | 75.7 tok/s |
| Average speed (all turns incl. tools) | 64.6 tok/s |
| Peak turn speed | 159.0 tok/s |
| Output code | 11 files, 2,407 lines, 84.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1920x1080) |

Measurement note: Measured from OpenCode JSONL step timestamps. Non-shell average divides output plus reasoning tokens by total turn duration across steps with no shell tool calls. All-turns average includes local shell and headless Chrome verification time.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `04-origami-metamorphosis` | initial | 1h 00m | 116 | 163 | 72,207 | 152,368 | 77.0 | Authored all 11 modules covering four origami geometries and three lighting themes until the 60-minute cap. |
| `04-origami-metamorphosis-fix1` | fix | 15m 13s | 42 | 69 | 14,060 | 39,591 | 73.3 | Diagnosed crane flock geometry and shader uniform state across themes. |
| `04-origami-metamorphosis-fix2` | fix | 7m 23s | 26 | 35 | 6,356 | 18,229 | 66.8 | Added Mesh.drawPoints() and dust-mote blend state, passing headless Chrome verification with zero errors. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/cranes.js`, `app/js/glutils.js`, `app/js/kinematics.js`, `app/js/main.js`, `app/js/mathlib.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/js/themes.js`, `app/js/ui.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/origami-metamorphosis/app/index.html
```
