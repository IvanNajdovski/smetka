"""translations_offline._check: what an answer line must satisfy to import."""

import pytest

from translations_offline import _check

BASE = {"name_en": "Natureta", "description": "Natureta is a Slovenian brand of mustard, vinegar and horseradish."}
SQ_OK = "Natureta është një markë sllovene mustarde, uthulle dhe rrikëje."
MK_OK = "Натурета е словенечки бренд на сенф, оцет и рен."


@pytest.mark.parametrize(
    "ans,base,err",
    [
        ({"entity": "brand", "locale": "sq", "description": SQ_OK}, BASE, None),
        ({"entity": "brand", "locale": "mk", "description": MK_OK}, BASE, None),
        ({"entity": "brand", "locale": "sq", "name": "Natureta"}, BASE, None),
        ({"entity": "brand", "locale": "sq", "description": SQ_OK}, None, "unknown id"),
        ({"entity": "shop", "locale": "sq", "description": SQ_OK}, BASE, "unknown entity"),
        ({"entity": "brand", "locale": "de", "description": SQ_OK}, BASE, "unknown locale"),
        ({"entity": "brand", "locale": "sq"}, BASE, "nothing to write"),
        ({"entity": "brand", "locale": "sq", "name": "Натурета"}, BASE, "Cyrillic in an Albanian text"),
        ({"entity": "brand", "locale": "mk", "description": SQ_OK}, BASE, "Macedonian description without Cyrillic"),
        ({"entity": "brand", "locale": "sq", "description": "Markë."}, BASE, "length"),
        (
            {"entity": "brand", "locale": "sq", "description": "Është një markë sllovene mustarde, uthulle dhe rrikëje."},
            BASE,
            "dropped the name",
        ),
    ],
)
def test_check(ans, base, err):
    got = _check(ans, base)
    if err is None:
        assert got is None
    else:
        assert got is not None and err in got
