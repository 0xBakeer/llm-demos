# The Reversible Machine

Follow lettered tiles through an 8 × 8 grid with wraparound edges. Step in either direction, swap tiles while paused, or run the built-in 100,000-tick round trip.

![The Reversible Machine preview](preview.webp)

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
| Passes | 1 |
| Total wall time | 8m 18s (498.1 s) |
| Generated tokens (total) | 169,471 |
| Prompt tokens | 4,015,449 |
| Output code | 1 files, 1,928 lines, 54.0 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/reversible-machine-nano/app/index.html
```
