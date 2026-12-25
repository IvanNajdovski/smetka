"""Names a new brand must never get (data/blocked_brand_names.txt)."""

import pytest

from brand_rules import is_blocked_brand_name


@pytest.mark.parametrize(
    "name,blocked",
    [
        # Zito's "КРОФНА РОЗЕВА АРИСТА 60гр ПУРЕ ЛИФЕ": on pastries of several makers, not a maker
        ("ПУРЕ ЛИФЕ", True),
        ("П.ЛИФЕ", True),
        ("Пјур Лајф", True),
        ("PURE LIFE", True),
        # "СВЕЖИ ЈУНЕШКИ ЌЕБАПИ МАП 450гр": modified-atmosphere packaging, not a maker
        ("МАП", True),
        ("MAP", True),
        ("Ариста", False),
        ("Новито", False),
    ],
)
def test_blocked(name, blocked):
    assert is_blocked_brand_name(name) is blocked
