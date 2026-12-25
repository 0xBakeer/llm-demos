# The Lantern Tide

A humpback made of paper lanterns swims above a stone bridge. Sweep through the lights, tap the canal to send up a new stream or wait for the calf to appear.

![The Lantern Tide preview](preview.webp)

## Features

- Flash started from scratch. The shared prompt names the earlier HY4 Flash setup.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Flash (Preview)` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-flash` |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | Mistral Vibe |
| Reasoning effort | `max` |
| Finished | `2026-12-17` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 5 |
| Total wall time | 28m 42s (1721.9 s) |
| Generated tokens (total) | 221,447 |
| Prompt tokens | 33,017,536 |
| Output code | 8 files, 2,730 lines, 90.9 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/glutil.js`, `app/js/main.js`, `app/js/particles.js`, `app/js/scenery.js`, `app/js/shaders.js`, `app/js/whale.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/lantern-tide-flash/app/index.html
```
