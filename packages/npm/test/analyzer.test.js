import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  analyzeText,
  splitSentences,
  stripMarkdown,
  stripQuotedExamples,
  SLOP_WORDS,
  HEDGE_TRANSITIONS,
  SLOP_PHRASES,
  TOTAL_LEXICON
} from "../src/analyzer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.join(__dirname, "..", "bin", "prosode-slop.js");

export const SAMPLE_SLOP = [
  "In today's fast-paced digital landscape, building authentic outbound messaging isn't just a nice-to-have; it's a pivotal advantage for growing teams. When it comes to scaling founder outreach, most organizations still rely on shared prompt templates, yet it's worth noting that buyers spot robotic writing within seconds. This pattern underscores why voice consistency matters so much across modern channels.",
  "This gap becomes harder to ignore as weekly publishing volume increases across sales and marketing teams. Moreover, stacking long style guides into every API request creates an intricate set of brittle rules\u2014leaving writers to navigate rising token costs without fixing cadence drift. Essentially, standard chat models fall back on predictable sentence rhythms that smooth out grammar while flattening original perspective.",
  "This shift toward private voice fine-tuning doesn't just improve writing speed; it helps teams build lasting trust with skeptical readers. Furthermore, training small adapters on real historical writing allows founders to maintain seamless brand consistency without hours of manual rewrites. Notably, a focused workflow can bridge the gap between team velocity and credible human voice\u2014a nuanced balance that remains vital in crowded inboxes.",
  "Ultimately, investing in tailored voice models stands as a clear signal of thoughtful product design in a crowded market. At the end of the day, strong communication is about earning attention through clarity, relevance, and genuine conviction. In conclusion, teams that build on clean writing samples today will be well positioned for stronger reader trust tomorrow."
].join("\n\n");

export const SAMPLE_CLEAN = [
  "Prompting chat models for personal voice broke down on our third production test. Short replies looked fine. Once a draft crossed 300 words, though, sentence lengths flattened out into polite 18-word blocks and started appending tidy summary lines I would never send to a customer.",
  "We logged 400 cold emails and investor updates generated with a 2,400-token style prompt. Even after banning 40 buzzwords in the system instructions, the model kept returning to binary reframes and soft hedges. Why? Post-training reward models bake that cadence into the weights themselves, so negative prompt rules fight the base probability distribution on every token. Moving our adapter training onto pure pre-RLHF Qwen3.5-9B-Base weights changed the distribution in three minutes. On 40 held-out drafts written from terse bullet notes, Imbue AI probability fell from 88.1% to 24.9%, while 39 of 40 source facts stayed intact without a single manual rewrite.",
  "Two practical lessons came out of that run. First, collect 30 to 100 plain examples from one channel instead of mixing tweets with long legal memos in the same dataset. Second, pass raw facts at inference time rather than adjectives about tone. Most teams spend weeks tuning prompt adjectives when their real bottleneck is training distribution. If you want drafts that sound like your own engineering notes, fix the weights instead of piling on system rules. Clean inputs beat clever prompts every single week."
].join("\n\n");

test("lexicon contains exactly 211 calibrated patterns", () => {
  assert.equal(SLOP_WORDS.length, 121);
  assert.equal(HEDGE_TRANSITIONS.length, 30);
  assert.equal(SLOP_PHRASES.length, 60);
  assert.equal(TOTAL_LEXICON, 211);
});

test("SAMPLE_SLOP scores high risk with expected structural tells", () => {
  const r = analyzeText(SAMPLE_SLOP);
  assert.equal(r.lexicon_pattern_count, 211);
  assert.ok(r.slop_risk >= 70, `expected high risk >= 70, got ${r.slop_risk}`);
  assert.equal(r.verdict_band, "high");
  assert.equal(r.dashes, 2);
  assert.equal(r.contrast_triplets.length, 2);
  assert.equal(r.opener_cliche, true);
  assert.equal(r.closer_cliche, true);
  assert.equal(r.paragraph_uniform, true);
  assert.equal(r.anaphora_flag, true);
  assert.ok(r.slop_hits >= 14, `expected >= 14 slop hits, got ${r.slop_hits}`);
  assert.ok(r.hedge_count >= 5, `expected >= 5 hedges, got ${r.hedge_count}`);
  assert.ok(r.std_dev_words < 5.5, `expected low burstiness < 5.5, got ${r.std_dev_words}`);
  assert.ok(r.rlhf_band_pct > 55, `expected high 14-24w band %, got ${r.rlhf_band_pct}`);
  assert.equal(r.sentences.length, r.sentence_count);
  assert.ok(r.sentences.some((s) => s.level === "High"));
});

test("SAMPLE_CLEAN scores low risk with natural human burstiness", () => {
  const r = analyzeText(SAMPLE_CLEAN);
  assert.ok(r.slop_risk <= 15, `expected clean score <= 15, got ${r.slop_risk}`);
  assert.equal(r.verdict_band, "clean");
  assert.equal(r.dashes, 0);
  assert.equal(r.contrast_triplets.length, 0);
  assert.equal(r.slop_hits, 0);
  assert.equal(r.hedge_count, 0);
  assert.equal(r.opener_cliche, false);
  assert.equal(r.closer_cliche, false);
  assert.equal(r.paragraph_uniform, false);
  assert.ok(r.std_dev_words > 6.5, `expected healthy burstiness > 6.5, got ${r.std_dev_words}`);
  assert.ok(r.distinct_2 > 0.9, `expected high Distinct-2, got ${r.distinct_2}`);
});

