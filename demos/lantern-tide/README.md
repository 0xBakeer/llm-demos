# The Lantern Tide

Mistral 5 Nano reworked the HY4 Flash whale, its motion and the canal lighting. Sweep through the lanterns to part them or tap the water to lift new lights into the air.

![The Lantern Tide preview](preview.webp)

## Features

- Nano refined an existing HY4 Flash build. The shared prompt names the earlier setup.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Mistral 5 Nano` |
| Deployment | `cloud` |
| Provider | Mistral AI |
| Checkpoint | `mistral-5-0-nano` |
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
| Total wall time | 28m 52s (1731.8 s) |
| Generated tokens (total) | 191,696 |
| Prompt tokens | 65,751,078 |
| Output code | 6 files, 1,887 lines, 63.9 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/effects.js`, `app/environment.js`, `app/gl.js`, `app/index.html`, `app/main.js`, `app/whale.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/lantern-tide/app/index.html
```
