#!/usr/bin/env python3
"""Import a generated HTML demo and its OpenCode JSONL logs into demos/<slug>/."""
from __future__ import annotations

import argparse
import datetime
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DEMOS_DIR = ROOT / "demos"


def parse_jsonl_logs(log_paths: list[Path], pass_notes: dict[str, str] | None = None) -> dict[str, Any]:
    pass_notes = pass_notes or {}
    parsed_passes: list[tuple[int, dict[str, Any], float, int, int, int]] = []

    for lp in log_paths:
        events = [json.loads(line) for line in lp.read_text(encoding="utf-8").splitlines() if line.strip()]
        if not events:
            continue

        ts_list = [e["timestamp"] for e in events if "timestamp" in e]
        t_first, t_last = min(ts_list), max(ts_list)
        wall_s = (t_last - t_first) / 1000.0
        started_utc = datetime.datetime.fromtimestamp(
            t_first / 1000.0, datetime.timezone.utc
        ).strftime("%Y-%m-%dT%H:%M:%SZ")

        step_start: int | None = None
        step_has_shell = False
        step_ms = 0
        pure_ms = 0
        pure_gen = 0
        s_in = s_out = s_reas = s_cr = 0
        s_steps = s_tools = 0
        peak_ctx = 0
        peak_turn_tps = 0.0

        for ev in events:
            et = ev.get("type")
            ts = ev.get("timestamp", 0)
            part = ev.get("part", {})
            if et == "step_start":
                step_start = ts
                step_has_shell = False
            elif et == "tool_use":
                s_tools += 1
                if part.get("tool") in ("shell", "bash"):
                    step_has_shell = True
            elif et == "step_finish":
                s_steps += 1
                tk = part.get("tokens", {})
                ti = int(tk.get("input", 0))
                to = int(tk.get("output", 0))
                tr = int(tk.get("reasoning", 0))
                tc = int(tk.get("cache", {}).get("read", 0))
                ctx = ti + tc + to + tr
                if ctx > peak_ctx:
                    peak_ctx = ctx
                s_in += ti
                s_out += to
                s_reas += tr
                s_cr += tc
                if step_start is not None:
                    dt = max(0, ts - step_start)
                    step_ms += dt
                    if not step_has_shell:
                        pure_ms += dt
                        pure_gen += to + tr
                        if dt >= 5000 and (to + tr) >= 500:
                            tps = (to + tr) / (dt / 1000.0)
                            if tps > peak_turn_tps:
                                peak_turn_tps = tps
                    step_start = None

        gen = s_out + s_reas
        active_s = step_ms / 1000.0
        pure_s = pure_ms / 1000.0

        rj = lp.with_suffix(".result.json")
        timed_out = False
        if rj.is_file():
            try:
                timed_out = bool(json.loads(rj.read_text(encoding="utf-8")).get("timed_out", False))
            except Exception:
                pass
        elif step_start is not None:
            timed_out = True

        stem = lp.stem
        kind = "initial"
        if "-cont" in stem:
            kind = "continue"
        elif "-finish" in stem:
            kind = "finish"
        elif "-fix" in stem:
            kind = "fix"

        pass_obj = {
            "id": stem,
            "kind": kind,
            "started_utc": started_utc,
            "wall_time_s": round(wall_s, 1),
            "active_turn_time_s": round(active_s, 1),
            "steps": s_steps,
            "tool_calls": s_tools,
            "tokens_output": s_out,
            "tokens_reasoning": s_reas,
            "tokens_generated": gen,
            "peak_context_tokens": peak_ctx,
            "avg_speed_pure_tok_s": round(pure_gen / pure_s, 1) if pure_s > 0 else 0.0,
            "avg_speed_all_turns_tok_s": round(gen / active_s, 1) if active_s > 0 else 0.0,
            "timed_out": timed_out,
            "note": pass_notes.get(stem, ""),
        }
        parsed_passes.append((t_first, pass_obj, pure_s, pure_gen, s_in, s_cr))

    parsed_passes.sort(key=lambda item: item[0])

    passes = [x[1] for x in parsed_passes]
    tot_wall = sum(p["wall_time_s"] for p in passes)
    tot_active = sum(p["active_turn_time_s"] for p in passes)
    tot_pure_s = sum(x[2] for x in parsed_passes)
    tot_pure_gen = sum(x[3] for x in parsed_passes)
    tot_in = sum(x[4] for x in parsed_passes)
    tot_cr = sum(x[5] for x in parsed_passes)
    tot_out = sum(p["tokens_output"] for p in passes)
    tot_reas = sum(p["tokens_reasoning"] for p in passes)
    tot_gen = tot_out + tot_reas
    tot_prompt = tot_in + tot_cr
    hit_pct = (tot_cr / tot_prompt * 100.0) if tot_prompt > 0 else 0.0

    # Peak single-turn speed across all passes
    peak_turn = 0.0
    for lp in log_paths:
        events = [json.loads(line) for line in lp.read_text(encoding="utf-8").splitlines() if line.strip()]
        st = None
        sh = False
        for ev in events:
            et = ev.get("type")
            ts = ev.get("timestamp", 0)
            part = ev.get("part", {})
            if et == "step_start":
                st = ts
                sh = False
            elif et == "tool_use" and part.get("tool") in ("shell", "bash"):
                sh = True
            elif et == "step_finish":
                if st is not None and not sh:
                    tk = part.get("tokens", {})
                    g = int(tk.get("output", 0)) + int(tk.get("reasoning", 0))
                    dt = ts - st
                    if dt >= 5000 and g >= 500:
                        peak_turn = max(peak_turn, g / (dt / 1000.0))
                st = None

    return {
        "passes_count": len(passes),
        "steps": sum(p["steps"] for p in passes),
        "tool_calls": sum(p["tool_calls"] for p in passes),
        "wall_time_s": round(tot_wall, 1),
        "active_turn_time_s": round(tot_active, 1),
        "pure_gen_time_s": round(tot_pure_s, 1),
        "tokens_output": tot_out,
        "tokens_reasoning": tot_reas,
        "tokens_generated": tot_gen,
        "tokens_input_uncached": tot_in,
        "tokens_cache_read": tot_cr,
        "tokens_prompt_total": tot_prompt,
        "kv_cache_hit_pct": round(hit_pct, 1),
        "peak_context_tokens": max((p["peak_context_tokens"] for p in passes), default=0),
        "avg_speed_pure_tok_s": round(tot_pure_gen / tot_pure_s, 1) if tot_pure_s > 0 else 0.0,
        "avg_speed_all_turns_tok_s": round(tot_gen / tot_active, 1) if tot_active > 0 else 0.0,
        "peak_turn_speed_tok_s": round(peak_turn, 1),
        "speed_methodology": (
            "Measured from OpenCode JSONL step timestamps. Non-shell average divides output plus "
            "reasoning tokens by total turn duration across steps with no shell tool calls. "
            "All-turns average includes local shell and headless Chrome verification time."
        ),
        "passes": passes,
    }


