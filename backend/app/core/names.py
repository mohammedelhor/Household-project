"""Arabic text normalization, used for SEARCH and for uniqueness checks.

WHY THIS EXISTS
---------------
Two people type the same Arabic word differently: with or without diacritics,
"ة" or "ه" at the end, "أ" or "ا" at the start, with or without "ال". If the
catalog compared raw text, "الحليب", "حليب" and "حَليب" would be three
different words and a search for one would miss the others.

So we never compare the text as typed. We compare its NORMALIZED form, and we
keep the original (correct spelling) only for display.

THE RULES (the same ones the catalog evidence scripts used)
-----------------------------------------------------------
1. NFKC, then remove diacritics (harakat) and tatweel (the stretching "ـ").
2. أ إ آ ٱ -> ا     ى -> ي     ة -> ه
3. Drop a leading "ال" from a word, but only when the word has 5+ letters,
   so short words that merely START with those letters ("الم", "ال") survive.
4. Collapse whitespace, casefold.

This is a SEARCH key, not a spelling. It is allowed to be lossy: its only job
is to make different spellings of one word meet at the same key.
"""

from __future__ import annotations

import re
import unicodedata

# Arabic harakat (064B-065F), superscript alef (0670), Quranic marks (06D6-06ED).
_DIACRITICS = re.compile("[ً-ٰٟۖ-ۭ]")
_TATWEEL = "ـ"
_LETTER_MAP = str.maketrans(
    {
        "أ": "ا",
        "إ": "ا",
        "آ": "ا",
        "ٱ": "ا",
        "ى": "ي",
        "ة": "ه",
    }
)
_ARTICLE = "ال"
_MIN_LENGTH_TO_STRIP_ARTICLE = 5


def normalize_arabic(text: str) -> str:
    """Return the search key for an Arabic word or phrase (see module doc)."""
    text = unicodedata.normalize("NFKC", text)
    text = _DIACRITICS.sub("", text).replace(_TATWEEL, "")
    text = text.translate(_LETTER_MAP)
    words: list[str] = []
    for word in text.casefold().split():
        if word.startswith(_ARTICLE) and len(word) >= _MIN_LENGTH_TO_STRIP_ARTICLE:
            word = word[len(_ARTICLE):]
        words.append(word)
    return " ".join(words)