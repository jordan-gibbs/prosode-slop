"""Tests for prosode_slop analyzer and CLI."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys

from prosode_slop import (
    HEDGE_TRANSITIONS,
    SLOP_PHRASES,
    SLOP_WORDS,
    TOTAL_LEXICON,
    analyze_text,
    split_sentences,
    strip_markdown,
    strip_quoted_examples,
)
from prosode_slop.cli import main

SAMPLE_SLOP = "\n\n".join(
    [
        "In today's fast-paced digital landscape, building authentic outbound messaging isn't just a nice-to-have; it's a pivotal advantage for growing teams. When it comes to scaling founder outreach, most organizations still rely on shared prompt templates, yet it's worth noting that buyers spot robotic writing within seconds. This pattern underscores why voice consistency matters so much across modern channels.",
        "This gap becomes harder to ignore as weekly publishing volume increases across sales and marketing teams. Moreover, stacking long style guides into every API request creates an intricate set of brittle rules\u2014leaving writers to navigate rising token costs without fixing cadence drift. Essentially, standard chat models fall back on predictable sentence rhythms that smooth out grammar while flattening original perspective.",
        "This shift toward private voice fine-tuning doesn't just improve writing speed; it helps teams build lasting trust with skeptical readers. Furthermore, training small adapters on real historical writing allows founders to maintain seamless brand consistency without hours of manual rewrites. Notably, a focused workflow can bridge the gap between team velocity and credible human voice\u2014a nuanced balance that remains vital in crowded inboxes.",
        "Ultimately, investing in tailored voice models stands as a clear signal of thoughtful product design in a crowded market. At the end of the day, strong communication is about earning attention through clarity, relevance, and genuine conviction. In conclusion, teams that build on clean writing samples today will be well positioned for stronger reader trust tomorrow.",
    ]
)

SAMPLE_CLEAN = "\n\n".join(
    [
        "Prompting chat models for personal voice broke down on our third production test. Short replies looked fine. Once a draft crossed 300 words, though, sentence lengths flattened out into polite 18-word blocks and started appending tidy summary lines I would never send to a customer.",
        "We logged 400 cold emails and investor updates generated with a 2,400-token style prompt. Even after banning 40 buzzwords in the system instructions, the model kept returning to binary reframes and soft hedges. Why? Post-training reward models bake that cadence into the weights themselves, so negative prompt rules fight the base probability distribution on every token. Moving our adapter training onto pure pre-RLHF Qwen3.5-9B-Base weights changed the distribution in three minutes. On 40 held-out drafts written from terse bullet notes, Imbue AI probability fell from 88.1% to 24.9%, while 39 of 40 source facts stayed intact without a single manual rewrite.",
        "Two practical lessons came out of that run. First, collect 30 to 100 plain examples from one channel instead of mixing tweets with long legal memos in the same dataset. Second, pass raw facts at inference time rather than adjectives about tone. Most teams spend weeks tuning prompt adjectives when their real bottleneck is training distribution. If you want drafts that sound like your own engineering notes, fix the weights instead of piling on system rules. Clean inputs beat clever prompts every single week.",
    ]
)


def test_lexicon_count_is_exact_211() -> None:
    assert len(SLOP_WORDS) == 121
    assert len(HEDGE_TRANSITIONS) == 30
    assert len(SLOP_PHRASES) == 60
    assert TOTAL_LEXICON == 211


def test_sample_slop_matches_browser_calibration() -> None:
    r = analyze_text(SAMPLE_SLOP)
    assert r["slop_risk"] == 78
    assert r["verdict_band"] == "high"
    assert r["word_count"] == 239
    assert r["sentence_count"] == 12
    assert r["paragraph_count"] == 4
    assert r["std_dev_words"] == 4.17
    assert r["rlhf_band_pct"] == 75.0
    assert r["paragraph_cv"] == 0.059
    assert r["paragraph_uniform"] is True
    assert r["distinct_2"] == 1.0
    assert r["anaphora_flag"] is True
    assert r["repeated_starters"] == [{"word": "this", "count": 3}]
    assert r["dashes"] == 2
    assert len(r["contrast_triplets"]) == 2
    assert r["slop_word_hits"] == 7
    assert r["slop_phrase_hits"] == 8
    assert r["slop_hits"] == 15
    assert r["hedge_count"] == 5
    assert r["hedge_density_per_100w"] == 2.09
    assert r["opener_cliche"] is True
    assert r["closer_cliche"] is True
    assert r["rule_of_three_count"] == 1
    assert len(r["sentences"]) == 12
    assert any(s["level"] == "High" for s in r["sentences"])


def test_sample_clean_matches_browser_calibration() -> None:
    r = analyze_text(SAMPLE_CLEAN)
    assert r["slop_risk"] == 0
    assert r["verdict_band"] == "clean"
    assert r["word_count"] == 234
    assert r["sentence_count"] == 15
    assert r["paragraph_count"] == 3
    assert r["std_dev_words"] == 8.54
    assert r["rlhf_band_pct"] == 46.7
    assert r["paragraph_cv"] == 0.39
    assert r["paragraph_uniform"] is False
    assert r["distinct_2"] == 0.988
    assert r["anaphora_flag"] is False
    assert r["dashes"] == 0
    assert r["contrast_triplets"] == []
    assert r["slop_hits"] == 0
    assert r["hedge_count"] == 0
    assert r["opener_cliche"] is False
    assert r["closer_cliche"] is False


def test_quoted_examples_ignored_by_default() -> None:
    prose = (
        'Writers often joke about banning "delve into the tapestry" and '
        '"not just fast, it is transformative" from internal docs. Short concrete sentences read better.'
    )
    ignored = analyze_text(prose)
    assert ignored["slop_hits"] == 0
    assert ignored["contrast_triplets"] == []

    included = analyze_text(prose, ignore_quoted=False)
    assert included["slop_hits"] >= 2
    assert len(included["contrast_triplets"]) == 1


def test_markdown_stripping() -> None:
    md = "\n".join(
        [
            "---",
            "title: Delve into the tapestry",
            "---",
            "",
            "# Seamless heading",
            "",
            "```python",
            "# delve tapestry leverage",
            "paradigm = 'robust'",
            "```",
            "",
            "| Col A | Col B |",
            "| --- | --- |",
            "| delve | tapestry |",
            "",
            "Check `leverage_score` in [the benchmark page](https://prosode.dev/benchmarks). Short lines hold up well.",
        ]
    )
    stripped = strip_markdown(md)
    assert "paradigm" not in stripped
    assert "Seamless heading" not in stripped
    assert "the benchmark page" in stripped

    r = analyze_text(md)
    assert r["slop_hits"] == 0
    assert r["sentence_count"] == 2


def test_empty_input() -> None:
    r = analyze_text("   \n\n  ")
    assert r["word_count"] == 0
    assert r["sentence_count"] == 0
    assert r["slop_risk"] == 0
    assert r["verdict_band"] == "empty"
    assert r["distinct_2"] is None
    assert r["paragraph_cv"] is None


def test_helpers() -> None:
    sample = 'Avoid "delve" here.'
    assert len(strip_quoted_examples(sample)) == len(sample)
    sents = split_sentences("Visit prosode.dev for v2.5 numbers. Dr. Smith ran 40 tests.")
    assert len(sents) == 2


def test_cli_modes(tmp_path: Path, capsys) -> None:
    slop_file = tmp_path / "slop.md"
    clean_file = tmp_path / "clean.md"
    slop_file.write_text(SAMPLE_SLOP, encoding="utf-8")
    clean_file.write_text(SAMPLE_CLEAN, encoding="utf-8")

    # Single file JSON
    code = main([str(slop_file), "--json"])
    assert code == 0
    data = json.loads(capsys.readouterr().out)
    assert data["slop_risk"] == 78

    # Multiple files JSON
    code = main([str(slop_file), str(clean_file), "--json"])
    assert code == 0
    multi = json.loads(capsys.readouterr().out)
    assert len(multi) == 2
    assert multi[0]["slop_risk"] == 78
    assert multi[1]["slop_risk"] == 0

    # CI fail
    code = main([str(slop_file), "--ci", "--max-score", "35"])
    assert code == 1
    out = capsys.readouterr().out
    assert "FAIL > 35" in out

    # CI pass
    code = main([str(clean_file), "--ci", "--max-score", "35"])
    assert code == 0
    out = capsys.readouterr().out
    assert "PASS <= 35" in out

    # Quiet
    code = main([str(clean_file), "--quiet"])
    assert code == 0
    assert capsys.readouterr().out.strip() == "0/100 Clean human cadence"

    # Sentences flag
    code = main([str(slop_file), "--sentences"])
    assert code == 0
    out = capsys.readouterr().out
    assert "Sentences:" in out
    assert "S1 [" in out


def test_cli_stdin_subprocess() -> None:
    pkg_src = str(Path(__file__).resolve().parent.parent / "src")
    proc = subprocess.run(
        [sys.executable, "-m", "prosode_slop.cli", "--quiet"],
        input=SAMPLE_SLOP,
        text=True,
        encoding="utf-8",
        capture_output=True,
        env={"PYTHONPATH": pkg_src},
        check=False,
    )
    assert proc.returncode == 0
    assert proc.stdout.strip() == "78/100 High AI slop & stiffness risk"
