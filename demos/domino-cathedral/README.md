# Domino Cathedral

Multi-tier 3D WebGL2 architectural domino simulator with real-time rigid-body toppling, PCF shadows, bullet-time slow motion, magnetic reverse rebuild, custom path drawing, steel sphere launcher, and three switchable monuments.

![Domino Cathedral preview](preview.webp)

## Features

- Three monuments: Grand Spiral Cathedral, Twin Helical Bridges, and Kinetic Cascade Tower.
- Three material atmospheres (Marble & Gold, Obsidian Amber, Porcelain Cobalt) with glowing floor ripples under fallen dominoes.
- Custom domino path drawing tool, clickable steel sphere launcher, radial shockwave, 0.18x bullet-time, and magnetic reverse rebuild.
- Procedural Web Audio porcelain clack synthesis synchronized to rigid-body impacts.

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
| Passes | 5 |
| Agent steps | 159 |
| Tool calls | 189 |
| Total wall time | 3h 08m (11285.4 s) |
| Active turn time | 2h 57m (10644.9 s) |
| Generated tokens (total) | 706,073 |
| Output tokens | 149,817 |
| Reasoning tokens | 556,256 |
| Prompt tokens | 18,655,823 (97.7% prefix cache hit) |
| Peak context | 236,608 tokens |
| Average speed (non-shell turns) | 73.4 tok/s |
| Average speed (all turns incl. tools) | 66.3 tok/s |
| Peak turn speed | 133.7 tok/s |
| Output code | 9 files, 4,481 lines, 158.7 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1920x1080) |

Measurement note: Measured from OpenCode JSONL step timestamps. Non-shell average divides output plus reasoning tokens by total turn duration across steps with no shell tool calls. All-turns average includes local shell and headless Chrome verification time.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `01-domino-cathedral` | initial | 1h 05m | 25 | 33 | 86,538 | 136,766 | 71.1 | Hit the 60-minute cap while writing core geometry and physics. |
| `01-domino-cathedral-cont1` | continue | 1h 01m | 62 | 66 | 14,756 | 224,364 | 72.4 | Continued rigid-body tuning and scene layout until the 60-minute cap. |
| `01-domino-cathedral-finish` | finish | 41m 29s | 40 | 45 | 35,092 | 122,502 | 89.0 | Capped Baumgarte penetration velocity and completed WebGL2 renderer, UI, and procedural audio. |
| `01-domino-cathedral-fix1` | fix | 11m 06s | 16 | 18 | 3,829 | 44,021 | 72.6 | Added missing highp precision qualifier on sampler2DShadow in the GLSL ES 3.00 fragment shader. |
| `01-domino-cathedral-fix2` | fix | 8m 57s | 16 | 27 | 9,602 | 28,603 | 74.6 | Fixed V3.cross(a, b) call sites in geometry.js and verified all three presets with zero errors. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/audio.js`, `app/js/geometry.js`, `app/js/main.js`, `app/js/math.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/scenes.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/domino-cathedral/app/index.html
```
