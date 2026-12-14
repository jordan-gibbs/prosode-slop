"""Core stylometric analyzer calibrated 1:1 with https://prosode.dev/tools/slop-checker."""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
import math
import re
from typing import Any

SLOP_WORDS: tuple[str, ...] = (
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
    "trailblazing", "overarching", "redefine", "redefining", "unlock", "unlocking", "unlocks",
)

HEDGE_TRANSITIONS: tuple[str, ...] = (
    "essentially", "fundamentally", "arguably", "notably", "importantly", "interestingly",
    "moreover", "furthermore", "additionally", "consequently", "nevertheless", "nonetheless",
    "ultimately", "crucially", "significantly", "remarkably", "strikingly", "undoubtedly",
    "inherently", "intrinsically", "increasingly", "effectively", "accordingly", "likewise",
    "conversely", "paradoxically", "unsurprisingly", "tellingly", "broadly", "overwhelmingly",
)

SLOP_PHRASES: tuple[str, ...] = (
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
    "a beacon of", "in summary", "to sum up", "all things considered", "that being said",
)

TOTAL_LEXICON: int = len(SLOP_WORDS) + len(HEDGE_TRANSITIONS) + len(SLOP_PHRASES)

_CONTRAST_RES: tuple[re.Pattern[str], ...] = tuple(
    re.compile(pat, re.IGNORECASE | re.ASCII)
    for pat in (
        r"\bnot just [^.!?\n]{2,65},\s*(?:but|it(?:'s|\u2019s| is))\b",
        r"\bisn['\u2019]?t just [^.!?\n]{2,65}[,;]\s*(?:it['\u2019]?s|it is|they['\u2019]?re)\b",
        r"\bisn['\u2019]?t merely [^.!?\n]{2,65}[,;]\s*(?:it['\u2019]?s|it is)\b",
        r"\bnot merely [^.!?\n]{2,65},\s*(?:but|it['\u2019]?s|it is)\b",
        r"\bless about [^.!?\n]{2,55},\s*more about\b",
        r"\b(?:doesn['\u2019]?t|don['\u2019]?t) just [^.!?\n]{2,55}[,;]\s*(?:it|they)\b",
        r"\bnot only [^.!?\n]{2,65},?\s*but also\b",
        r"\b(?:isn['\u2019]?t|is not|not) about [^.!?\n]{2,50}[,;]\s*(?:it['\u2019]?s|it is|but) about\b",
        r"\bmore than just [^.!?\n]{2,50}[,;:]\s*(?:it['\u2019]?s|it is)\b",
        r"\bgoes beyond [^.!?\n]{2,45} to\b",
    )
)

_OPENER_RE = re.compile(
    r"^(?:in today['\u2019]?s|when it comes to|it['\u2019]?s no secret|it is no secret|"
    r"in the world of|in a world where|have you ever|let['\u2019]?s face it|"
    r"imagine a world|in recent years|in an era of|as we navigate)",
    re.IGNORECASE | re.ASCII,
)
_CLOSER_RE = re.compile(
    r"(?:ultimately|in conclusion|at the end of the day|the future belongs to|"
    r"the key takeaway|the bottom line|to sum up|in summary|pave the way for|only time will tell)",
    re.IGNORECASE | re.ASCII,
)
_RULE_OF_THREE_RE = re.compile(
    r"\b[A-Za-z][A-Za-z0-9'-]{2,20}(?:\s+[A-Za-z0-9'-]{2,16})?,\s+"
    r"[A-Za-z][A-Za-z0-9'-]{2,20}(?:\s+[A-Za-z0-9'-]{2,16})?,\s+and\s+"
    r"[A-Za-z][A-Za-z0-9'-]{2,20}(?:\s+[A-Za-z0-9'-]{2,16})?\b",
    re.ASCII,
)
_WORD_RE = re.compile(r"[A-Za-z0-9'-]+", re.ASCII)
_LOWER_TOKEN_RE = re.compile(r"[a-z0-9']+", re.ASCII)
_DASH_RE = re.compile(r"[\u2014\u2013]")
_STARTER_RE = re.compile(r'^[("\'\u201c\u2018\s]*([A-Za-z][A-Za-z\'-]*)', re.ASCII)


