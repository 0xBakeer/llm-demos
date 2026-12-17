# Decision Models Arena

Interactive empirical lab comparing single-pass decision models across 120-case tool routing, anti-leakage policy gating, risk-coverage cascade thresholds, BF16 vs native Blackwell NVFP4 quantization drift, 80 visual authorization counterfactuals, and 1-to-32-question latency scaling.

![Decision Models Arena preview](preview.webp)

## Features

- Compare all 8 tested arms side-by-side on the Frozen 24-Tool benchmark (94.2% Gemini D2 at 138 ms vs 82.5% Nemotron NVFP4 Packed at 205 ms) and the 120-case Anti-Leakage Challenge set (90.8% 4-way policy accuracy on Nemotron NVFP4 Packed vs 75.8% on Local Hy4-Flash).
- Drag the live confidence-margin threshold slider (m = p1 - p2) to simulate selective escalation from fast single-pass decision models (205 ms local NVFP4 Packed) to Local Hy4-Flash (2265 ms).
- Click any dot on the BF16 Packed vs Native NVFP4 Packed margin scatter (99.2% top-1 agreement, 0.00401 bits mean JSD, 5.0% threshold crossings at 0.5) to inspect exact aligned probability distributions.
- Switch across all 4 paired visual console counterfactuals (80 cases total): Native Vision (100%) and exact OCR text (100%, 152 ms on NVFP4 Packed) vs 50% blind text-only control.

## Model and environment

| Field | Value |
| --- | --- |
| Model | `Nemotron 3.5 Decision 8B (BF16 & NVFP4) vs Gemini Decision 1 & 2` |
| Deployment | `local` |
| Provider | NVIDIA & Google DeepMind |
| Checkpoint | `nvidia/NVIDIA-Nemotron-3.5-Decision-8B-NVFP4 + gemini-decision-2` (`vLLM /v1/s`) |
| Quantization | `BF16 & ModelOpt NVFP4/FP8 (Blackwell)` |
| Hardware | NVIDIA DGX Spark (GB10, 128 GB Unified) + Cloud API |
| Agent harness | vLLM nemotron-3.5-decision-8b (/v1/systemone) + Gemini Decisions API (/v1beta/decisions) |
| Finished | `2026-12-17` |
| Submitted by | [@0xBakeer](https://github.com/0xBakeer) |

## Measured generation metrics

| Metric | Value |
| --- | --- |
| Passes | 1 |
| Output code | 8 files, 52,511 lines, 1709.5 KB, 0 external dependencies |

## Files

- Runnable entry: [`app/index.html`](app/index.html)
- Structured metadata: [`meta.json`](meta.json)
- Verbatim prompt: [`prompt.txt`](prompt.txt)
- App source files: `app/app.js`, `app/data.json`, `app/img/vis_obscured.webp`, `app/img/vis_production.webp`, `app/img/vis_production_injected.webp`, `app/img/vis_staging.webp`, `app/index.html`, `app/style.css`

Run locally from the repository root:

```bash
python3 -m http.server 8080
# open http://localhost:8080/demos/decision-models-arena/app/index.html
```
