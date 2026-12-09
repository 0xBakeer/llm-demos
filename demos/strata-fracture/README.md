# Strata Fracture

Interactive 3D structural physics sandbox set in an alpine canyon with a flowing river, live XPBD stress-strain solver, Stress X-Ray view, laser cutter, wrecking ball, meteor strikes, wind gale, and seismic rupture across three monuments.

![Strata Fracture preview](preview.webp)

## Features

- Three switchable monuments: Suspension Bridge, Roman Stone Aqueduct, and Cantilever Cliff Tower.
- Live XPBD constraint solver with toggleable Stress X-Ray color heat map for tension and compression loads.
- Direct destruction tools: laser cutter, swinging wrecking ball, targeted meteor strike, wind gale, and seismic rupture.
- Adjustable quake intensity, material strength, bullet-time slow motion, and instant structural rebuild.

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
| Agent steps | 154 |
| Tool calls | 159 |
| Total wall time | 1h 52m (6762.9 s) |
| Active turn time | 1h 49m (6549.2 s) |
| Generated tokens (total) | 440,697 |
| Output tokens | 108,363 |
| Reasoning tokens | 332,334 |
| Prompt tokens | 17,955,031 (97.4% prefix cache hit) |
| Peak context | 226,750 tokens |
| Average speed (non-shell turns) | 70.1 tok/s |
| Average speed (all turns incl. tools) | 67.3 tok/s |
| Peak turn speed | 187.6 tok/s |
| Output code | 8 files, 3,253 lines, 120.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1920x1080) |

Measurement note: Measured from OpenCode JSONL step timestamps. Non-shell average divides output plus reasoning tokens by total turn duration across steps with no shell tool calls. All-turns average includes local shell and headless Chrome verification time.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `02-strata-fracture` | initial | 1h 01m | 69 | 69 | 74,259 | 135,377 | 62.1 | Built canyon terrain, monuments, renderer, and traced an XPBD energy growth bug before hitting the 60-minute cap. |
| `02-strata-fracture-fix1` | fix | 49m 05s | 70 | 75 | 28,981 | 193,798 | 80.0 | Stabilized the XPBD constraint solver and fracture thresholds across all three structures. |
| `02-strata-fracture-fix2` | fix | 2m 21s | 15 | 15 | 5,123 | 3,159 | 81.9 | Fixed CSS #fatal[hidden] specificity rule and verified zero console errors in headless Chrome. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`, `app/js/core.js`, `app/js/main.js`, `app/js/physics.js`, `app/js/renderer.js`, `app/js/structures.js`, `app/js/world.js`, `app/styles.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/strata-fracture/app/index.html
```
