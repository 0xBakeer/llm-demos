# The Skyward Marches

A single-file zero-dependency WebGL2 voxel sky-kingdom built across 7 passes in one continuous 1M-context session: terraced ivory capital, sky viaduct, split Cloudfall, lower cloud sea, Alpine Citadel, copper-domed Green Port, blue-hour aurora, aerial tour, articulated sky dragon ride, six-gate courier run, illustrated Atlas, and hidden Ember Hollow cavern.

![The Skyward Marches preview](preview.webp)

## Features

- Built from scratch in a single 1,814-line zero-dependency WebGL2 file across 7 passes (211k peak context, 96.3% KV cache hit, zero compaction) using the exact shared prompts from skyward-marches.
- Terraced ivory capital with varied spires, deep-blue roofs, town below, arched sky viaduct, split Cloudfall cascade with foam and spray, and glowing hanging gardens with fireflies.
- Distinct distant kingdoms including an Alpine Citadel with irregular snow crags, red-and-brass roofs, beacon, and rope bridge, plus a copper-domed Green Port with piers, cranes, market awnings, and moored airship.
- Rolling layered lower cloud sea with 7 spires poking through, sculpted sun-edged cloud banks, 12 tiny distant crag islets, scarlet/golden bridge groves, and blue-hour turquoise aurora curtains with shooting stars.
- Optional articulated emerald voxel sky dragon ride (G) with scalloped tapered wings, finger bones, tail fin, banking, gliding, boost wakes, and collision-aware chase camera.
- Playable six-gate gold hoop dragon courier run (C) sweeping past the viaduct and castle with next-gate distance cue, passage bursts, 70-particle colored streamer celebration, elapsed timer, and replay.
- Interactive parchment Sky Atlas (M) plotted from the real island layout with compass rose, live player heading, safe terrain-clearing arced routes, hidden Ember Hollow gating, and 42px phone touch targets.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Muse-Glimmer-1.5-30B` |
| Deployment | `local` |
| Provider | Meta Models |
| Checkpoint | `meta-models/Muse-Glimmer-1.5-30B-NVFP4` (`10be8b0abc`) |
| Quantization | `NVFP4` (nvfp4-static_w4a4) |
| KV cache | `bf16_swa2048_global_nope` |
| Context window | 1,048,576 tokens |
| Hardware | NVIDIA DGX Spark (GB10 Grace Blackwell, 128 GB unified memory) |
| Inference engine | TandemEngine 0.24.0 |
| Speculative decoding | `dflash2 + lookup` |
| Agent harness | OpenCode (isolated standalone, zero MCP) |
| Reasoning effort | `xhigh` |
| Sampling | temperature `1.0`, top_p `0.95` |
| Finished | `2026-12-19T15:08:30Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 7 |
| Agent steps | 140 |
| Tool calls | 198 |
| Total wall time | 1h 00m (3645.3 s) |
| Active turn time | 46m 17s (2776.7 s) |
| Generated tokens (total) | 121,928 |
| Output tokens | 83,603 |
| Reasoning tokens | 38,325 |
| Prompt tokens | 18,881,945 (96.3% prefix cache hit) |
| Peak context | 211,386 tokens |
| Average speed (non-shell turns) | 53.9 tok/s |
| Average speed (all turns incl. tools) | 43.9 tok/s |
| Peak turn speed | 101.6 tok/s |
| Output code | 1 files, 1,814 lines, 91.6 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720 desktop and 375x812 touch) |

Measurement note: Measured from OpenCode JSONL step timestamps. Non-shell average divides output plus reasoning tokens by total turn duration across steps with no shell tool calls. All-turns average includes local shell and headless Chrome verification time.

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `pass1` | initial | 26m 33s | 57 | 76 | 38,512 | 18,758 | 63.8 | Initial from-scratch WebGL2 voxel kingdom, 10-shot aerial tour, free flight, landmarks, Ember Hollow discovery, and browser verification. |
| `pass2` | follow-up | 6m 27s | 18 | 26 | 8,656 | 3,727 | 59.4 | Follow-up 1: lower layered cloud sea with spires poking through, wider split Cloudfall cascade with spray, and glowing hanging gardens. |
| `pass3` | follow-up | 5m 18s | 11 | 16 | 6,920 | 2,757 | 47.3 | Follow-up 2: sprawling Alpine Citadel with snow crags and rope bridge, plus Green Port with copper domes, piers, cranes, and moored airship. |
| `pass4` | follow-up | 5m 18s | 13 | 19 | 6,976 | 4,305 | 46.2 | Follow-up 3: optional articulated emerald voxel sky dragon ride (G / Ride) with jointed amber wings, chase camera, banking, and boost wakes. |
| `pass5` | follow-up | 5m 00s | 11 | 18 | 6,931 | 3,338 | 43.2 | Follow-up 4: scalloped dragon wings with finger bones and tail fin, plus playable 6-gate gold hoop courier run (C) with timer and streamer burst. |
| `pass6` | follow-up | 5m 57s | 17 | 22 | 8,507 | 2,928 | 44.2 | Follow-up 5: illustrated sky atlas (M) with real island layout, compass, hidden Ember Hollow gating, safe arced routes, and 375px phone controls. |
| `pass7` | follow-up | 6m 12s | 13 | 21 | 7,101 | 2,512 | 63.1 | Follow-up 6: final art pass (warmer ivory, richer roofs/terraces, scarlet/gold bridge groves, sculpted cloud banks, 12 distant islets, blue-hour aurora and shooting stars), UI-free preview, and browser validation. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/skyward-marches-muse-glimmer/app/index.html
```
