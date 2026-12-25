# The Reversible Machine

Turn time forward and backward on a toroidal clockwork grid. Inspect the rotating blocks, track an individual tile and test whether 100,000 reverse ticks recover the original board.

![The Reversible Machine preview](preview.webp)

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
| Total wall time | 9m 51s (591.2 s) |
| Generated tokens (total) | 206,944 |
| Prompt tokens | 5,005,516 |
| Output code | 1 files, 1,780 lines, 64.2 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/index.html`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/reversible-machine-flash/app/index.html
```