def _escape_pattern(term: str) -> str:
    return re.escape(term).replace("'", "['\\u2019]")


def _compile_list_regex(terms: tuple[str, ...]) -> re.Pattern[str]:
    ordered = sorted(terms, key=len, reverse=True)
    return re.compile(r"\b(?:" + "|".join(_escape_pattern(t) for t in ordered) + r")\b", re.IGNORECASE | re.ASCII)


_RE_SLOP_PHRASES = _compile_list_regex(SLOP_PHRASES)
_RE_SLOP_WORDS = _compile_list_regex(SLOP_WORDS)
_RE_HEDGES = _compile_list_regex(HEDGE_TRANSITIONS)


def _round_half_up(value: float, digits: int = 0) -> float:
    quant = Decimal("1") if digits == 0 else Decimal("1." + ("0" * digits))
    return float(Decimal(str(value)).quantize(quant, rounding=ROUND_HALF_UP))


def _js_round_int(value: float) -> int:
    return int(math.floor(value + 0.5))


def strip_markdown(text: str) -> str:
    """Strip YAML frontmatter, fenced code blocks, Markdown headings/tables, and link wrappers."""
    if not text:
        return ""
    cleaned = str(text).replace("\r\n", "\n")
    cleaned = re.sub(r"^---\n.*?\n---\n?", "", cleaned, count=1, flags=re.DOTALL)
    cleaned = re.sub(r"```.*?```", " ", cleaned, flags=re.DOTALL)
    lines: list[str] = []
    for line in cleaned.split("\n"):
        s = line.strip()
        if not s:
            lines.append("")
            continue
        if re.match(r"^\|.*\|$", s) or re.match(r"^#{1,6}\s+", s) or re.match(r"^Canonical URL:", s, re.IGNORECASE):
            continue
        if re.match(r"^>\s*\*\*TL;DR:\*\*\s*", s, re.IGNORECASE):
            s = re.sub(r"^>\s*\*\*TL;DR:\*\*\s*", "", s, flags=re.IGNORECASE)
        lines.append(s)
    cleaned = "\n".join(lines)
    cleaned = re.sub(r"`[^`\n]+`", "CODE", cleaned)
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    return cleaned


def strip_quoted_examples(text: str) -> str:
    """Mask short quoted examples (2-80 chars) so meta-references to cliches do not trigger lexicon hits."""
    if not text:
        return ""
    out = re.sub(r'"[^"\n]{2,80}"', lambda m: " " * len(m.group(0)), str(text))
    out = re.sub(r"\u201c[^\u201d\n]{2,80}\u201d", lambda m: " " * len(m.group(0)), out)
    return out


def split_sentences(text: str) -> list[str]:
    """Split text into sentences while protecting decimals, abbreviations, and common TLDs."""
    paras = re.split(r"\n\s*\n+", text or "")
    out: list[str] = []
    for p in paras:
        norm = re.sub(r"\s+", " ", p).strip()
        if not norm:
            continue
        prot = re.sub(r"(\d)\.(\d)", r"\1<DOT>\2", norm)
        prot = re.sub(
            r"\b(e\.g|i\.e|vs|Dr|Mr|Mrs|Ms|Inc|Ltd|Jr|Sr|St|Prof)\.",
            r"\1<DOT>",
            prot,
            flags=re.IGNORECASE | re.ASCII,
        )
        prot = re.sub(
            r"\b([A-Za-z0-9-]+)\.(dev|com|org|io|ai|net|co)\b",
            r"\1<DOT>\2",
            prot,
            flags=re.IGNORECASE | re.ASCII,
        )
        # Equivalent to JS split(/(?<=[.!?]["'\u201d\u2019)]?)\s+(?=[A-Z0-9"'\u201c\u2018(])/)
        marked = re.sub(
            r'([.!?]["\'\u201d\u2019)]?)\s+(?=[A-Z0-9"\'\u201c\u2018(])',
            r"\1\n",
            prot,
        )
        for part in marked.split("\n"):
            restored = part.replace("<DOT>", ".").strip()
            if _WORD_RE.search(restored):
                out.append(restored)
    return out


