#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".venv",
  "venv",
  "dist",
  "build",
  "__pycache__",
  ".pytest_cache",
  ".next",
  ".nuxt"
]);

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function walkFiles(dir, predicate, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walkFiles(path.join(dir, entry.name), predicate, out);
    } else if (entry.isFile()) {
      const full = path.join(dir, entry.name);
      if (predicate(full)) out.push(full);
    }
  }
  return out;
}

function isMarkdown(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return ext === ".md" || ext === ".markdown";
}

function globToRegExp(pattern) {
  const norm = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
  let re = "^";
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i];
    if (ch === "*") {
      if (norm[i + 1] === "*") {
        if (norm[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else {
        re += "[^/]*";
      }
    } else if (ch === "?") {
      re += "[^/]";
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      re += "\\" + ch;
    } else {
      re += ch;
    }
  }
  re += "$";
  return new RegExp(re);
}

function parseTokens(rawPaths) {
  const tokens = [];
  for (const rawLine of rawPaths.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (fs.existsSync(line)) {
      tokens.push(line);
      continue;
    }
    for (const part of line.split(/\s+/)) {
      if (part) tokens.push(part);
    }
  }
  return tokens.length > 0 ? tokens : ["."];
}

function resolveTargets(rawPaths) {
  const cwd = process.cwd();
  const tokens = parseTokens(rawPaths);
  const found = new Set();
  let allFilesCache = null;

  for (const token of tokens) {
    if (/[*?]/.test(token)) {
      if (!allFilesCache) {
        allFilesCache = walkFiles(cwd, () => true).map((f) => toPosix(path.relative(cwd, f)));
      }
      const rx = globToRegExp(token);
      for (const rel of allFilesCache) {
        if (rx.test(rel)) found.add(rel);
      }
      continue;
    }

    if (!fs.existsSync(token)) {
      console.error(`Error: Path not found: ${token}`);
      process.exit(2);
    }

    const stat = fs.statSync(token);
    if (stat.isDirectory()) {
      for (const f of walkFiles(token, isMarkdown)) {
        found.add(toPosix(path.relative(cwd, path.resolve(f))));
      }
    } else if (stat.isFile()) {
      found.add(toPosix(path.relative(cwd, path.resolve(token))));
    }
  }

  return Array.from(found).sort();
}

function setOutput(name, value) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (outPath) {
    fs.appendFileSync(outPath, `${name}=${value}\n`, "utf8");
  }
}

function writeSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    fs.appendFileSync(summaryPath, markdown + "\n", "utf8");
  }
}

function escapeCell(text) {
  return String(text).replace(/\|/g, "\\|");
}

function runBatch(files, version, maxScore) {
  const isWin = process.platform === "win32";
  const pkgSpec = `prosode-slop@${version}`;
  const npxArgs = ["--yes", pkgSpec, "--json", "--ci", "--max-score", String(maxScore), ...files];
  const cmd = isWin ? (process.env.ComSpec || "cmd.exe") : "npx";
  const args = isWin ? ["/d", "/c", "npx", ...npxArgs] : npxArgs;

  const proc = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024
  });

  if (proc.error) {
    throw proc.error;
  }

  if (proc.status !== 0 && proc.status !== 1) {
    const errText = (proc.stderr || proc.stdout || "").trim();
    throw new Error(`prosode-slop exited with status ${proc.status}: ${errText}`);
  }

  const parsed = JSON.parse(proc.stdout);
  return Array.isArray(parsed) ? parsed : [parsed];
}

function main() {
  const rawPaths = process.env.INPUT_PATHS ?? ".";
  const maxScore = Number(process.env.INPUT_MAX_SCORE ?? "35");
  if (Number.isNaN(maxScore) || maxScore < 0 || maxScore > 100) {
    console.error(`Error: max-score must be a number between 0 and 100 (got "${process.env.INPUT_MAX_SCORE}").`);
    process.exit(2);
  }
  const failOnExceed = String(process.env.INPUT_FAIL_ON_EXCEED ?? "true").trim().toLowerCase() !== "false";
  const version = (process.env.INPUT_VERSION ?? "0.1.1").trim() || "0.1.1";

  const targets = resolveTargets(rawPaths);
  if (targets.length === 0) {
    console.log(`prosode-slop: no files matched paths "${rawPaths.trim()}".`);
    setOutput("max_observed_score", "0");
    setOutput("passed", "true");
    writeSummary([
      "## Prosode AI Slop & RLHF Stiffness Audit",
      "",
      `No files matched \`${rawPaths.trim()}\`. Nothing to check.`
    ].join("\n"));
    return;
  }

  const reports = [];
  const batchSize = 50;
  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    reports.push(...runBatch(batch, version, maxScore));
  }

  let maxObserved = 0;
  const failures = [];
  for (const r of reports) {
    if (r.slop_risk > maxObserved) maxObserved = r.slop_risk;
    if (r.slop_risk > maxScore) failures.push(r);
  }

  const passed = failures.length === 0;
  setOutput("max_observed_score", String(maxObserved));
  setOutput("passed", passed ? "true" : "false");

  const statusLabel = passed ? "PASS" : "FAIL";
  console.log(
    `Prosode AI Slop Audit: ${reports.length} file(s) | max score ${maxObserved}/100 | threshold <= ${maxScore} | ${statusLabel}`
  );
  for (const r of reports) {
    const tag = r.slop_risk <= maxScore ? "PASS" : "FAIL";
    console.log(
      `  [${tag}] ${r.source}: ${r.slop_risk}/100 (${r.verdict}) | std=${r.std_dev_words}w | 14-24w=${r.rlhf_band_pct}% | slop=${r.slop_hits} | triplets=${r.contrast_triplets.length} | dashes=${r.dashes}`
    );
  }

  const tableLines = [
    "## Prosode AI Slop & RLHF Stiffness Audit",
    "",
    `**Result:** ${statusLabel} | **Files audited:** ${reports.length} | **Max score:** ${maxObserved}/100 | **Threshold:** <= ${maxScore}`,
    "",
    "| File | Score | Status | Verdict | Burstiness (std) | 14-24w Band | Slop Hits | Triplets | Dashes |",
    "| --- | ---: | :---: | --- | ---: | ---: | ---: | ---: | ---: |"
  ];

  for (const r of reports) {
    const rowStatus = r.slop_risk <= maxScore ? "PASS" : "FAIL";
    tableLines.push(
      `| \`${escapeCell(r.source)}\` | ${r.slop_risk}/100 | ${rowStatus} | ${escapeCell(r.verdict)} | ${r.std_dev_words}w | ${r.rlhf_band_pct}% | ${r.slop_hits} | ${r.contrast_triplets.length} | ${r.dashes} |`
    );
  }

  tableLines.push(
    "",
    "Run interactively in browser: [prosode.dev/tools/slop-checker](https://prosode.dev/tools/slop-checker) | Pre-RLHF LoRA benchmarks: [prosode.dev/benchmarks](https://prosode.dev/benchmarks)"
  );

  writeSummary(tableLines.join("\n"));

  if (!passed && failOnExceed) {
    console.error(
      `::error::${failures.length} file(s) exceeded max-score ${maxScore} (highest: ${maxObserved}/100).`
    );
    process.exit(1);
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
