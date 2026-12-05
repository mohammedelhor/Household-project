"""The `lang` query parameter, shared by every endpoint that shows product names.

WHY A QUERY PARAMETER AND NOT THE Accept-Language HEADER
--------------------------------------------------------
The app already knows which language the person CHOSE in its settings, and
that choice can differ from the browser's. A plain `?lang=ar` is explicit, easy
to try from the /docs page and easy to test; the header would need parsing of
quality values ("ar;q=0.9, en;q=0.8") for no benefit.

`lang` only decides which NAME IS SHOWN (`display_name`). It never changes what
is found or which rows come back: an Arabic word finds its product even in an
English screen.
"""

from typing import Annotated

from fastapi import Query

Lang = Annotated[
    str | None,
    Query(
        min_length=2,
        max_length=3,
        pattern="^[A-Za-z]+$",
        description="Language of `display_name`, for example `ar`. Omitted = the English name.",
    ),
]


def clean_lang(lang: str | None) -> str | None:
    """Lower-case it, so `AR` and `ar` are the same language."""
    return lang.lower() if lang else None
