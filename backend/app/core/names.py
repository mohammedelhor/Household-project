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


# Any Arabic letter (the basic block plus the extended letters used in Gulf names).
_ARABIC_LETTER = re.compile("[\u0621-\u064a\u0671-\u06d3]")


def has_arabic(text: str) -> bool:
    """True when the text contains at least one Arabic letter.

    Search uses this to decide whether to look in the Arabic tables at all:
    a person typing "milk" never needs them.
    """
    return bool(_ARABIC_LETTER.search(text))


def search_forms(text: str) -> tuple[str, ...]:
    """The forms of a SEARCH text to look for, most exact first.

    normalize_arabic drops a leading "ال" only from words of 5+ letters, which is
    right for STORED names. But a person typing "الحل" has not finished the word:
    the stored key is "حليب", which does not contain "الحل". So a search also
    tries a LOOSE form with the article removed from every word of 4+ letters.
    Both forms are searched; the loose one only ever adds matches.
    """
    full = normalize_arabic(text)
    loose = " ".join(
        word[len(_ARTICLE):] if word.startswith(_ARTICLE) and len(word) > 3 else word
        for word in full.split()
    )
    if not full:
        return ()
    return (full,) if loose == full else (full, loose)