def copy_clean_app(src_dir: Path, dst_dir: Path) -> dict[str, Any]:
    if dst_dir.exists():
        shutil.rmtree(dst_dir)
    dst_dir.mkdir(parents=True, exist_ok=True)
    files: list[str] = []
    total_lines = 0
    total_bytes = 0
    for p in sorted(src_dir.rglob("*")):
        rel_parts = p.relative_to(src_dir).parts
        if ".git" in rel_parts or "node_modules" in rel_parts or "__pycache__" in rel_parts:
            continue
        if any(part == ".DS_Store" for part in rel_parts):
            continue
        if p.is_file():
            out = dst_dir / p.relative_to(src_dir)
            out.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, out)
            files.append(p.relative_to(src_dir).as_posix())
            data = out.read_bytes()
            total_bytes += len(data)
            total_lines += len(data.decode("utf-8", errors="replace").splitlines())
    return {
        "files_count": len(files),
        "total_lines": total_lines,
        "total_bytes": total_bytes,
        "external_dependencies": 0,
        "files": files,
    }


def convert_preview(src_img: Path, dst_webp: Path, width: int = 1280) -> None:
    if shutil.which("cwebp"):
        subprocess.run(
            ["cwebp", "-quiet", "-q", "84", "-resize", str(width), "0", str(src_img), "-o", str(dst_webp)],
            check=True,
        )
        return
    from PIL import Image

    with Image.open(src_img) as im:
        ratio = width / im.width
        im = im.resize((width, int(round(im.height * ratio))), Image.Resampling.LANCZOS)
        im.save(dst_webp, "WEBP", quality=84)


def main() -> None:
    ap = argparse.ArgumentParser(description="Import an OpenCode HTML demo into demos/<slug>/.")
    ap.add_argument("--slug", required=True)
    ap.add_argument("--title", required=True)
    ap.add_argument("--summary", required=True)
    ap.add_argument("--src-app", type=Path, required=True)
    ap.add_argument("--preview", type=Path, required=True)
    ap.add_argument("--prompt", type=Path, required=True)
    ap.add_argument("--logs", type=Path, nargs="+", required=True)
    ap.add_argument("--model-name", required=True)
    ap.add_argument("--quant", default="Cloud API")
    ap.add_argument("--hardware", required=True)
    ap.add_argument("--category", default="WebGL2 Simulation")
    ap.add_argument("--tags", nargs="*", default=["WebGL2", "Zero Dependencies"])
    args = ap.parse_args()

    demo_dir = DEMOS_DIR / args.slug
    demo_dir.mkdir(parents=True, exist_ok=True)

    code_info = copy_clean_app(args.src_app, demo_dir / "app")
    convert_preview(args.preview, demo_dir / "preview.webp")
    shutil.copy2(args.prompt, demo_dir / "prompt.txt")
    gen_info = parse_jsonl_logs(args.logs)

    created_at = (
        gen_info["passes"][-1]["started_utc"][:10]
        if gen_info["passes"]
        else datetime.date.today().isoformat()
    )

    meta = {
        "slug": args.slug,
        "title": args.title,
        "summary": args.summary,
        "featured": False,
        "order": 100,
        "created_at": created_at,
        "category": args.category,
        "tags": args.tags,
        "entry": "app/index.html",
        "preview": "preview.webp",
        "prompt_file": "prompt.txt",
        "highlights": [],
        "model": {
            "name": args.model_name,
            "quantization": args.quant,
        },
        "runtime": {
            "harness": "OpenCode (standalone, zero MCP)",
        },
        "hardware": {
            "name": args.hardware,
        },
        "generation": gen_info,
        "code": code_info,
    }
    (demo_dir / "meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    print(f"Imported {args.slug} -> {demo_dir}")
    subprocess.run(["python3", str(ROOT / "scripts" / "build_catalog.py")], check=True)


if __name__ == "__main__":
    main()
