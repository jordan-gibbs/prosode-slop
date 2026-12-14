/**
 * Prosode AI Slop & RLHF Stiffness Analyzer (zero-dependency ESM).
 *
 * Calibrated 1:1 with the browser engine at https://prosode.dev/tools/slop-checker
 */

export const SLOP_WORDS = [
  "delve", "delves", "delving", "delved", "tapestry", "pivotal", "nuanced", "paradigm", "realm", "realms",
  "beacon", "testament", "landscape", "robust", "leverage", "leveraging", "leverages", "leveraged",
  "seamless", "seamlessly", "holistic", "holistically", "synergy", "synergies", "myriad", "foster",
  "fostering", "fosters", "underscore", "underscores", "underscoring", "embark", "embarking",
  "intricate", "intricately", "meticulous", "meticulously", "ever-evolving", "game-changer",
  "game-changing", "cutting-edge", "unleash", "unleashing", "elevate", "elevating", "elevates",
  "supercharge", "supercharging", "streamline", "streamlining", "streamlines", "empower",
  "empowering", "empowers", "transformative", "revolutionize", "revolutionizing", "paramount",
  "spearhead", "spearheading", "bolster", "bolstering", "navigate", "navigating", "harness",
  "harnessing", "commendable", "noteworthy", "multifaceted", "burgeoning", "ubiquitous", "crucial",
  "vital", "cornerstone", "linchpin", "catalyst", "resonate", "resonates", "resonating",
  "unparalleled", "unprecedented", "groundbreaking", "indispensable", "imperative", "endeavor",
  "endeavors", "poised", "reimagine", "reimagining", "bespoke", "actionable", "vibrant", "interplay",
  "underpin", "underpins", "underpinning", "culminate", "culminating", "hallmark", "kaleidoscope",
  "symphony", "odyssey", "vanguard", "zeitgeist", "juxtaposition", "profoundly", "undeniably",
  "effortlessly", "orchestrate", "orchestrating", "amplify", "amplifying", "cultivate", "cultivating",
  "trailblazing", "overarching", "redefine", "redefining", "unlock", "unlocking", "unlocks"
];

export const HEDGE_TRANSITIONS = [
  "essentially", "fundamentally", "arguably", "notably", "importantly", "interestingly",
  "moreover", "furthermore", "additionally", "consequently", "nevertheless", "nonetheless",
  "ultimately", "crucially", "significantly", "remarkably", "strikingly", "undoubtedly",
  "inherently", "intrinsically", "increasingly", "effectively", "accordingly", "likewise",
  "conversely", "paradoxically", "unsurprisingly", "tellingly", "broadly", "overwhelmingly"
];

export const SLOP_PHRASES = [
  "it's worth noting", "it is worth noting", "worth noting that", "in today's", "when it comes to",
  "at the end of the day", "in conclusion", "here's the thing", "here is the thing", "here's why",
  "here is why", "let's dive", "let us dive", "dive into", "deep dive", "double down", "pave the way",
  "bridge the gap", "stands as a", "serves as a", "the reality is", "in a world where", "rest assured",
  "look no further", "needless to say", "it's no secret", "it is no secret", "unlock the full potential",
  "unlock the potential", "take it to the next level", "the bottom line", "in the realm of",
  "fast-paced world", "digital landscape", "changing landscape", "plays a crucial role",
  "plays a pivotal role", "plays a vital role", "a testament to", "it goes without saying",
  "in essence", "food for thought", "game changer", "not for the faint of heart",
  "from startups to enterprises", "cannot be overstated", "only time will tell",
  "a double-edged sword", "moving forward", "as we navigate", "shed light on",
  "push the boundaries", "stay ahead of the curve", "at its core", "a myriad of",
  "a beacon of", "in summary", "to sum up", "all things considered", "that being said"
];

export const TOTAL_LEXICON = SLOP_WORDS.length + HEDGE_TRANSITIONS.length + SLOP_PHRASES.length;

