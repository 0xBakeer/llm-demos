# Ferrofluid Sculptor

Real-time WebGL2 raymarched magnetic ferrofluid dish inside an obsidian induction chamber. Move the pointer to pull liquid spikes, pin North and South levitating magnetic orbs, fire EM surge pulses, and switch four field modes and four metallic shaders.

![Ferrofluid Sculptor preview](preview.webp)

## Features

- Built and verified in one single pass (40.3 minutes, 52 steps, zero console or WebGL errors).
- Four magnetic field topologies: Rosensweig Crown, Spiral Vortex, Crystalline Lattice, and Zero-G Levitation.
- Four procedural liquid-metal shaders: Obsidian Mercury, Iridescent Bismuth, Molten Gold, and Plasma Cobalt.
- Interactive pointer attractor, pinnable magnetic dipole orbs, toggleable flux lines, and EM surge pulses.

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
| Passes | 1 |
| Agent steps | 52 |
| Tool calls | 105 |
| Total wall time | 40m 17s (2417.3 s) |
| Active turn time | 38m 15s (2295.3 s) |
| Generated tokens (total) | 146,895 |
| Output tokens | 56,350 |
| Reasoning tokens | 90,545 |
| Prompt tokens | 6,868,436 (95.6% prefix cache hit) |
| Peak context | 200,209 tokens |
| Average speed (non-shell turns) | 77.2 tok/s |
| Average speed (all turns incl. tools) | 64.0 tok/s |
| Peak turn speed | 164.8 tok/s |
| Output code | 7 files, 1,929 lines, 58.2 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1920x1080) |

Measurement note: Measured from OpenCode JSONL step timestamps. Non-shell average divides output plus reasoning tokens by total turn duration across steps with no shell tool calls. All-turns average includes local shell and headless Chrome verification time.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `03-ferrofluid-sculptor` | initial | 40m 17s | 52 | 105 | 56,350 | 90,545 | 77.2 | Completed all 7 files (1,929 lines) and passed headless Chrome verification across all four modes and materials in one run. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/gl.js`, `app/js/main.js`, `app/js/shaders.js`, `app/js/state.js`, `app/js/ui.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/ferrofluid-sculptor/app/index.html
```
