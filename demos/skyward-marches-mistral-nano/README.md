# The Skyward Marches

A 9-file zero-dependency WebGL2 voxel sky-kingdom built across 7 passes in one continuous 1M-context session (436.7k peak context): 26 procedural islands plus distant crags, terraced ivory capital, Alpine Citadel, copper-domed Green Port, split Cloudfall, luminous lower cloud sea, blue-hour aurora, aerial tour, articulated emerald sky dragon, eight-hoop courier run, illustrated Atlas, and hidden Hanging Garden.

![The Skyward Marches preview](preview.webp)

## Features

- Built from scratch across 9 modular zero-dependency WebGL2 files (3,602 lines) over 7 passes in one continuous 1M-context session (436.7k peak context, 98.4% KV cache hit, 62.0 tok/s pure / 55.8 tok/s all-turns, zero compaction) using the exact shared prompts from skyward-marches.
- 26 procedural floating islands plus distant craggy islets, terraced ivory capital with deep-blue spires and town below, arched stone viaduct, split Cloudfall cascade with moving foam/spray, and glowing hanging vines with crystal flowers.
- Distinct distant kingdoms: sprawling Alpine Citadel with irregular snow crags, deep red/brass roofs, stepped walls, beacon, chalets, firs and rope bridge, plus flourishing copper-domed Green Port with piers, cranes, bright awnings and docked airship.
- Broad luminous lower cloud sea with golden tops, cool shadows, parallax, gaps and distant spires poking through, sculpted drifting cloud banks, scarlet/golden bridge groves, and blue-hour turquoise aurora curtains with shooting stars.
- Optional articulated emerald voxel sky dragon ride (G / Ride) with continuous tapered scalloped wings, gold finger bones, tail fin, banking, gliding, lifting, diving, boost wakes, and collision-aware chase camera.
- Playable eight-hoop gold dragon courier run (C / X) with directional and distance cues, gate passage pulses, elapsed timer, replay, colored voxel streamers, and touch equivalents.
- Interactive illustrated Sky Atlas (M) of the real island layout with compass, live player marker, named destinations, hidden Hanging Garden cavern gating, cancellable cloud-route travel, courier protection, and high-contrast 375px phone controls.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Nano (NemoChonk-95B-A7B)` |
| Deployment | `local` |
| Provider | Mistral AI |
| Architecture | 95.2B text MoE / 6.7B active (32 GDP-3 linear + 8 DSA sparse MQA + 28 512-expert MoE layers) + 30-layer Pixtral vision |
| Checkpoint | `mistralai/NemoChonk-Nano-95B-A7B-Preview` (`734979ee6f`) |
| Quantization | `MXFP4 + EXL3-H2` (nemochonk-exl3-h2-mxfp4 (untouched native MXFP4 routed experts + EXL3 H2 4/6-bit trunk + 5-bit lm_head + 48k NVFP4 draft head)) |
| KV cache | `fp8_group128_528b + gdp3_fp32` |
| Context window | 1,048,576 tokens |
| Hardware | NVIDIA DGX Spark (GB10 Grace Blackwell, 128 GB unified memory) |
| Inference engine | TandemEngine 0.24.0 |
| Speculative decoding | `mtp + lookup (48k NVFP4 draft head)` |
| Agent harness | OpenCode (isolated standalone, zero MCP) |
| Reasoning effort | `max` |
| Sampling | temperature `1.0`, top_p `1.0` |
| Finished | `2026-12-19T17:18:30Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 7 |
| Agent steps | 371 |
| Tool calls | 428 |
| Total wall time | 1h 45m (6306.7 s) |
| Active turn time | 1h 22m (4928.8 s) |
| Generated tokens (total) | 275,031 |
| Output tokens | 138,381 |
| Reasoning tokens | 136,650 |
| Prompt tokens | 99,322,928 (98.4% prefix cache hit) |
| Peak context | 436,712 tokens |
| Average speed (non-shell turns) | 62.0 tok/s |
| Average speed (all turns incl. tools) | 55.8 tok/s |
| Peak turn speed | 78.8 tok/s |
| Output code | 9 files, 3,602 lines, 148.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (640x360 smoke; 1280x720 opening and blue hour; 375x812 touch) |

Measurement note: Measured from OpenCode JSONL step timestamps. Non-shell average divides output plus reasoning tokens by total turn duration across steps with no shell tool calls. All-turns average includes local shell and headless Chrome verification time.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `pass1` | initial | 40m 19s | 146 | 182 | 72,613 | 50,631 | 71.9 | Initial from-scratch modular WebGL2 voxel kingdom (26 islands), ivory castle, viaduct, waterfall, airship fleet, looping aerial tour, free flight, hidden Hanging Garden discovery, and desktop/phone Chrome verification. |
| `pass2` | follow-up | 6m 35s | 25 | 34 | 7,629 | 9,294 | 65.3 | Follow-up 1: broad luminous lower cloud sea with golden tops, cool shadows, parallax, gaps and distant spires; wider split Cloudfall with moving foam and spray; hanging vines, pendant crystal flowers, fireflies, and blue-hour bounce light. |
| `pass3` | follow-up | 6m 19s | 25 | 27 | 7,598 | 10,344 | 61.3 | Follow-up 2: sprawling Alpine Citadel with irregular snow crags, red/brass roofs, stepped walls, beacon, chalets, firs and rope bridge; plus flourishing Green Port with copper domes, piers, cranes, awnings and docked airship. |
| `pass4` | follow-up | 10m 38s | 44 | 45 | 11,066 | 16,370 | 56.1 | Follow-up 3: optional emerald voxel sky dragon ride (G / Ride) with horned head, gold spines, articulated tail, jointed wings, warm membranes, banking/glide/lift/dive/boost wakes, and collision-aware chase camera. |
| `pass5` | follow-up | 13m 12s | 41 | 42 | 11,740 | 19,794 | 48.9 | Follow-up 4: continuous tapered scalloped dragon wings with gold finger bones and stronger tail fin, plus playable 8-hoop gold dragon courier run (C / X) with directional cues, passage pulses, timer, replay, and colored streamers. |
| `pass6` | follow-up | 13m 05s | 44 | 46 | 12,668 | 14,545 | 54.9 | Follow-up 5: illustrated Sky Atlas (M) of the real island layout with compass, player marker, named destinations, hidden cavern gating, cancellable cloud-route travel, courier protection, and high-contrast phone touch targets. |
| `pass7` | follow-up | 14m 59s | 46 | 52 | 15,067 | 15,672 | 55.7 | Follow-up 6: final art pass (warmer ivory, richer blue roofs and green terraces, scarlet/gold bridge groves, sculpted drifting cloud banks, distant craggy islets, turquoise aurora and shooting stars at blue hour), UI-free preview, and browser validation. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/gl.js`, `app/js/life.js`, `app/js/main.js`, `app/js/math.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/js/world.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/skyward-marches-mistral-nano/app/index.html
```
