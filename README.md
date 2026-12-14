# prosode-slop

[![npm version](https://img.shields.io/npm/v/prosode-slop.svg)](https://www.npmjs.com/package/prosode-slop)
[![PyPI version](https://img.shields.io/pypi/v/prosode-slop.svg)](https://pypi.org/project/prosode-slop/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://github.com/jordan-gibbs/prosode-slop/blob/main/LICENSE)

Zero-dependency CLI, library, pre-commit hook, and GitHub Action for catching AI slop, RLHF sentence-length stiffness, contrast triplets, and 211 calibrated lexicon patterns locally.

Nothing leaves your machine. No API keys, no network calls, and no runtime dependencies.

## Quick start

### Node.js CLI (npx)

Run directly on any Markdown or text file:

```bash
npx prosode-slop draft.md
```

Audit multiple files in CI and fail above a score threshold:

```bash
npx prosode-slop posts/*.md --ci --max-score 35
```

Pipe from stdin or emit JSON for scripts and agent loops:

```bash
cat draft.md | npx prosode-slop --json
```

### Python CLI & library (PyPI)

```bash
pip install prosode-slop
prosode-slop draft.md
```

Use directly in Python:

```python
from prosode_slop import analyze_text

report = analyze_text(open("draft.md", encoding="utf-8").read())
print(report["slop_risk"], report["verdict"], report["std_dev_words"])
```

### GitHub Action

Lint Markdown docs, release notes, and blog PRs on every push. The action posts a per-file Markdown table to the GitHub Job Summary and exposes `max_observed_score` and `passed` outputs.

```yaml
name: Prose quality check

on:
  pull_request:
    paths:
      - "docs/**"
      - "blog/**"

jobs:
  slop-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: jordan-gibbs/prosode-slop@v0.1.1
        with:
          paths: |
            README.md
            docs/**/*.md
          max-score: "35"
          fail-on-exceed: "true"
```

#### Action inputs

| Input | Default | Description |
| --- | --- | --- |
| `paths` | `.` | Space- or newline-separated files, directories (recursively scans `.md`), or glob patterns |
| `max-score` | `35` | Maximum allowed slop risk score (`0` to `100`) |
| `fail-on-exceed` | `true` | Fail the step when any audited file exceeds `max-score` |
| `version` | `0.1.1` | Version of the `prosode-slop` npm package invoked via `npx` |

#### Action outputs

| Output | Description |
| --- | --- |
| `max_observed_score` | Highest slop risk score across all audited files |
| `passed` | `true` when every file scored at or below `max-score`, otherwise `false` |

### Pre-commit hook

Add this block to `.pre-commit-config.yaml` to gate Markdown commits locally:

```yaml
repos:
  - repo: https://github.com/jordan-gibbs/prosode-slop
    rev: v0.1.1
    hooks:
      - id: prosode-slop
        args: ["--max-score", "35"]
```

Prefer Node.js without a Python virtualenv? Use a local hook instead:

```yaml
repos:
  - repo: local
    hooks:
      - id: prosode-slop
        name: Prosode AI Slop Checker
        entry: npx --yes prosode-slop@0.1.1 --ci --max-score 35
        language: system
        types: [markdown]
```

## What gets measured

Every metric matches the interactive browser tool at [prosode.dev/tools/slop-checker](https://prosode.dev/tools/slop-checker):

- **Slop risk score (`0-100`) and verdict band**: Normalized per 100 words (`<= 18` clean human cadence, `19-50` moderate RLHF tells, `> 50` high risk).
- **211 calibrated lexicon patterns**: 121 overused chat-model words, 60 cliche phrases, and 30 hedge transitions. Short quoted examples are ignored by default so writing about bad phrasing does not trip the linter.
- **Sentence-length burstiness and 14-24w band**: Preference-tuned chat models pack most sentences into a flat 14 to 24 word window (`std < 5.5w`). Real human prose jumps between short 5-word punches and longer 30-word explanations.
- **Contrast triplets**: Binary reframes such as `"not just X, it's Y"` or `"less about X, more about Y"`.
- **Paragraph uniformity CV**: Flags 3 or more paragraphs with near-identical word counts (`CV < 0.18` or `std < 8w`).
- **Distinct-2 diversity and anaphora**: Measures unique bigram ratio, repeated sentence starters, and generic `The` / `This` / `It` opener stacking.
- **Markdown-aware parsing**: Strips YAML frontmatter, fenced code blocks, inline code, and tables automatically (disable with `--raw`).

## Browser tool & pre-RLHF benchmarks

- Try the browser checker without installing anything: [prosode.dev/tools/slop-checker](https://prosode.dev/tools/slop-checker)
- Read the pre-RLHF LoRA benchmark results comparing prompted frontier models against private base-weight adapters: [prosode.dev/benchmarks](https://prosode.dev/benchmarks)
- Download the open evaluation dataset on Hugging Face: [polonuim210/prosode-pre-rlhf-voice-lora-eval](https://huggingface.co/datasets/polonuim210/prosode-pre-rlhf-voice-lora-eval)

## Repository layout

- `packages/npm/` holds the Node.js CLI and library published to [npm](https://www.npmjs.com/package/prosode-slop).
- `packages/python/` holds the Python CLI and library published to [PyPI](https://pypi.org/project/prosode-slop/).
- `action.yml` and `scripts/run-action.mjs` power the GitHub Action.
- `.pre-commit-hooks.yaml` and root `pyproject.toml` configure pre-commit support.

## License

MIT. Copyright (c) 2026 Thalient Labs Inc.
