# Event Horizon

Orbit a spinning black hole and launch a star toward the accretion disk. Switch between four cosmic events or adjust the lensing, jets and Doppler beaming.

![Event Horizon preview](preview.webp)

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
| Passes | 1 |
| Total wall time | 10m 05s (604.7 s) |
| Generated tokens (total) | 113,074 |
| Prompt tokens | 2,968,469 |
| Output code | 7 files, 2,075 lines, 69.8 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/css/style.css`, `app/index.html`, `app/js/main.js`, `app/js/renderer.js`, `app/js/shaders.js`, `app/js/simulation.js`, `app/js/ui.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/event-horizon-flash/app/index.html
```
