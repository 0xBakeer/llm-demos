# Inside the Loop — How AI Thinks Twice

Standalone Three.js r160 + WebGL2 3D clockwork educational journey built from scratch explaining looped language models across 7 guided chapters (~2 minutes) — from an ambiguous bat question through 48 straight workshops, a rising circular railway reusing 12 middle workshops three times, a gated notebook courier, side-by-side visit counters, and 7 unlockable interactive Explore experiments.

![Inside the Loop — How AI Thinks Twice preview](preview.webp)

## Features

- Seven-chapter 3D clockwork story on two floating islands following a glowing information sphere through 48 straight workshops and a circular railway reusing 12 middle workshops exactly three times (48 total visits).
- Explore mode (E) unlocking 7 interactive experiments: loop count 1–5, cinematic/first-person/overhead follow cameras, live loop-to-straight railway morph, golden clue stream toggle, 5 ambiguity questions with 3D pairs, X-ray mode, and slow-motion stepping.
- Self-contained Three.js r160 + custom GLSL bloom/ACES post-processing (~74K instanced triangles) with scientific guardrails and an unlockable 'For curious minds' technical glossary.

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
| Finished | `2026-12-25T16:17:22Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 178 |
| Total wall time | 1h 20m (4807.7 s) |
| Output tokens | 377,584 |
| Prompt tokens | 33,899,174 (96.0% prefix cache hit) |
| Output code | 1 files, 58,738 lines, 1516.1 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/inside-the-loop-mistral-5-flash/app/index.html
```
