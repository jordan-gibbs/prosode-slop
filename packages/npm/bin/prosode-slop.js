#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { analyzeText } from "../src/analyzer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));

function printHelp() {
  console.log(`prosode-slop v${pkg.version} - Local AI slop & RLHF stiffness checker

Usage:
  prosode-slop [options] [file ...]
  cat draft.md | prosode-slop [options]

Options:
  --json                 Output machine-readable JSON
  --ci                   Exit with code 1 if score exceeds --max-score (default: 35)
  --max-score <n>        Maximum allowed slop risk score (0-100, implies --ci)
  -q, --quiet            Print only score and verdict
  -s, --sentences        Show per-sentence stiffness breakdown
  --raw                  Do not strip Markdown frontmatter, code blocks, or tables
  --include-quoted       Scan short quoted examples instead of ignoring them
  -v, --version          Print version
  -h, --help             Show this help message

Interactive browser checker: https://prosode.dev/tools/slop-checker
Pre-RLHF LoRA benchmarks:    https://prosode.dev/benchmarks`);
}

function parseArgs(argv) {
  const opts = {
    json: false,
    ci: false,
    maxScore: 35,
    quiet: false,
    sentences: false,
    raw: false,
    includeQuoted: false,
    help: false,
    version: false,
    files: []
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") {
      opts.json = true;
    } else if (arg === "--ci") {
      opts.ci = true;
    } else if (arg === "--max-score") {
      const next = argv[++i];
      if (next === undefined || Number.isNaN(Number(next))) {
        throw new Error("--max-score requires a numeric value (0-100).");
      }
      opts.maxScore = Number(next);
      opts.ci = true;
    } else if (arg.startsWith("--max-score=")) {
      const val = Number(arg.slice("--max-score=".length));
      if (Number.isNaN(val)) {
        throw new Error("--max-score requires a numeric value (0-100).");
      }
      opts.maxScore = val;
      opts.ci = true;
    } else if (arg === "--quiet" || arg === "-q") {
      opts.quiet = true;
    } else if (arg === "--sentences" || arg === "-s") {
      opts.sentences = true;
    } else if (arg === "--raw") {
      opts.raw = true;
    } else if (arg === "--include-quoted") {
      opts.includeQuoted = true;
    } else if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--version" || arg === "-v") {
      opts.version = true;
    } else if (arg === "-") {
      opts.files.push("-");
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      opts.files.push(arg);
    }
  }
  return opts;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function formatReport(source, r, opts, multi) {
  const prefix = multi ? `${source}: ` : "";
  if (opts.quiet) {
    return `${prefix}${r.slop_risk}/100 ${r.verdict}`;
  }

  const lines = [];
  const ciTag = opts.ci
    ? (r.slop_risk <= opts.maxScore ? ` [PASS <= ${opts.maxScore}]` : ` [FAIL > ${opts.maxScore}]`)
    : "";

  lines.push(`${source} | Slop Risk: ${r.slop_risk}/100 (${r.verdict})${ciTag}`);
  lines.push(
    `  Volume     : ${r.word_count} words | ${r.sentence_count} sentences | ${r.paragraph_count} paras (>=10w)`
  );
  lines.push(
    `  Cadence    : burstiness std=${r.std_dev_words}w (mean ${r.mean_words}w, range ${r.min_words}-${r.max_words}w) | 14-24w band=${r.rlhf_band_pct}%`
  );
  const paraStr = r.paragraph_cv !== null
    ? `${Math.round(r.paragraph_cv * 100)}% CV (${r.paragraph_uniform ? "uniform" : "varied"})`
    : "N/A (<3 paras)";
  const d2Str = r.distinct_2 !== null ? r.distinct_2.toFixed(3) : "N/A";
  lines.push(
    `  Structure  : Distinct-2=${d2Str} | para uniformity=${paraStr} | anaphora=${r.anaphora_flag ? "flagged" : "ok"}`
  );
  lines.push(
    `  Tells      : slop=${r.slop_hits} (${r.slop_word_hits} words, ${r.slop_phrase_hits} phrases) | triplets=${r.contrast_triplets.length} | dashes=${r.dashes} | hedges=${r.hedge_density_per_100w}/100w`
  );

  if (r.flags.length > 0) {
    lines.push("  Flags:");
    for (const f of r.flags) {
      const tag = f.severity === "error" ? "ERR " : "WARN";
      lines.push(`    [${tag}] ${f.message}`);
    }
  } else if (r.word_count > 0) {
    lines.push("  Flags: none (clean human cadence)");
  }

  if (opts.sentences && r.sentences.length > 0) {
    lines.push("  Sentences:");
    for (const s of r.sentences) {
      const trig = s.triggers.map((t) => t.label).join("; ") || "Clean";
      const snippet = s.text.length > 88 ? s.text.slice(0, 85) + "..." : s.text;
      lines.push(`    S${s.index} [${s.words}w | ${s.level} (${s.stiffness_points}pts)] ${snippet}`);
      if (s.triggers.length > 0) {
        lines.push(`       -> ${trig}`);
      }
    }
  }

  return lines.join("\n");
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }
  if (opts.version) {
    console.log(pkg.version);
    process.exit(0);
  }

  const inputs = [];
  if (opts.files.length === 0) {
    if (process.stdin.isTTY) {
      printHelp();
      process.exit(0);
    }
    const text = await readStdin();
    inputs.push({ source: "stdin", text });
  } else {
    for (const file of opts.files) {
      if (file === "-") {
        inputs.push({ source: "stdin", text: await readStdin() });
      } else {
        if (!fs.existsSync(file)) {
          console.error(`Error: File not found: ${file}`);
          process.exit(2);
        }
        const stat = fs.statSync(file);
        if (stat.isDirectory()) {
          console.error(`Error: Path is a directory: ${file}`);
          process.exit(2);
        }
        inputs.push({ source: file, text: fs.readFileSync(file, "utf8") });
      }
    }
  }

  const reports = inputs.map(({ source, text }) => {
    const report = analyzeText(text, {
      stripMarkdown: !opts.raw,
      ignoreQuoted: !opts.includeQuoted
    });
    const out = { source, ...report };
    if (opts.ci) {
      out.max_score = opts.maxScore;
      out.passed = report.slop_risk <= opts.maxScore;
    }
    return out;
  });

  if (opts.json) {
    const payload = reports.length === 1 ? reports[0] : reports;
    console.log(JSON.stringify(payload, null, 2));
  } else {
    const multi = reports.length > 1;
    console.log(reports.map((r) => formatReport(r.source, r, opts, multi)).join("\n\n"));
  }

  if (opts.ci && reports.some((r) => r.slop_risk > opts.maxScore)) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(2);
});
