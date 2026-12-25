"""Growers' names on fresh fruit and vegetables.

Zito lists the same loose produce a second time under its grower ("СВЕЖИ
КРАСТАВИЦИ К.ПЕТКОВСКИ", "КРАСТАВИЦА Б КАРАПЕТКОВСКИ"). The grower isn't a
brand to compare by: these listings belong in the ordinary product (user,
2026-12-25). strip_grower() gives the text the models and the gold guards
read, so neither the name nor the same-chain check sees the grower. The key
stays the raw string, and the grade ("Б" = second class) is read from it by
produce_grade() in Postgres (migration 0125).
"""

import re

_GROWER = r"К(?:АРА|\.\s*)ПЕТКОВСКИ"
_HAS_GROWER = re.compile(rf"(?<!\w){_GROWER}(?!\w)", re.IGNORECASE)
# with the grade letter on either side of it and the dash before "ПАРЧЕ"/"КОРПА"
_GROWER_PART = re.compile(rf"(?:(?<=\s)[АБ]\s+)?(?<!\w){_GROWER}(?!\w)(?:\s+[АБ](?!\w)(?:\s+КЛАСА)?)?(?:\s*-\s*)?", re.IGNORECASE)
_FRESH = re.compile(r"^\s*СВЕЖ[АОИ]?\s+", re.IGNORECASE)


def strip_grower(text: str) -> str:
    """`text` without the grower, the grade beside it and a leading "СВЕЖ/А/О/И";
    unchanged when it names no grower."""
    if not _HAS_GROWER.search(text):
        return text
    return " ".join(_FRESH.sub("", _GROWER_PART.sub(" ", text)).split()) or text
