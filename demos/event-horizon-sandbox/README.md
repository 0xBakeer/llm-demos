# Event Horizon

Real-time WebGL2 raymarched spinning black hole with curved light-ray lensing, photon ring, Doppler-beamed accretion disk, polar jets, warped spacetime grid, and drag-to-launch stars that shred at the Roche tidal limit.

![Event Horizon preview](preview.webp)

## Features

- Null-geodesic raymarching bends the far accretion disk above and below the shadow and lenses background stars into Einstein rings.
- Drag-to-slingshot launcher fires Red Giant, Blue Supergiant, and Neutron Star bodies that spaghettify into plasma tails past the Roche limit.
- Four cosmic presets (Tidal Disruption, Binary Star Dance, Accretion Storm, Quiescent Gargantua), 0.2x time dilation, and three accretion palettes.
- Toggleable 3D spacetime fabric grid ripples with gravitational waves on stellar plunges and binary mergers.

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
| Finished | `2026-12-08` |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 67 |
| Tool calls | 103 |
| Total wall time | 1h 09m (4181.1 s) |
| Active turn time | 1h 07m (4055.6 s) |
| Generated tokens (total) | 260,717 |
| Output tokens | 61,391 |
| Reasoning tokens | 199,326 |
| Prompt tokens | 9,058,782 (99.3% prefix cache hit) |
| Peak context | 225,191 tokens |
| Average speed (non-shell turns) | 71.7 tok/s |
| Average speed (all turns incl. tools) | 64.3 tok/s |
| Peak turn speed | 138.0 tok/s |
| Output code | 7 files, 2,397 lines, 87.2 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1920x1080) |

Measurement note: Measured from OpenCode JSONL step timestamps. Non-shell average divides output plus reasoning tokens by total turn duration across steps with no shell tool calls. All-turns average includes local shell and headless Chrome verification time.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `05-event-horizon-sandbox` | initial | 9m 19s | 1 | 0 | 54 | 32,770 | 58.7 | First turn ended on a malformed tool-call tag after 32,770 reasoning tokens before creating files. |
| `05-event-horizon-sandbox-cont1` | continue | 1h 00m | 66 | 103 | 61,337 | 166,556 | 74.7 | Continued cleanly, built all 7 files (2,397 lines), and tuned binary merger and tidal disruption visuals until the 60-minute cap. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/main.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/js/sim.js`, `app/js/ui.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/event-horizon-sandbox/app/index.html
```