def _find_matches(text: str, rx: re.Pattern[str]) -> list[dict[str, Any]]:
    return [
        {"text": m.group(0), "start": m.start(), "end": m.end()}
        for m in rx.finditer(text)
        if m.end() > m.start()
    ]


def _count_by_term(matches: list[dict[str, Any]]) -> list[dict[str, Any]]:
    counts: dict[str, int] = {}
    for m in matches:
        key = m["text"].lower().replace("\u2019", "'")
        counts[key] = counts.get(key, 0) + 1
    return [
        {"term": term, "count": count}
        for term, count in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]


def get_verdict(word_count: int, slop_risk: int) -> tuple[str, str]:
    """Map slop risk score to human verdict label and band identifier."""
    if word_count == 0:
        return "Empty input", "empty"
    if slop_risk <= 18:
        return "Clean human cadence", "clean"
    if slop_risk <= 50:
        return "Moderate RLHF tells detected", "moderate"
    return "High AI slop & stiffness risk", "high"


def analyze_text(
    text: str,
    *,
    strip_md: bool = True,
    ignore_quoted: bool = True,
) -> dict[str, Any]:
    """Analyze prose for AI slop vocabulary, RLHF cadence compression, and structural stiffness."""
    raw = strip_markdown(text or "") if strip_md else str(text or "")
    scan_text = strip_quoted_examples(raw) if ignore_quoted else raw

    words = _WORD_RE.findall(raw)
    sents = split_sentences(raw)
    counts = [len(_WORD_RE.findall(s)) for s in sents]

    mean = sum(counts) / len(counts) if counts else 0.0
    variance = (
        sum((n - mean) ** 2 for n in counts) / (len(counts) - 1)
        if len(counts) > 1
        else 0.0
    )
    std = math.sqrt(variance)
    min_len = min(counts) if counts else 0
    max_len = max(counts) if counts else 0

    in_band = sum(1 for n in counts if 14 <= n <= 24)
    band_pct = (100.0 * in_band) / len(counts) if counts else 0.0

    # Paragraph uniformity (3+ paragraphs with >= 10 words)
    para_lengths = [
        len(_WORD_RE.findall(p))
        for p in re.split(r"\n\s*\n+", raw)
    ]
    para_lengths = [n for n in para_lengths if n >= 10]
    para_cv: float | None = None
    para_uniform = False
    if len(para_lengths) >= 3:
        para_mean = sum(para_lengths) / len(para_lengths)
        pv = sum((n - para_mean) ** 2 for n in para_lengths) / (len(para_lengths) - 1)
        para_std = math.sqrt(pv)
        para_cv = para_std / para_mean if para_mean > 0 else 0.0
        para_uniform = para_cv < 0.18 or para_std < 8.0

    # Distinct-2 Bigram Lexical Diversity
    lower_tokens = _LOWER_TOKEN_RE.findall(raw.lower())
    distinct_2: float | None = None
    if len(lower_tokens) >= 2:
        bigrams = {
            f"{lower_tokens[i]} {lower_tokens[i + 1]}"
            for i in range(len(lower_tokens) - 1)
        }
        distinct_2 = len(bigrams) / (len(lower_tokens) - 1)

    # Repeated Sentence-Starter / Anaphora Detector
    starter_counts: dict[str, int] = {}
    starters_per_sentence: list[str] = []
    generic_starter_count = 0
    for s in sents:
        m = _STARTER_RE.match(s)
        first = m.group(1).lower() if m else ""
        starters_per_sentence.append(first)
        if first:
            starter_counts[first] = starter_counts.get(first, 0) + 1
            if first in ("the", "this", "it"):
                generic_starter_count += 1

    repeated_starters = sorted(
        ((w, c) for w, c in starter_counts.items() if c >= 3),
        key=lambda kv: (-kv[1], kv[0]),
    )
    generic_starter_pct = (100.0 * generic_starter_count) / len(sents) if sents else 0.0
    anaphora_flag = len(repeated_starters) > 0 or (len(sents) >= 5 and generic_starter_pct >= 45.0)

    # Lexicon & pattern matching
    dashes = len(_DASH_RE.findall(raw))
    phrase_matches = _find_matches(scan_text, _RE_SLOP_PHRASES)
    word_matches = _find_matches(scan_text, _RE_SLOP_WORDS)
    hedge_matches = _find_matches(scan_text, _RE_HEDGES)

    filtered_word_matches = [
        wm
        for wm in word_matches
        if not any(wm["start"] >= pm["start"] and wm["end"] <= pm["end"] for pm in phrase_matches)
    ]
    filtered_hedge_matches = [
        hm
        for hm in hedge_matches
        if not any(hm["start"] >= pm["start"] and hm["end"] <= pm["end"] for pm in phrase_matches)
    ]

    found_phrases = _count_by_term(phrase_matches)
    found_words = _count_by_term(filtered_word_matches)
    found_hedges = _count_by_term(filtered_hedge_matches)

    triplets: list[str] = []
    for rx in _CONTRAST_RES:
        for m in _find_matches(scan_text, rx):
            triplets.append(m["text"])

    opener_flag = bool(sents and _OPENER_RE.search(sents[0]))
    closer_flag = bool(sents and _CLOSER_RE.search(sents[-1]))
    rot_count = len(_RULE_OF_THREE_RE.findall(raw))

    slop_word_count = len(filtered_word_matches)
    slop_phrase_count = len(phrase_matches)
    slop_hits = slop_word_count + slop_phrase_count
    hedge_count = len(filtered_hedge_matches)
    hedge_density = (hedge_count * 100.0) / len(words) if words else 0.0

    # Per-sentence breakdown
    repeated_starter_set = {w for w, _ in repeated_starters}
    sentence_details: list[dict[str, Any]] = []
    for idx, s in enumerate(sents):
        w_count = counts[idx]
        triggers: list[dict[str, str]] = []
        pts = 0

        s_scan = strip_quoted_examples(s) if ignore_quoted else s
        s_phrases = _find_matches(s_scan, _RE_SLOP_PHRASES)
        s_words = [
            wm
            for wm in _find_matches(s_scan, _RE_SLOP_WORDS)
            if not any(wm["start"] >= pm["start"] and wm["end"] <= pm["end"] for pm in s_phrases)
        ]
        s_hedges = [
            hm
            for hm in _find_matches(s_scan, _RE_HEDGES)
            if not any(hm["start"] >= pm["start"] and hm["end"] <= pm["end"] for pm in s_phrases)
        ]
        s_dashes = len(_DASH_RE.findall(s))
        s_triplets = sum(len(_find_matches(s_scan, rx)) for rx in _CONTRAST_RES)
        s_rot = len(_RULE_OF_THREE_RE.findall(s))

        if idx == 0 and opener_flag:
            triggers.append({"label": "Opener cliche", "severity": "error"})
            pts += 3
        if idx == len(sents) - 1 and closer_flag:
            triggers.append({"label": "Closer cliche", "severity": "warn"})
            pts += 2
        if s_triplets > 0:
            triggers.append({"label": f"Contrast triplet ({s_triplets})", "severity": "error"})
            pts += s_triplets * 4
        if s_dashes > 0:
            triggers.append({"label": f"Em/en-dash ({s_dashes})", "severity": "error"})
            pts += s_dashes * 2
        for p in _count_by_term(s_phrases):
            triggers.append({"label": f"Phrase: {p['term']}", "severity": "error"})
            pts += 3 * p["count"]
        for w in _count_by_term(s_words):
            triggers.append({"label": f"Slop: {w['term']}", "severity": "warn"})
            pts += 2 * w["count"]
        for h in _count_by_term(s_hedges):
            triggers.append({"label": f"Hedge: {h['term']}", "severity": "info"})
            pts += 1 * h["count"]
        if s_rot > 0:
            triggers.append({"label": "Rule of three", "severity": "warn"})
            pts += 1
        st = starters_per_sentence[idx]
        if st and st in repeated_starter_set:
            triggers.append({"label": f'Repeated starter: "{st}"', "severity": "warn"})
            pts += 1
        if 14 <= w_count <= 24:
            triggers.append({"label": "14-24w band", "severity": "info"})

        level = "High" if pts >= 5 else "Medium" if pts >= 2 else "Clean"
        sentence_details.append(
            {
                "index": idx + 1,
                "text": s,
                "words": w_count,
                "in_band": 14 <= w_count <= 24,
                "triggers": triggers,
                "stiffness_points": pts,
                "level": level,
            }
        )

    # Calibrated RLHF Slop Risk Score (0-100), normalized per 100 words
    risk = 0
    if words:
        eff_words = max(len(words), 65)
        per_100 = 100.0 / eff_words

        word_score = min(20.0, slop_word_count * per_100 * 3.8)
        phrase_score = min(20.0, slop_phrase_count * per_100 * 5.8)
        triplet_score = min(16.0, len(triplets) * per_100 * 11.5)
        dash_score = min(8.0, dashes * per_100 * 5.5)
        hedge_score = min(9.0, max(0.0, hedge_count * per_100 - 0.6) * 4.5)

        struct_score = 0.0
        if opener_flag:
            struct_score += 5.0
        if closer_flag:
            struct_score += 4.0
        if len(counts) >= 4 and std < 5.5:
            struct_score += min(10.0, (5.5 - std) * 2.8)
        if len(counts) >= 4 and band_pct > 55.0:
            struct_score += min(8.0, (band_pct - 55.0) * 0.25)
        if para_uniform:
            struct_score += 5.0
        if anaphora_flag:
            struct_score += 4.0
        if rot_count >= 2:
            struct_score += min(5.0, (rot_count - 1) * 2.5)
        if len(words) >= 80 and distinct_2 is not None and distinct_2 < 0.72:
            struct_score += 4.0

        risk = min(
            100,
            _js_round_int(word_score + phrase_score + triplet_score + dash_score + hedge_score + struct_score),
        )

    verdict, verdict_band = get_verdict(len(words), risk)

    mean_rounded = _round_half_up(mean, 2)
    std_rounded = _round_half_up(std, 2)
    band_pct_rounded = _round_half_up(band_pct, 1)
    para_cv_rounded = _round_half_up(para_cv, 3) if para_cv is not None else None
    distinct_2_rounded = _round_half_up(distinct_2, 3) if distinct_2 is not None else None
    generic_starter_pct_rounded = _round_half_up(generic_starter_pct, 1)
    hedge_density_rounded = _round_half_up(hedge_density, 2)

    flags: list[dict[str, str]] = []
    if dashes > 0:
        flags.append({"severity": "error", "code": "dashes", "message": f"Found {dashes} em/en-dash character(s)."})
    if triplets:
        flags.append(
            {
                "severity": "error",
                "code": "contrast_triplets",
                "message": f'Contrast triplets ({len(triplets)}): "{triplets[0]}"',
            }
        )
    if found_phrases:
        terms = ", ".join(x["term"] for x in found_phrases[:6])
        flags.append(
            {
                "severity": "error",
                "code": "slop_phrases",
                "message": f"Cliche phrases ({slop_phrase_count}): {terms}",
            }
        )
    if found_words:
        terms = ", ".join(x["term"] for x in found_words[:8])
        flags.append(
            {
                "severity": "warn",
                "code": "slop_words",
                "message": f"Overused RLHF lexicon ({slop_word_count}): {terms}",
            }
        )
    if found_hedges and hedge_density_rounded >= 1.0:
        terms = ", ".join(x["term"] for x in found_hedges[:6])
        flags.append(
            {
                "severity": "warn",
                "code": "hedge_density",
                "message": f"Hedge & transition density ({hedge_density_rounded:g}/100w): {terms}",
            }
        )
    if opener_flag:
        flags.append(
            {
                "severity": "error",
                "code": "opener_cliche",
                "message": "Throat-clearing opener cliche detected on first sentence.",
            }
        )
    if closer_flag:
        flags.append(
            {
                "severity": "warn",
                "code": "closer_cliche",
                "message": "Formulaic summary closer detected on final sentence.",
            }
        )
    if len(counts) >= 4 and std_rounded < 5.5:
        flags.append(
            {
                "severity": "warn",
                "code": "low_burstiness",
                "message": f"Low burstiness (std dev {std_rounded:g}w): sentences cluster too evenly.",
            }
        )
    if len(counts) >= 4 and band_pct_rounded > 55.0:
        flags.append(
            {
                "severity": "warn",
                "code": "rlhf_band",
                "message": (
                    f"RLHF cadence band ({band_pct_rounded:g}% in 14-24w band): "
                    "sentence lengths cluster in the chat-model comfort zone."
                ),
            }
        )
    if para_uniform and para_cv is not None:
        flags.append(
            {
                "severity": "warn",
                "code": "paragraph_uniformity",
                "message": (
                    f"Paragraph uniformity ({_js_round_int(para_cv * 100)}% CV across "
                    f"{len(para_lengths)} paragraphs): blocks are nearly identical in length."
                ),
            }
        )
    if anaphora_flag:
        if repeated_starters:
            detail = f'repeated starter "{repeated_starters[0][0]}" ({repeated_starters[0][1]}x)'
        else:
            detail = f"{_js_round_int(generic_starter_pct_rounded)}% of sentences open with The/This/It"
        flags.append(
            {
                "severity": "warn",
                "code": "anaphora",
                "message": f"Sentence-starter repetition detected: {detail}.",
            }
        )
    if rot_count >= 2:
        flags.append(
            {
                "severity": "warn",
                "code": "rule_of_three",
                "message": f'Rule-of-three triads ({rot_count}): repeated "A, B, and C" cadence.',
            }
        )
    if len(words) >= 80 and distinct_2 is not None and distinct_2 < 0.72:
        flags.append(
            {
                "severity": "warn",
                "code": "low_distinct2",
                "message": f"Low Distinct-2 lexical diversity ({distinct_2_rounded}): repeated phrasing.",
            }
        )

    return {
        "slop_risk": risk,
        "verdict": verdict,
        "verdict_band": verdict_band,
        "word_count": len(words),
        "sentence_count": len(counts),
        "paragraph_count": len(para_lengths),
        "sentence_lengths": counts,
        "min_words": min_len,
        "max_words": max_len,
        "mean_words": mean_rounded,
        "std_dev_words": std_rounded,
        "rlhf_band_pct": band_pct_rounded,
        "paragraph_cv": para_cv_rounded,
        "paragraph_uniform": para_uniform,
        "distinct_2": distinct_2_rounded,
        "repeated_starters": [{"word": w, "count": c} for w, c in repeated_starters],
        "generic_starter_pct": generic_starter_pct_rounded,
        "anaphora_flag": anaphora_flag,
        "hedge_count": hedge_count,
        "hedge_density_per_100w": hedge_density_rounded,
        "dashes": dashes,
        "slop_word_hits": slop_word_count,
        "slop_phrase_hits": slop_phrase_count,
        "slop_hits": slop_hits,
        "found_words": found_words,
        "found_phrases": found_phrases,
        "found_hedges": found_hedges,
        "contrast_triplets": triplets,
        "opener_cliche": opener_flag,
        "closer_cliche": closer_flag,
        "rule_of_three_count": rot_count,
        "lexicon_pattern_count": TOTAL_LEXICON,
        "flags": flags,
        "sentences": sentence_details,
    }
