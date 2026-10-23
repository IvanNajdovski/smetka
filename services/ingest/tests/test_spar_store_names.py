"""Spar's store names are Latin-typed Macedonian with YUSCII stand-ins;
seeding turns them into Cyrillic (real names from api.prod.spar.mk)."""

import pytest

from adapters.spar import _SPAR_CITIES, _cyrillic_store_name


@pytest.mark.parametrize("raw, expected", [
    ("SPAR M.1 [tip Centar", "SPAR M.1 Штип Центар"),
    ("SPAR M.12 Ko~ani Avtobuska", "SPAR M.12 Кочани Автобуска"),
    ("SPAR M.43 [tip Sewak 1", "SPAR M.43 Штип Сењак 1"),
    ("SPAR M.70 Taftalixe", "SPAR M.70 Тафталиџе"),
    ("SPAR M.53 TETOVO", "SPAR M.53 Тетово"),
    ("SPAR M.38 Strumica ^iflik", "SPAR M.38 Струмица Чифлик"),
    ("SPAR M.80 [tip pred KBanka", "SPAR M.80 Штип пред КБанка"),
])
def test_cyrillic_store_name(raw, expected):
    assert _cyrillic_store_name(raw) == expected


def test_city_table_covers_ascii_spellings():
    assert _SPAR_CITIES["Kocani"] == "Кочани" and _SPAR_CITIES["Probistip"] == "Пробиштип"