const CONTRAST_RES = [
  /\bnot just [^.!?\n]{2,65},\s*(?:but|it(?:'s|\u2019s| is))\b/gi,
  /\bisn['\u2019]?t just [^.!?\n]{2,65}[,;]\s*(?:it['\u2019]?s|it is|they['\u2019]?re)\b/gi,
  /\bisn['\u2019]?t merely [^.!?\n]{2,65}[,;]\s*(?:it['\u2019]?s|it is)\b/gi,
  /\bnot merely [^.!?\n]{2,65},\s*(?:but|it['\u2019]?s|it is)\b/gi,
  /\bless about [^.!?\n]{2,55},\s*more about\b/gi,
  /\b(?:doesn['\u2019]?t|don['\u2019]?t) just [^.!?\n]{2,55}[,;]\s*(?:it|they)\b/gi,
  /\bnot only [^.!?\n]{2,65},?\s*but also\b/gi,
  /\b(?:isn['\u2019]?t|is not|not) about [^.!?\n]{2,50}[,;]\s*(?:it['\u2019]?s|it is|but) about\b/gi,
  /\bmore than just [^.!?\n]{2,50}[,;:]\s*(?:it['\u2019]?s|it is)\b/gi,
  /\bgoes beyond [^.!?\n]{2,45} to\b/gi
];

const OPENER_RE = /^(?:in today['\u2019]?s|when it comes to|it['\u2019]?s no secret|it is no secret|in the world of|in a world where|have you ever|let['\u2019]?s face it|imagine a world|in recent years|in an era of|as we navigate)/i;
const CLOSER_RE = /(?:ultimately|in conclusion|at the end of the day|the future belongs to|the key takeaway|the bottom line|to sum up|in summary|pave the way for|only time will tell)/i;
const RULE_OF_THREE_RE = /\b[A-Za-z][A-Za-z0-9'-]{2,20}(?:\s+[A-Za-z0-9'-]{2,16})?,\s+[A-Za-z][A-Za-z0-9'-]{2,20}(?:\s+[A-Za-z0-9'-]{2,16})?,\s+and\s+[A-Za-z][A-Za-z0-9'-]{2,20}(?:\s+[A-Za-z0-9'-]{2,16})?\b/g;

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['\\u2019]");
}

function compileListRegex(list) {
  const sorted = [...list].sort((a, b) => b.length - a.length);
  return new RegExp("\\b(?:" + sorted.map(escapeRe).join("|") + ")\\b", "gi");
}

const RE_SLOP_PHRASES = compileListRegex(SLOP_PHRASES);
const RE_SLOP_WORDS = compileListRegex(SLOP_WORDS);
const RE_HEDGES = compileListRegex(HEDGE_TRANSITIONS);

/**
 * Strip YAML frontmatter, fenced code blocks, Markdown headings/tables, and link wrappers
 * while preserving paragraph breaks and plain prose untouched.
 */
export function stripMarkdown(text) {
  if (!text) return "";
  let cleaned = String(text).replace(/\r\n/g, "\n");
  cleaned = cleaned.replace(/^---\n[\s\S]*?\n---\n?/, "");
  cleaned = cleaned.replace(/```[\s\S]*?```/g, " ");
  const lines = [];
  for (const line of cleaned.split("\n")) {
    const s = line.trim();
    if (!s) {
      lines.push("");
      continue;
    }
    if (/^\|.*\|$/.test(s) || /^#{1,6}\s+/.test(s) || /^Canonical URL:/i.test(s)) {
      continue;
    }
    let outLine = s;
    if (/^>\s*\*\*TL;DR:\*\*\s*/i.test(outLine)) {
      outLine = outLine.replace(/^>\s*\*\*TL;DR:\*\*\s*/i, "");
    }
    lines.push(outLine);
  }
  cleaned = lines.join("\n");
  cleaned = cleaned.replace(/`[^`\n]+`/g, "CODE");
  cleaned = cleaned.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  return cleaned;
}

/**
 * Mask short quoted examples ("..." or curly quotes, 2-80 chars) so meta-references
 * to AI cliches inside quotes do not trigger lexicon hits.
 */
export function stripQuotedExamples(text) {
  if (!text) return "";
  return String(text)
    .replace(/"[^"\n]{2,80}"/g, (m) => " ".repeat(m.length))
    .replace(/\u201c[^\u201d\n]{2,80}\u201d/g, (m) => " ".repeat(m.length));
}

export function splitSentences(text) {
  const paras = (text || "").split(/\n\s*\n+/);
  const out = [];
  for (const p of paras) {
    const norm = p.replace(/\s+/g, " ").trim();
    if (!norm) continue;
    const prot = norm
      .replace(/(\d)\.(\d)/g, "$1<DOT>$2")
      .replace(/\b(e\.g|i\.e|vs|Dr|Mr|Mrs|Ms|Inc|Ltd|Jr|Sr|St|Prof)\./gi, "$1<DOT>")
      .replace(/\b([A-Za-z0-9-]+)\.(dev|com|org|io|ai|net|co)\b/gi, "$1<DOT>$2");
    const parts = prot
      .split(/(?<=[.!?]["'\u201d\u2019)]?)\s+(?=[A-Z0-9"'\u201c\u2018(])/)
      .map((s) => s.replace(/<DOT>/g, ".").trim())
      .filter((s) => (s.match(/[A-Za-z0-9'-]+/g) || []).length > 0);
    out.push(...parts);
  }
  return out;
}

function findMatches(text, re) {
  const out = [];
  const rx = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m;
  while ((m = rx.exec(text)) !== null) {
    if (m[0].length === 0) {
      rx.lastIndex++;
      continue;
    }
    out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function countByTerm(matches) {
  const map = new Map();
  for (const m of matches) {
    const k = m.text.toLowerCase().replace(/\u2019/g, "'");
    map.set(k, (map.get(k) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([term, count]) => ({ term, count }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term));
}

export function getVerdict(wordCount, slopRisk) {
  if (wordCount === 0) {
    return { verdict: "Empty input", verdict_band: "empty" };
  }
  if (slopRisk <= 18) {
    return { verdict: "Clean human cadence", verdict_band: "clean" };
  }
  if (slopRisk <= 50) {
    return { verdict: "Moderate RLHF tells detected", verdict_band: "moderate" };
  }
  return { verdict: "High AI slop & stiffness risk", verdict_band: "high" };
}

/**
 * Analyze prose for AI slop vocabulary, RLHF cadence compression, burstiness,
 * paragraph uniformity, Distinct-2 diversity, anaphora, contrast triplets, and
 * per-sentence stiffness.
 *
 * @param {string} text
 * @param {{ stripMarkdown?: boolean, ignoreQuoted?: boolean }} [options]
 */
export function analyzeText(text, options = {}) {
  const {
    stripMarkdown: shouldStripMarkdown = true,
    ignoreQuoted = true
  } = options;

  const raw = shouldStripMarkdown ? stripMarkdown(text || "") : String(text || "");
  const scanText = ignoreQuoted ? stripQuotedExamples(raw) : raw;

  const words = raw.match(/[A-Za-z0-9'-]+/g) || [];
  const sents = splitSentences(raw);
  const counts = sents.map((s) => (s.match(/[A-Za-z0-9'-]+/g) || []).length);

  const mean = counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : 0;
  const variance = counts.length > 1
    ? counts.reduce((acc, n) => acc + Math.pow(n - mean, 2), 0) / (counts.length - 1)
    : 0;
  const std = Math.sqrt(variance);
  const minLen = counts.length ? Math.min(...counts) : 0;
  const maxLen = counts.length ? Math.max(...counts) : 0;

  const inBand = counts.filter((n) => n >= 14 && n <= 24).length;
  const bandPct = counts.length ? (100 * inBand) / counts.length : 0;

  // Paragraph uniformity (3+ paragraphs with >= 10 words)
  const paraLengths = raw
    .split(/\n\s*\n+/)
    .map((p) => (p.match(/[A-Za-z0-9'-]+/g) || []).length)
    .filter((n) => n >= 10);
  let paraMean = 0;
  let paraStd = 0;
  let paraCv = null;
  let paraUniform = false;
  if (paraLengths.length >= 3) {
    paraMean = paraLengths.reduce((a, b) => a + b, 0) / paraLengths.length;
    const pv = paraLengths.reduce((acc, n) => acc + Math.pow(n - paraMean, 2), 0) / (paraLengths.length - 1);
    paraStd = Math.sqrt(pv);
    paraCv = paraMean > 0 ? paraStd / paraMean : 0;
    paraUniform = paraCv < 0.18 || paraStd < 8;
  }

  // Distinct-2 Bigram Lexical Diversity
  const lowerTokens = raw.toLowerCase().match(/[a-z0-9']+/g) || [];
  let distinct2 = null;
  if (lowerTokens.length >= 2) {
    const bigrams = new Set();
    for (let i = 0; i < lowerTokens.length - 1; i++) {
      bigrams.add(lowerTokens[i] + " " + lowerTokens[i + 1]);
    }
    distinct2 = bigrams.size / (lowerTokens.length - 1);
  }

  // Repeated Sentence-Starter / Anaphora Detector
  const starterCounts = new Map();
  const startersPerSentence = [];
  let genericStarterCount = 0;
  for (const s of sents) {
    const m = s.match(/^[("'\u201c\u2018\s]*([A-Za-z][A-Za-z'-]*)/);
    const first = m ? m[1].toLowerCase() : "";
    startersPerSentence.push(first);
    if (first) {
      starterCounts.set(first, (starterCounts.get(first) || 0) + 1);
      if (first === "the" || first === "this" || first === "it") genericStarterCount++;
    }
  }
  const repeatedStarters = Array.from(starterCounts.entries())
    .filter(([, c]) => c >= 3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const genericStarterPct = sents.length ? (100 * genericStarterCount) / sents.length : 0;
  const anaphoraFlag = repeatedStarters.length > 0 || (sents.length >= 5 && genericStarterPct >= 45);

  // Lexicon & pattern matching
  const dashes = (raw.match(/[\u2014\u2013]/g) || []).length;
  const phraseMatches = findMatches(scanText, RE_SLOP_PHRASES);
  const wordMatches = findMatches(scanText, RE_SLOP_WORDS);
  const hedgeMatches = findMatches(scanText, RE_HEDGES);

  // Deduplicate words and hedges that fall completely inside matched phrases
  const filteredWordMatches = wordMatches.filter(
    (wm) => !phraseMatches.some((pm) => wm.start >= pm.start && wm.end <= pm.end)
  );
  const filteredHedgeMatches = hedgeMatches.filter(
    (hm) => !phraseMatches.some((pm) => hm.start >= pm.start && hm.end <= pm.end)
  );

  const foundPhrases = countByTerm(phraseMatches);
  const foundWords = countByTerm(filteredWordMatches);
  const foundHedges = countByTerm(filteredHedgeMatches);

  const triplets = [];
  for (const re of CONTRAST_RES) {
    for (const m of findMatches(scanText, re)) {
      triplets.push(m.text);
    }
  }

  const openerFlag = sents.length > 0 && OPENER_RE.test(sents[0]);
  const closerFlag = sents.length > 0 && CLOSER_RE.test(sents[sents.length - 1]);
  const rotCount = (raw.match(RULE_OF_THREE_RE) || []).length;

  const slopWordCount = filteredWordMatches.length;
  const slopPhraseCount = phraseMatches.length;
  const slopHits = slopWordCount + slopPhraseCount;
  const hedgeCount = filteredHedgeMatches.length;
  const hedgeDensity = words.length > 0 ? (hedgeCount * 100) / words.length : 0;

  // Per-sentence breakdown
  const repeatedStarterSet = new Set(repeatedStarters.map(([w]) => w));
  const sentenceDetails = sents.map((s, idx) => {
    const wCount = counts[idx];
    const triggers = [];
    let pts = 0;

    const sScan = ignoreQuoted ? stripQuotedExamples(s) : s;
    const sPhrases = findMatches(sScan, RE_SLOP_PHRASES);
    const sWords = findMatches(sScan, RE_SLOP_WORDS).filter(
      (wm) => !sPhrases.some((pm) => wm.start >= pm.start && wm.end <= pm.end)
    );
    const sHedges = findMatches(sScan, RE_HEDGES).filter(
      (hm) => !sPhrases.some((pm) => hm.start >= pm.start && hm.end <= pm.end)
    );
    const sDashes = (s.match(/[\u2014\u2013]/g) || []).length;
    let sTriplets = 0;
    for (const re of CONTRAST_RES) {
      sTriplets += findMatches(sScan, re).length;
    }
    const sRot = (s.match(RULE_OF_THREE_RE) || []).length;

    if (idx === 0 && openerFlag) { triggers.push({ label: "Opener cliche", severity: "error" }); pts += 3; }
    if (idx === sents.length - 1 && closerFlag) { triggers.push({ label: "Closer cliche", severity: "warn" }); pts += 2; }
    if (sTriplets > 0) { triggers.push({ label: `Contrast triplet (${sTriplets})`, severity: "error" }); pts += sTriplets * 4; }
    if (sDashes > 0) { triggers.push({ label: `Em/en-dash (${sDashes})`, severity: "error" }); pts += sDashes * 2; }
    for (const p of countByTerm(sPhrases)) {
      triggers.push({ label: `Phrase: ${p.term}`, severity: "error" });
      pts += 3 * p.count;
    }
    for (const w of countByTerm(sWords)) {
      triggers.push({ label: `Slop: ${w.term}`, severity: "warn" });
      pts += 2 * w.count;
    }
    for (const h of countByTerm(sHedges)) {
      triggers.push({ label: `Hedge: ${h.term}`, severity: "info" });
      pts += 1 * h.count;
    }
    if (sRot > 0) { triggers.push({ label: "Rule of three", severity: "warn" }); pts += 1; }
    const st = startersPerSentence[idx];
    if (st && repeatedStarterSet.has(st)) {
      triggers.push({ label: `Repeated starter: "${st}"`, severity: "warn" });
      pts += 1;
    }
    if (wCount >= 14 && wCount <= 24) {
      triggers.push({ label: "14-24w band", severity: "info" });
    }

    const level = pts >= 5 ? "High" : pts >= 2 ? "Medium" : "Clean";
    return {
      index: idx + 1,
      text: s,
      words: wCount,
      in_band: wCount >= 14 && wCount <= 24,
      triggers,
      stiffness_points: pts,
      level
    };
  });

  // Calibrated RLHF Slop Risk Score (0-100), normalized per 100 words
  let risk = 0;
  if (words.length > 0) {
    const effWords = Math.max(words.length, 65);
    const per100 = 100 / effWords;

    const wordScore = Math.min(20, slopWordCount * per100 * 3.8);
    const phraseScore = Math.min(20, slopPhraseCount * per100 * 5.8);
    const tripletScore = Math.min(16, triplets.length * per100 * 11.5);
    const dashScore = Math.min(8, dashes * per100 * 5.5);
    const hedgeScore = Math.min(9, Math.max(0, hedgeCount * per100 - 0.6) * 4.5);

    let structScore = 0;
    if (openerFlag) structScore += 5;
    if (closerFlag) structScore += 4;
    if (counts.length >= 4 && std < 5.5) {
      structScore += Math.min(10, (5.5 - std) * 2.8);
    }
    if (counts.length >= 4 && bandPct > 55) {
      structScore += Math.min(8, (bandPct - 55) * 0.25);
    }
    if (paraUniform) structScore += 5;
    if (anaphoraFlag) structScore += 4;
    if (rotCount >= 2) structScore += Math.min(5, (rotCount - 1) * 2.5);
    if (words.length >= 80 && distinct2 !== null && distinct2 < 0.72) structScore += 4;

    risk = Math.min(100, Math.round(wordScore + phraseScore + tripletScore + dashScore + hedgeScore + structScore));
  }

  const { verdict, verdict_band } = getVerdict(words.length, risk);

  const stdRounded = Number(std.toFixed(2));
  const bandPctRounded = Number(bandPct.toFixed(1));
  const paraCvRounded = paraCv !== null ? Number(paraCv.toFixed(3)) : null;
  const distinct2Rounded = distinct2 !== null ? Number(distinct2.toFixed(3)) : null;
  const genericStarterPctRounded = Number(genericStarterPct.toFixed(1));
  const hedgeDensityRounded = Number(hedgeDensity.toFixed(2));

  const flags = [];
  if (dashes > 0) {
    flags.push({ severity: "error", code: "dashes", message: `Found ${dashes} em/en-dash character(s).` });
  }
  if (triplets.length > 0) {
    flags.push({ severity: "error", code: "contrast_triplets", message: `Contrast triplets (${triplets.length}): "${triplets[0]}"` });
  }
  if (foundPhrases.length > 0) {
    flags.push({
      severity: "error",
      code: "slop_phrases",
      message: `Cliche phrases (${slopPhraseCount}): ${foundPhrases.slice(0, 6).map((x) => x.term).join(", ")}`
    });
  }
  if (foundWords.length > 0) {
    flags.push({
      severity: "warn",
      code: "slop_words",
      message: `Overused RLHF lexicon (${slopWordCount}): ${foundWords.slice(0, 8).map((x) => x.term).join(", ")}`
    });
  }
  if (foundHedges.length > 0 && hedgeDensityRounded >= 1.0) {
    flags.push({
      severity: "warn",
      code: "hedge_density",
      message: `Hedge & transition density (${hedgeDensityRounded}/100w): ${foundHedges.slice(0, 6).map((x) => x.term).join(", ")}`
    });
  }
  if (openerFlag) {
    flags.push({ severity: "error", code: "opener_cliche", message: "Throat-clearing opener cliche detected on first sentence." });
  }
  if (closerFlag) {
    flags.push({ severity: "warn", code: "closer_cliche", message: "Formulaic summary closer detected on final sentence." });
  }
  if (counts.length >= 4 && stdRounded < 5.5) {
    flags.push({ severity: "warn", code: "low_burstiness", message: `Low burstiness (std dev ${stdRounded}w): sentences cluster too evenly.` });
  }
  if (counts.length >= 4 && bandPctRounded > 55) {
    flags.push({ severity: "warn", code: "rlhf_band", message: `RLHF cadence band (${bandPctRounded}% in 14-24w band): sentence lengths cluster in the chat-model comfort zone.` });
  }
  if (paraUniform) {
    flags.push({
      severity: "warn",
      code: "paragraph_uniformity",
      message: `Paragraph uniformity (${Math.round(paraCv * 100)}% CV across ${paraLengths.length} paragraphs): blocks are nearly identical in length.`
    });
  }
  if (anaphoraFlag) {
    const detail = repeatedStarters.length
      ? `repeated starter "${repeatedStarters[0][0]}" (${repeatedStarters[0][1]}x)`
      : `${Math.round(genericStarterPctRounded)}% of sentences open with The/This/It`;
    flags.push({ severity: "warn", code: "anaphora", message: `Sentence-starter repetition detected: ${detail}.` });
  }
  if (rotCount >= 2) {
    flags.push({ severity: "warn", code: "rule_of_three", message: `Rule-of-three triads (${rotCount}): repeated "A, B, and C" cadence.` });
  }
  if (words.length >= 80 && distinct2 !== null && distinct2 < 0.72) {
    flags.push({ severity: "warn", code: "low_distinct2", message: `Low Distinct-2 lexical diversity (${distinct2Rounded}): repeated phrasing.` });
  }

  return {
    slop_risk: risk,
    verdict,
    verdict_band,
    word_count: words.length,
    sentence_count: counts.length,
    paragraph_count: paraLengths.length,
    sentence_lengths: counts,
    min_words: minLen,
    max_words: maxLen,
    mean_words: Number(mean.toFixed(2)),
    std_dev_words: stdRounded,
    rlhf_band_pct: bandPctRounded,
    paragraph_cv: paraCvRounded,
    paragraph_uniform: paraUniform,
    distinct_2: distinct2Rounded,
    repeated_starters: repeatedStarters.map(([word, count]) => ({ word, count })),
    generic_starter_pct: genericStarterPctRounded,
    anaphora_flag: anaphoraFlag,
    hedge_count: hedgeCount,
    hedge_density_per_100w: hedgeDensityRounded,
    dashes,
    slop_word_hits: slopWordCount,
    slop_phrase_hits: slopPhraseCount,
    slop_hits: slopHits,
    found_words: foundWords,
    found_phrases: foundPhrases,
    found_hedges: foundHedges,
    contrast_triplets: triplets,
    opener_cliche: openerFlag,
    closer_cliche: closerFlag,
    rule_of_three_count: rotCount,
    lexicon_pattern_count: TOTAL_LEXICON,
    flags,
    sentences: sentenceDetails
  };
}

export default {
  analyzeText,
  splitSentences,
  stripMarkdown,
  stripQuotedExamples,
  getVerdict,
  SLOP_WORDS,
  HEDGE_TRANSITIONS,
  SLOP_PHRASES,
  TOTAL_LEXICON
};
