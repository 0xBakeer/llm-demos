#!/usr/bin/env python3
"""Validate demos/*/meta.json and regenerate manifest.json and README files."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any
from seo_pages import generated_files

ROOT = Path(__file__).resolve().parent.parent
DEMOS_DIR = ROOT / "demos"
MANIFEST_PATH = DEMOS_DIR / "manifest.json"
ROOT_README = ROOT / "README.md"

CATALOG_START = "<!-- CATALOG:START -->"
CATALOG_END = "<!-- CATALOG:END -->"

REQUIRED_TOP = (
    "slug",
    "title",
    "summary",
    "created_at",
    "entry",
    "preview",
    "model",
    "hardware",
    "generation",
    "code",
)


def fmt_int(n: int | float | None) -> str:
    if n is None:
        return "-"
    return f"{int(round(n)):,}"


def fmt_compact(n: int | float | None) -> str:
    if n is None:
        return "-"
    v = float(n)
    if v >= 1_000_000:
        return f"{v / 1_000_000:.2f}M"
    if v >= 1_000:
        return f"{v / 1_000:.1f}k"
    return str(int(round(v)))


def fmt_duration(seconds: float | None) -> str:
    if seconds is None:
        return "-"
    s = int(round(seconds))
    if s < 60:
        return f"{s} s"
    mins, rem = divmod(s, 60)
    if mins < 60:
        return f"{mins}m {rem:02d}s"
    hrs, rem_m = divmod(mins, 60)
    return f"{hrs}h {rem_m:02d}m"


def fmt_kb(num_bytes: int) -> str:
    return f"{num_bytes / 1024.0:.1f} KB"


TEXT_CODE_EXTS = {".html", ".css", ".js", ".mjs", ".glsl", ".vert", ".frag", ".svg", ".json", ".txt", ".md"}


def scan_app_code(app_dir: Path) -> dict[str, Any]:
    files: list[str] = []
    total_lines = 0
    total_bytes = 0
    for p in sorted(app_dir.rglob("*")):
        if not p.is_file():
            continue
        if any(part.startswith(".") for part in p.relative_to(app_dir).parts):
            continue
        rel = p.relative_to(app_dir).as_posix()
        files.append(rel)
        data = p.read_bytes()
        total_bytes += len(data)
        if p.suffix.lower() in TEXT_CODE_EXTS:
            try:
                total_lines += len(data.decode("utf-8", errors="replace").splitlines())
            except Exception:
                pass
    return {
        "files_count": len(files),
        "total_lines": total_lines,
        "total_bytes": total_bytes,
        "files": files,
    }


def validate_demo(demo_dir: Path, sync_code: bool = False) -> dict[str, Any]:
    meta_path = demo_dir / "meta.json"
    if not meta_path.is_file():
        raise FileNotFoundError(f"Missing {meta_path}")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))

    for key in REQUIRED_TOP:
        if key not in meta:
            raise ValueError(f"{meta_path}: missing required key '{key}'")

    if meta["slug"] != demo_dir.name:
        raise ValueError(f"{meta_path}: slug '{meta['slug']}' != directory '{demo_dir.name}'")

    entry_path = demo_dir / meta["entry"]
    if not entry_path.is_file():
        raise FileNotFoundError(f"{meta_path}: entry file not found: {entry_path}")

    preview_path = demo_dir / meta["preview"]
    if not preview_path.is_file():
        raise FileNotFoundError(f"{meta_path}: preview file not found: {preview_path}")

    if meta.get("prompt_file"):
        prompt_path = demo_dir / meta["prompt_file"]
        if not prompt_path.is_file():
            raise FileNotFoundError(f"{meta_path}: prompt file not found: {prompt_path}")

    app_dir = entry_path.parent
    if sync_code:
        scanned = scan_app_code(app_dir)
        meta["code"]["files_count"] = scanned["files_count"]
        meta["code"]["total_lines"] = scanned["total_lines"]
        meta["code"]["total_bytes"] = scanned["total_bytes"]
        meta["code"]["files"] = scanned["files"]
        meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    return meta


def render_demo_readme(meta: dict[str, Any]) -> str:
    gen = meta["generation"]
    model = meta["model"]
    runtime = meta.get("runtime", {})
    hw = meta["hardware"]
    code = meta["code"]
    audit = meta.get("audit", {})

    lines: list[str] = []
    lines.append(f"# {meta['title']}")
    lines.append("")
    lines.append(meta["summary"])
    lines.append("")
    lines.append(f"![{meta['title']} preview]({meta['preview']})")
    lines.append("")

    if meta.get("highlights"):
        lines.append("## Features")
        lines.append("")
        for h in meta["highlights"]:
            lines.append(f"- {h}")
        lines.append("")

    lines.append("## Model and environment")
    lines.append("")
    lines.append("| Field | Value |")
    lines.append("| --- | --- |")
    lines.append(f"| Model | `{model['name']}` |")
    if model.get("deployment"):
        lines.append(f"| Deployment | `{model['deployment']}` |")
    if model.get("provider"):
        lines.append(f"| Provider | {model['provider']} |")
    if model.get("architecture"):
        lines.append(f"| Architecture | {model['architecture']} |")
    if model.get("checkpoint"):
        rev = f" (`{model['revision'][:10]}`)" if model.get("revision") else ""
        lines.append(f"| Checkpoint | `{model['checkpoint']}`{rev} |")
    quant_val = model.get("quantization") or "Cloud API"
    quant_str = f"`{quant_val}`"
    if model.get("quantization_detail"):
        quant_str += f" ({model['quantization_detail']})"
    lines.append(f"| Quantization | {quant_str} |")
    if model.get("kv_cache"):
        lines.append(f"| KV cache | `{model['kv_cache']}` |")
    if model.get("context_window"):
        lines.append(f"| Context window | {fmt_int(model['context_window'])} tokens |")
    hw_str = hw["name"]
    if hw.get("chip") or hw.get("memory"):
        parts = [p for p in (hw.get("chip"), hw.get("memory")) if p]
        hw_str += f" ({', '.join(parts)})"
    lines.append(f"| Hardware | {hw_str} |")
    if runtime.get("engine"):
        ver = f" {runtime['engine_version']}" if runtime.get("engine_version") else ""
        lines.append(f"| Inference engine | {runtime['engine']}{ver} |")
    if runtime.get("speculative_decoding"):
        lines.append(f"| Speculative decoding | `{runtime['speculative_decoding']}` |")
    if runtime.get("harness"):
        lines.append(f"| Agent harness | {runtime['harness']} |")
    if runtime.get("reasoning_effort"):
        lines.append(f"| Reasoning effort | `{runtime['reasoning_effort']}` |")
    if runtime.get("temperature") is not None:
        top_p = f", top_p `{runtime['top_p']}`" if runtime.get("top_p") is not None else ""
        lines.append(f"| Sampling | temperature `{runtime['temperature']}`{top_p} |")
    lines.append(f"| Finished | `{meta['created_at']}` |")
    author = meta.get("author") or {}
    if author.get("github"):
        gh_handle = author["github"]
        lines.append(f"| Submitted by | [@{gh_handle}](https://github.com/{gh_handle}) |")
    lines.append("")

    lines.append("## Measured generation metrics")
    lines.append("")
    lines.append("| Metric | Value |")
    lines.append("| --- | --- |")
    lines.append(f"| Passes | {gen['passes_count']} |")
    if gen.get("steps") is not None:
        lines.append(f"| Agent steps | {fmt_int(gen['steps'])} |")
    if gen.get("tool_calls") is not None:
        lines.append(f"| Tool calls | {fmt_int(gen['tool_calls'])} |")
    if gen.get("wall_time_s") is not None:
        lines.append(
            f"| Total wall time | {fmt_duration(gen['wall_time_s'])} ({gen['wall_time_s']:.1f} s) |"
        )
    if gen.get("active_turn_time_s") is not None:
        lines.append(
            f"| Active turn time | {fmt_duration(gen['active_turn_time_s'])} ({gen['active_turn_time_s']:.1f} s) |"
        )
    if gen.get("tokens_generated") is not None:
        lines.append(f"| Generated tokens (total) | {fmt_int(gen['tokens_generated'])} |")
    if gen.get("tokens_output") is not None:
        lines.append(f"| Output tokens | {fmt_int(gen['tokens_output'])} |")
    if gen.get("tokens_reasoning") is not None:
        lines.append(f"| Reasoning tokens | {fmt_int(gen['tokens_reasoning'])} |")
    if gen.get("tokens_prompt_total"):
        hit = f" ({gen['kv_cache_hit_pct']:.1f}% prefix cache hit)" if gen.get("kv_cache_hit_pct") is not None else ""
        lines.append(
            f"| Prompt tokens | {fmt_int(gen['tokens_prompt_total'])}{hit} |"
        )
    if gen.get("peak_context_tokens"):
        lines.append(f"| Peak context | {fmt_int(gen['peak_context_tokens'])} tokens |")
    if gen.get("avg_speed_pure_tok_s"):
        lines.append(
            f"| Average speed (non-shell turns) | {gen['avg_speed_pure_tok_s']:.1f} tok/s |"
        )
    if gen.get("avg_speed_all_turns_tok_s"):
        lines.append(
            f"| Average speed (all turns incl. tools) | {gen['avg_speed_all_turns_tok_s']:.1f} tok/s |"
        )
    if gen.get("peak_turn_speed_tok_s"):
        lines.append(f"| Peak turn speed | {gen['peak_turn_speed_tok_s']:.1f} tok/s |")
    lines.append(
        f"| Output code | {code['files_count']} files, {fmt_int(code['total_lines'])} lines, {fmt_kb(code['total_bytes'])}, {code.get('external_dependencies', 0)} external dependencies |"
    )
    if audit:
        lines.append(
            f"| Browser audit | {audit.get('console_errors', 0)} console errors, {audit.get('page_errors', 0)} page errors, {audit.get('failed_requests', 0)} failed requests ({audit.get('viewport', '1920x1080')}) |"
        )
    lines.append("")

    if gen.get("speed_methodology"):
        lines.append(f"Measurement note: {gen['speed_methodology']}")
        lines.append("")

    passes = gen.get("passes", [])
    if passes:
        lines.append("## Pass breakdown")
        lines.append("")
        lines.append(
            "| Pass | Kind | Wall time | Steps | Tools | Output tok | Reasoning tok | Avg tok/s | Notes |"
        )
        lines.append("| --- | --- | --- | --- | --- | --- | --- | --- | --- |")
        for p in passes:
            spd = (
                f"{p['avg_speed_pure_tok_s']:.1f}"
                if p.get("avg_speed_pure_tok_s")
                else f"{p.get('avg_speed_all_turns_tok_s', 0):.1f}"
            )
            note = (p.get("note") or "").replace("|", "/")
            lines.append(
                f"| `{p['id']}` | {p.get('kind', '')} | {fmt_duration(p['wall_time_s'])} | "
                f"{p.get('steps', 0)} | {p.get('tool_calls', 0)} | {fmt_int(p.get('tokens_output', 0))} | "
                f"{fmt_int(p.get('tokens_reasoning', 0))} | {spd} | {note} |"
            )
        lines.append("")

    lines.append("## Files")
    lines.append("")
    lines.append(f"- Runnable entry: [`{meta['entry']}`]({meta['entry']})")
    lines.append("- Structured metadata: [`meta.json`](meta.json)")
    if meta.get("prompt_file"):
        lines.append(f"- Verbatim prompt: [`{meta['prompt_file']}`]({meta['prompt_file']})")
    if code.get("files"):
        lines.append(
            "- App source files: " + ", ".join(f"`app/{f}`" for f in code["files"])
        )
    lines.append("")
    lines.append("Run locally from the repository root:")
    lines.append("")
    lines.append("```bash")
    lines.append("python3 -m http.server 8080")
    lines.append(f"# open http://localhost:8080/demos/{meta['slug']}/{meta['entry']}")
    lines.append("```")
    lines.append("")

    return "\n".join(lines)


def render_root_catalog_block(demos: list[dict[str, Any]], stats: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append(
        f"{stats['demo_count']} demos, {fmt_compact(stats['total_tokens_generated'])} tokens generated, "
        f"{stats['weighted_avg_pure_tok_s']:.1f} tok/s weighted average on non-shell turns "
        f"({stats['weighted_avg_all_turns_tok_s']:.1f} tok/s including tool execution), "
        f"{fmt_int(stats['total_lines'])} lines of zero-dependency code."
    )
    lines.append("")
    lines.append(
        "| Demo | Model | Quant | Hardware | Passes | Wall time | Generated tokens | Avg speed | Code | Files |"
    )
    lines.append("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |")
    for d in demos:
        g = d["generation"]
        c = d["code"]
        slug = d["slug"]
        title_link = f"[{d['title']}](demos/{slug}/README.md)"
        run_link = f"[app](demos/{slug}/{d['entry']}), [meta](demos/{slug}/meta.json)"
        if d.get("prompt_file"):
            run_link += f", [prompt](demos/{slug}/{d['prompt_file']})"
        if g.get("tokens_generated") is not None:
            if g.get("tokens_output") is not None and g.get("tokens_reasoning") is not None:
                tok_str = (
                    f"{fmt_compact(g['tokens_generated'])} "
                    f"({fmt_compact(g['tokens_output'])} out / {fmt_compact(g['tokens_reasoning'])} think)"
                )
            else:
                tok_str = fmt_compact(g["tokens_generated"])
        elif g.get("tokens_output") is not None:
            tok_str = f"{fmt_compact(g['tokens_output'])} out"
        else:
            tok_str = "-"
        spd_val = g.get("avg_speed_pure_tok_s") or g.get("avg_speed_all_turns_tok_s")
        spd_str = f"{spd_val:.1f} tok/s" if spd_val else "-"
        lines.append(
            f"| {title_link} | `{d['model']['name']}` | `{d['model'].get('quantization') or 'Cloud API'}` | "
            f"{d['hardware']['name']} | {g['passes_count']} | {fmt_duration(g.get('wall_time_s'))} | "
            f"{tok_str} | {spd_str} | {fmt_int(c['total_lines'])} LOC | {run_link} |"
        )
    return "\n".join(lines)


def render_updated_root_readme(demos: list[dict[str, Any]], stats: dict[str, Any]) -> str | None:
    if not ROOT_README.is_file():
        return None
    txt = ROOT_README.read_text(encoding="utf-8")
    if CATALOG_START not in txt or CATALOG_END not in txt:
        return None
    before, rest = txt.split(CATALOG_START, 1)
    _, after = rest.split(CATALOG_END, 1)
    block = render_root_catalog_block(demos, stats)
    return f"{before}{CATALOG_START}\n\n{block}\n\n{CATALOG_END}{after}"


def comparison_groups(demos: list[dict[str, Any]]) -> list[list[str]]:
    """Compare only shared prompts. Preserve whitespace within the instructions."""
    groups: dict[str, list[str]] = {}
    for demo in demos:
        if demo.get("prompt_file"):
            path = DEMOS_DIR / demo["slug"] / demo["prompt_file"]
            prompt = path.read_text(encoding="utf-8").strip()
            if prompt:
                groups.setdefault(prompt, []).append(demo["slug"])
    return [slugs for slugs in groups.values() if len(slugs) > 1]


def build(sync_code: bool = False, check_only: bool = False) -> bool:
    demo_dirs = sorted(
        p for p in DEMOS_DIR.iterdir() if p.is_dir() and not p.name.startswith(".")
    )
    demos: list[dict[str, Any]] = []
    for ddir in demo_dirs:
        meta = validate_demo(ddir, sync_code=(sync_code and not check_only))
        demos.append(meta)

    demos.sort(
        key=lambda d: (
            0 if d.get("featured") else 1,
            d.get("order", 9999),
            d.get("created_at", ""),
            d["slug"],
        )
    )

    total_tokens_gen = sum(
        int(d["generation"]["tokens_generated"])
        for d in demos
        if d["generation"].get("tokens_generated") is not None
    )
    total_tokens_out = sum(
        int(d["generation"]["tokens_output"])
        for d in demos
        if d["generation"].get("tokens_output") is not None
    )
    total_tokens_reas = sum(
        int(d["generation"]["tokens_reasoning"])
        for d in demos
        if d["generation"].get("tokens_reasoning") is not None
    )
    total_wall_s = sum(
        float(d["generation"]["wall_time_s"])
        for d in demos
        if d["generation"].get("wall_time_s") is not None
    )
    total_active_s = sum(
        float(d["generation"]["active_turn_time_s"])
        for d in demos
        if d["generation"].get("active_turn_time_s") is not None
    )
    total_active_tok = sum(
        int(d["generation"]["tokens_generated"])
        for d in demos
        if d["generation"].get("active_turn_time_s")
        and d["generation"].get("tokens_generated") is not None
    )
    total_pure_s = sum(
        float(d["generation"]["pure_gen_time_s"])
        for d in demos
        if d["generation"].get("pure_gen_time_s")
        and d["generation"].get("avg_speed_pure_tok_s") is not None
    )
    total_pure_tok = sum(
        float(d["generation"]["avg_speed_pure_tok_s"])
        * float(d["generation"]["pure_gen_time_s"])
        for d in demos
        if d["generation"].get("pure_gen_time_s")
        and d["generation"].get("avg_speed_pure_tok_s") is not None
    )
    total_lines = sum(d["code"]["total_lines"] for d in demos)
    total_files = sum(d["code"]["files_count"] for d in demos)

    weighted_pure = (total_pure_tok / total_pure_s) if total_pure_s > 0 else 0.0
    weighted_all = (total_active_tok / total_active_s) if total_active_s > 0 else 0.0

    facets = {
        "models": sorted({d["model"]["name"] for d in demos}),
        "quantizations": sorted({d["model"].get("quantization") or "Cloud API" for d in demos}),
        "hardware": sorted({d["hardware"]["name"] for d in demos}),
        "categories": sorted({d.get("category", "General") for d in demos}),
        "tags": sorted({t for d in demos for t in d.get("tags", [])}),
    }

    stats = {
        "demo_count": len(demos),
        "model_count": len(facets["models"]),
        "hardware_count": len(facets["hardware"]),
        "total_tokens_generated": total_tokens_gen,
        "total_tokens_output": total_tokens_out,
        "total_tokens_reasoning": total_tokens_reas,
        "total_wall_time_s": round(total_wall_s, 1),
        "total_active_turn_time_s": round(total_active_s, 1),
        "weighted_avg_pure_tok_s": round(weighted_pure, 1),
        "weighted_avg_all_turns_tok_s": round(weighted_all, 1),
        "total_lines": total_lines,
        "total_files": total_files,
    }

    manifest = {
        "schema_version": 1,
        "stats": stats,
        "facets": facets,
        "demos": demos,
    }
    groups = comparison_groups(demos)
    if groups:
        manifest["comparisons"] = groups

    manifest_text = json.dumps(manifest, indent=2) + "\n"
    expected_files: list[tuple[Path, str]] = [(MANIFEST_PATH, manifest_text)]
    for d in demos:
        expected_files.append((DEMOS_DIR / d["slug"] / "README.md", render_demo_readme(d)))
    updated_root = render_updated_root_readme(demos, stats)
    if updated_root is not None:
        expected_files.append((ROOT_README, updated_root))

    expected_files.extend(generated_files(demos))

    if check_only:
        stale: list[str] = []
        for path, expected in expected_files:
            actual = path.read_text(encoding="utf-8") if path.is_file() else ""
            if actual != expected:
                stale.append(path.relative_to(ROOT).as_posix())
        if stale:
            print("Catalog files out of sync (run `python3 scripts/build_catalog.py --sync-code`):")
            for s in stale:
                print(f"  - {s}")
            return False
        print(f"Catalog check OK: {len(demos)} demos in sync.")
        return True

    for path, expected in expected_files:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(expected, encoding="utf-8")

    print(
        f"Built catalog: {len(demos)} demos, {fmt_int(total_tokens_gen)} tokens, "
        f"{weighted_pure:.1f} tok/s pure / {weighted_all:.1f} tok/s all turns."
    )
    return True


def main() -> None:
    ap = argparse.ArgumentParser(description="Build demos/manifest.json and README files.")
    ap.add_argument(
        "--sync-code",
        action="store_true",
        help="Recompute code file count, line count, and byte size from each demo app directory.",
    )
    ap.add_argument(
        "--check",
        action="store_true",
        help="Verify generated manifest and README files match meta.json without writing.",
    )
    args = ap.parse_args()
    ok = build(sync_code=args.sync_code, check_only=args.check)
    if not ok:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
