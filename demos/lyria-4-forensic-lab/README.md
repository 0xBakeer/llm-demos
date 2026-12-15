# Lyria 4 Forensic Studio Lab

Live-switch across all 7 Lyria 4 co-production turns on the exact beat, solo the true 48 kHz PCM residual diff across the 0:24.2 edit seam, inspect the 8-second Python seed piano roll, and probe the 0-24 kHz Welch FFT spectrum.

![Lyria 4 Forensic Studio Lab preview](preview.webp)

## Features

- Click any turn (or press 1-6, D, G, 0) to crossfade live on the exact millisecond without stopping playback.
- Press D or click Solo |T2-T1| PCM Residual at 0:21 to hear untouched spans null to -21.8 dB (r = 0.9967, 0.000 ms lag) before exploding into the isolated inpainted chorus at 0:24.2.
- Compare Turn 3a (is_unchanged_lyrics gotcha: -82.2% kick cut, verse words dropped) directly against Turn 3b (explicit lyrics fix: intact vocals over drumless solo cello).
- Hover the 0-24 kHz Welch FFT spectrum to inspect real 16-20 kHz air (-44.7 dB orchestra, -47.1 dB UK garage) and the clean 20.0 kHz mastering low-pass inside the 48 kHz WAVs.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Lyria 4` |
| Deployment | `cloud` |
| Provider | Google DeepMind |
| Checkpoint | `lyria-4` (`v1beta Int`) |
| Quantization | `Cloud API` |
| Hardware | Cloud API |
| Agent harness | Direct Gemini Interactions API (v1beta, audio/wav) |
| Finished | `2026-12-15` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 7 |
| Total wall time | 3m 04s (183.7 s) |
| Output code | 13 files, 5,103 lines, 3833.5 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/app.js`, `app/audio/00_seed.mp3`, `app/audio/01_base.mp3`, `app/audio/02_diff_residual.mp3`, `app/audio/02_inpaint.mp3`, `app/audio/03a_stem_gotcha.mp3`, `app/audio/03b_stem_cello.mp3`, `app/audio/04_japanese.mp3`, `app/audio/05_orchestra.mp3`, `app/audio/06_ukgarage.mp3`, `app/data.json`, `app/index.html`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/lyria-4-forensic-lab/app/index.html
```
