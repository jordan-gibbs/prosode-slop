"""Prosode AI Slop & RLHF Stiffness Analyzer (zero-dependency Python package)."""

from .analyzer import (
    HEDGE_TRANSITIONS,
    SLOP_PHRASES,
    SLOP_WORDS,
    TOTAL_LEXICON,
    analyze_text,
    get_verdict,
    split_sentences,
    strip_markdown,
    strip_quoted_examples,
)

__version__ = "0.1.0"

__all__ = [
    "__version__",
    "analyze_text",
    "get_verdict",
    "split_sentences",
    "strip_markdown",
    "strip_quoted_examples",
    "SLOP_WORDS",
    "HEDGE_TRANSITIONS",
    "SLOP_PHRASES",
    "TOTAL_LEXICON",
]
