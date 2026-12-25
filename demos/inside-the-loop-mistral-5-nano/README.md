# Inside the Loop — How AI Thinks Twice

Standalone Three.js r170 + WebGL2 3D clockwork educational journey explaining looped language models across 7 guided chapters (~114s) — from an ambiguous bat question through 48 straight workshops, a rising circular railway that reuses 12 middle workshops three times with a golden clue stream and gated notebook courier, to 7 unlockable interactive Explore experiments.

![Inside the Loop — How AI Thinks Twice preview](preview.webp)

## Features

- Seven-chapter guided 3D clockwork tour (~114s) following a glowing information sphere through 48 straight workshops, a rising second island with a circular railway reusing 12 middle workshops three times, a golden clue stream, and a gated courier carrying a glowing notebook.
- Post-tour Explore mode unlocking 7 hands-on experiments: loop counts 1–5, follow cameras, live loop-to-straight railway straightening, golden-stream toggle, four ambiguous-word questions with 3D props, X-ray hologram mode, and slow-motion stepping.
- Self-contained Three.js r170 + bloom postprocessing with custom GLSL sky/stars, portal vortex, energy core, waterfalls, clouds, dust, and X-ray shaders, plus collapsible scientific accuracy notes.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Nano (Preview)` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-nano` |
| Quantization | `Cloud API` |
| Context window | 1,048,576 tokens |
| Hardware | Cloud API |
| Agent harness | Mistral Vibe CLI |
| Reasoning effort | `max` |
| Finished | `2026-12-25T03:26:31Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 2 |
| Agent steps | 160 |
| Total wall time | 26m 40s (1599.5 s) |
| Output tokens | 260,928 |
| Prompt tokens | 29,525,108 (93.6% prefix cache hit) |
| Output code | 1 files, 60,781 lines, 1470.6 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/inside-the-loop-mistral-5-nano/app/index.html
```
