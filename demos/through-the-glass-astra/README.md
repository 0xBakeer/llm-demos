# Through the Glass — One Ball, Two Worlds

A 30-second real-time WebGL2 short film: a glowing pint on a wooden bar reflects an approaching football, then the camera moves through the glass into a packed floodlit stadium where the ball beats the goalkeeper, the net reacts, the score changes and the stands celebrate.

![Through the Glass — One Ball, Two Worlds preview](preview.webp)

## Features

- Procedural beer, foam, curved chilled pint, carbonation, condensation, timber bar and warm practical lighting; a live stadium render moves from curved reflection/refraction to a continuous optical transition.
- Patterned football tracked through a moving-player stadium sequence, goalkeeper dive, goal-line crossing, locally reacting net, scoreboard and animated fictional advertising.
- Dense animated spectator stands, flags, wide celebratory reveal, deterministic 30-second timeline with play/pause, restart and backwards scrubbing. Stylized figures and approximated glass optics; silent.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Astra 6.3` |
| Deployment | `cloud` |
| Provider | OpenAI |
| Checkpoint | `gpt-6.3-astra` |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | ChatGPT Codex CLI |
| Reasoning effort | `xhigh` |
| Finished | `2026-12-26T15:07:32Z` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Total wall time | 24m 21s (1461.0 s) |
| Generated tokens (total) | 45,095 |
| Output tokens | 37,757 |
| Reasoning tokens | 7,338 |
| Prompt tokens | 4,983,101 (97.3% prefix cache hit) |
| Output code | 7 files, 1,847 lines, 71.4 KB, 0 external dependencies |
| Browser audit | 0 console errors, 0 page errors, 0 failed requests (1280x720) |

## Pass breakdown

| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1` | Initial build and self-tests | 24m 21s | 0 | 0 | 37,757 | 7,338 | 0.0 | No model follow-up or manual edits. |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/actors.js`, `app/bar.js`, `app/engine.js`, `app/film.css`, `app/index.html`, `app/player.js`, `app/stadium.js`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/through-the-glass-astra/app/index.html
```
