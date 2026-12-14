# prosode-slop

Zero-dependency Python CLI and library for catching AI slop, RLHF sentence-length compression, contrast triplets, and overused chat-model vocabulary locally.

- Interactive browser version: [prosode.dev/tools/slop-checker](https://prosode.dev/tools/slop-checker)
- Pre-RLHF LoRA benchmark data: [prosode.dev/benchmarks](https://prosode.dev/benchmarks)

Nothing leaves your machine. No API keys, no network calls, no external runtime dependencies (Python 3.9+ stdlib only).

## Install

```bash
pip install prosode-slop
```

## CLI quick start

Audit a single draft:

```bash
prosode-slop draft.md
```

Pipe from stdin:

```bash
cat draft.md | prosode-slop
```

Gate Markdown files in CI and fail above a score threshold:

```bash
prosode-slop posts/*.md --ci --max-score 35
```

Emit machine-readable JSON for agent pipelines or CI checks:

```bash
prosode-slop draft.md --json
```

Print only the numeric score and verdict:

```bash
prosode-slop draft.md --quiet
```

## CLI options

| Flag | Description |
| --- | --- |
| `--json` | Emit JSON report (object for 1 input, array for multiple files) |
| `--ci` | Exit with code `1` if any input exceeds `--max-score` (default `35`) |
| `--max-score <n>` | Custom maximum allowed score `0-100` (implies `--ci`) |
| `-q, --quiet` | Print only `<score>/100 <verdict>` |
| `-s, --sentences` | Include per-sentence stiffness breakdown in terminal output |
| `--raw` | Disable Markdown stripping (YAML frontmatter, fenced code, tables) |
| `--include-quoted` | Scan short double-quoted examples instead of ignoring them |
| `-v, --version` | Print package version |
| `-h, --help` | Show CLI usage |

## Python API

```python
from prosode_slop import analyze_text

report = analyze_text(my_draft)
print(report["slop_risk"], report["verdict"], report["std_dev_words"])
```

Optional keyword arguments:

```python
report = analyze_text(my_draft, strip_md=True, ignore_quoted=True)
```

## What it measures

Every check matches the calibrated stylometric engine at [prosode.dev/tools/slop-checker](https://prosode.dev/tools/slop-checker):

- **Slop risk score (0 to 100) + verdict band**: Normalized per 100 words (`<= 18` clean human cadence, `19-50` moderate RLHF tells, `> 50` high AI slop risk).
- **211 calibrated lexicon patterns**: 121 overused RLHF words, 60 cliche phrases, and 30 hedge/transition adverbs (deduplicated inside matched phrases, with short quoted examples ignored by default).
- **Sentence-length burstiness (std dev) and 14-24w RLHF band %**: Chat models trained with preference tuning compress sentences into a narrow 14 to 24 word band (std dev below 5.5 words).
- **Contrast triplets**: Catches binary reframes like `not just X, it's Y`, `isn't merely X; it's Y`, and `less about X, more about Y`.
- **Paragraph uniformity CV**: Flags 3+ paragraphs with nearly identical word counts (`CV < 0.18` or `std < 8w`).
- **Distinct-2 lexical diversity**: Unique bigram ratio across the draft.
- **Anaphora and starter repetition**: Flags words repeated 3+ times as sentence openers or `>= 45%` generic `The` / `This` / `It` openers.
- **Em/en-dash counts, opener/closer cliches, rule-of-three triads, and per-sentence stiffness flags**.

## Fixing the root cause

Prompt rules struggle to fix sentence-length compression because RLHF weights keep pulling prose back toward the 14 to 24 word comfort zone. See [prosode.dev/benchmarks](https://prosode.dev/benchmarks) for head-to-head measurements comparing prompted frontier models against private LoRA adapters trained on pre-RLHF base weights.

## License

MIT
