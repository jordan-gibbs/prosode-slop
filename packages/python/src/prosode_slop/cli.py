"""Command-line interface for prosode-slop."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import sys
from typing import Any

from . import __version__
from .analyzer import analyze_text


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="prosode-slop",
        description="Local AI slop & RLHF stiffness checker (https://prosode.dev/tools/slop-checker)",
        epilog=(
            "Interactive browser checker: https://prosode.dev/tools/slop-checker\n"
            "Pre-RLHF LoRA benchmarks:    https://prosode.dev/benchmarks"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("files", nargs="*", help="Files to audit (reads stdin if omitted or '-')")
    parser.add_argument("--json", action="store_true", dest="as_json", help="Output machine-readable JSON")
    parser.add_argument(
        "--ci",
        action="store_true",
        help="Exit with code 1 if any score exceeds --max-score (default: 35)",
    )
    parser.add_argument(
        "--max-score",
        type=float,
        default=None,
        help="Maximum allowed slop risk score (0-100, implies --ci)",
    )
    parser.add_argument("-q", "--quiet", action="store_true", help="Print only score and verdict")
    parser.add_argument("-s", "--sentences", action="store_true", help="Show per-sentence stiffness breakdown")
    parser.add_argument(
        "--raw",
        action="store_true",
        help="Do not strip Markdown frontmatter, code blocks, or tables",
    )
    parser.add_argument(
        "--include-quoted",
        action="store_true",
        help="Scan short quoted examples instead of ignoring them",
    )
    parser.add_argument("-v", "--version", action="version", version=f"%(prog)s {__version__}")
    return parser


def _format_report(source: str, r: dict[str, Any], *, ci: bool, max_score: float, quiet: bool, sentences: bool, multi: bool) -> str:
    prefix = f"{source}: " if multi else ""
    if quiet:
        return f"{prefix}{r['slop_risk']}/100 {r['verdict']}"

    max_str = int(max_score) if float(max_score).is_integer() else max_score
    ci_tag = ""
    if ci:
        ci_tag = f" [PASS <= {max_str}]" if r["slop_risk"] <= max_score else f" [FAIL > {max_str}]"

    lines = [
        f"{source} | Slop Risk: {r['slop_risk']}/100 ({r['verdict']}){ci_tag}",
        f"  Volume     : {r['word_count']} words | {r['sentence_count']} sentences | {r['paragraph_count']} paras (>=10w)",
        (
            f"  Cadence    : burstiness std={r['std_dev_words']}w "
            f"(mean {r['mean_words']}w, range {r['min_words']}-{r['max_words']}w) | "
            f"14-24w band={r['rlhf_band_pct']}%"
        ),
    ]
    if r["paragraph_cv"] is not None:
        cv_pct = int(math.floor(r["paragraph_cv"] * 100 + 0.5))
        para_str = f"{cv_pct}% CV ({'uniform' if r['paragraph_uniform'] else 'varied'})"
    else:
        para_str = "N/A (<3 paras)"
    d2_str = f"{r['distinct_2']:.3f}" if r["distinct_2"] is not None else "N/A"
    lines.append(
        f"  Structure  : Distinct-2={d2_str} | para uniformity={para_str} | "
        f"anaphora={'flagged' if r['anaphora_flag'] else 'ok'}"
    )
    lines.append(
        f"  Tells      : slop={r['slop_hits']} ({r['slop_word_hits']} words, {r['slop_phrase_hits']} phrases) | "
        f"triplets={len(r['contrast_triplets'])} | dashes={r['dashes']} | "
        f"hedges={r['hedge_density_per_100w']}/100w"
    )

    if r["flags"]:
        lines.append("  Flags:")
        for f in r["flags"]:
            tag = "ERR " if f["severity"] == "error" else "WARN"
            lines.append(f"    [{tag}] {f['message']}")
    elif r["word_count"] > 0:
        lines.append("  Flags: none (clean human cadence)")

    if sentences and r["sentences"]:
        lines.append("  Sentences:")
        for s in r["sentences"]:
            trig = "; ".join(t["label"] for t in s["triggers"]) or "Clean"
            snippet = s["text"][:85] + "..." if len(s["text"]) > 88 else s["text"]
            lines.append(f"    S{s['index']} [{s['words']}w | {s['level']} ({s['stiffness_points']}pts)] {snippet}")
            if s["triggers"]:
                lines.append(f"       -> {trig}")

    return "\n".join(lines)


def _read_stdin() -> str:
    if hasattr(sys.stdin, "buffer") and sys.stdin.buffer is not None:
        return sys.stdin.buffer.read().decode("utf-8", errors="replace")
    return sys.stdin.read()


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    ci = args.ci or (args.max_score is not None)
    max_score = 35.0 if args.max_score is None else args.max_score

    inputs: list[tuple[str, str]] = []
    if not args.files:
        if sys.stdin.isatty():
            parser.print_help()
            return 0
        inputs.append(("stdin", _read_stdin()))
    else:
        for f in args.files:
            if f == "-":
                inputs.append(("stdin", _read_stdin()))
                continue
            p = Path(f)
            if not p.exists():
                print(f"Error: File not found: {f}", file=sys.stderr)
                return 2
            if p.is_dir():
                print(f"Error: Path is a directory: {f}", file=sys.stderr)
                return 2
            inputs.append((f, p.read_text(encoding="utf-8")))

    reports: list[dict[str, Any]] = []
    for source, text in inputs:
        report = analyze_text(
            text,
            strip_md=not args.raw,
            ignore_quoted=not args.include_quoted,
        )
        out: dict[str, Any] = {"source": source, **report}
        if ci:
            out["max_score"] = int(max_score) if float(max_score).is_integer() else max_score
            out["passed"] = report["slop_risk"] <= max_score
        reports.append(out)

    if args.as_json:
        payload: Any = reports[0] if len(reports) == 1 else reports
        print(json.dumps(payload, indent=2))
    else:
        multi = len(reports) > 1
        rendered = [
            _format_report(
                r["source"],
                r,
                ci=ci,
                max_score=max_score,
                quiet=args.quiet,
                sentences=args.sentences,
                multi=multi,
            )
            for r in reports
        ]
        print("\n\n".join(rendered))

    if ci and any(r["slop_risk"] > max_score for r in reports):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