test("quoted examples are ignored by default for lexicon and triplets", () => {
  const prose =
    'Writers often joke about banning "delve into the tapestry" and "not just fast, it is transformative" from internal docs. Short concrete sentences read better.';
  const ignored = analyzeText(prose);
  assert.equal(ignored.slop_hits, 0);
  assert.equal(ignored.contrast_triplets.length, 0);

  const included = analyzeText(prose, { ignoreQuoted: false });
  assert.ok(included.slop_hits >= 2, `expected >= 2 slop hits when quotes included, got ${included.slop_hits}`);
  assert.equal(included.contrast_triplets.length, 1);
});

test("markdown frontmatter, fenced code, tables, and inline code are stripped", () => {
  const md = [
    "---",
    "title: Delve into the tapestry",
    "---",
    "",
    "# Seamless heading",
    "",
    "```js",
    "// delve tapestry leverage",
    "const paradigm = 'robust';",
    "```",
    "",
    "| Col A | Col B |",
    "| --- | --- |",
    "| delve | tapestry |",
    "",
    "Check `leverage_score` in [the benchmark page](https://prosode.dev/benchmarks). Short lines hold up well."
  ].join("\n");

  const stripped = stripMarkdown(md);
  assert.ok(!stripped.includes("paradigm"));
  assert.ok(!stripped.includes("Seamless heading"));
  assert.ok(stripped.includes("the benchmark page"));

  const r = analyzeText(md);
  assert.equal(r.slop_hits, 0);
  assert.equal(r.sentence_count, 2);
});

test("empty input returns zeroed report cleanly", () => {
  const r = analyzeText("   \n\n  ");
  assert.equal(r.word_count, 0);
  assert.equal(r.sentence_count, 0);
  assert.equal(r.slop_risk, 0);
  assert.equal(r.verdict_band, "empty");
  assert.equal(r.distinct_2, null);
  assert.equal(r.paragraph_cv, null);
});

test("stripQuotedExamples preserves text length and splitSentences protects decimals and domains", () => {
  const sample = 'Avoid "delve" here.';
  assert.equal(stripQuotedExamples(sample).length, sample.length);

  const sents = splitSentences("Visit prosode.dev for v2.5 numbers. Dr. Smith ran 40 tests.");
  assert.equal(sents.length, 2);
});

test("CLI supports files, stdin, --json, --quiet, --sentences, and --ci --max-score", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "prosode-slop-test-"));
  const slopFile = path.join(tmpDir, "slop.md");
  const cleanFile = path.join(tmpDir, "clean.md");
  fs.writeFileSync(slopFile, SAMPLE_SLOP, "utf8");
  fs.writeFileSync(cleanFile, SAMPLE_CLEAN, "utf8");

  try {
    // 1. Single file --json
    const singleJson = spawnSync(process.execPath, [CLI_PATH, slopFile, "--json"], { encoding: "utf8" });
    assert.equal(singleJson.status, 0);
    const parsedSingle = JSON.parse(singleJson.stdout);
    assert.equal(parsedSingle.source, slopFile);
    assert.ok(parsedSingle.slop_risk >= 70);

    // 2. Multiple files --json
    const multiJson = spawnSync(process.execPath, [CLI_PATH, slopFile, cleanFile, "--json"], { encoding: "utf8" });
    assert.equal(multiJson.status, 0);
    const parsedMulti = JSON.parse(multiJson.stdout);
    assert.equal(Array.isArray(parsedMulti), true);
    assert.equal(parsedMulti.length, 2);
    assert.ok(parsedMulti[0].slop_risk > parsedMulti[1].slop_risk);

    // 3. Stdin + --quiet
    const stdinQuiet = spawnSync(process.execPath, [CLI_PATH, "--quiet"], {
      input: SAMPLE_CLEAN,
      encoding: "utf8"
    });
    assert.equal(stdinQuiet.status, 0);
    assert.match(stdinQuiet.stdout.trim(), /^\d+\/100 Clean human cadence$/);

    // 4. --ci --max-score 35 fails on slop
    const ciFail = spawnSync(process.execPath, [CLI_PATH, slopFile, "--ci", "--max-score", "35"], {
      encoding: "utf8"
    });
    assert.equal(ciFail.status, 1);
    assert.match(ciFail.stdout, /FAIL > 35/);

    // 5. --ci --max-score 35 passes on clean
    const ciPass = spawnSync(process.execPath, [CLI_PATH, cleanFile, "--ci", "--max-score", "35"], {
      encoding: "utf8"
    });
    assert.equal(ciPass.status, 0);
    assert.match(ciPass.stdout, /PASS <= 35/);

    // 6. --sentences output
    const sentOut = spawnSync(process.execPath, [CLI_PATH, slopFile, "--sentences"], { encoding: "utf8" });
    assert.equal(sentOut.status, 0);
    assert.match(sentOut.stdout, /Sentences:/);
    assert.match(sentOut.stdout, /S1 \[/);

    // 7. --version
    const verOut = spawnSync(process.execPath, [CLI_PATH, "--version"], { encoding: "utf8" });
    assert.equal(verOut.status, 0);
    assert.equal(verOut.stdout.trim(), "0.1.1");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
