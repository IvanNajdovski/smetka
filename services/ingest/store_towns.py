"""The town a store is in, read from an address line (Google's
formattedAddress or Nominatim's display_name), as one Cyrillic name.

Chains rarely publish a town: Kipper's city is often empty, and Zito,
Stokomak, Zegin, Dim, Zur, Viola and Amaro repeat the store label there
("КАРПОШ 2"). `real_city()` tells those apart; `town_in()` reads the town
from a geocoder's answer, in Macedonian, Latin or Albanian spelling
("Shkupi", "Strumicë", "Velesi", "Kërçovë"). A Skopje address is Скопје
(not its neighbourhood); a village gives its municipality ("Општина Желино").
"""
from __future__ import annotations

import re

from variant_guard import fold

# canonical name -> extra folded spellings (Albanian, short forms); the folded
# canonical name itself always counts
TOWNS: dict[str, tuple[str, ...]] = {
    "Скопје": ("shkup", "skopie"), "Битола": ("manastir",), "Куманово": ("kumanove",), "Прилеп": ("perlepe",),
    "Тетово": ("tetove",), "Велес": (), "Охрид": ("ohri",), "Гостивар": (), "Штип": ("shtip",),
    "Струмица": ("strumice",), "Кавадарци": ("kavadarc",), "Кочани": ("kocan",), "Кичево": ("kercove", "kercova"),
    "Струга": ("struge",), "Радовиш": (), "Гевгелија": (), "Дебар": ("diber", "dibra"),
    "Крива Паланка": (), "Свети Николе": (), "Неготино": (), "Делчево": (), "Виница": (), "Ресен": ("reson", "resnje"),
    "Пробиштип": (), "Берово": (), "Кратово": (), "Крушево": (), "Македонски Брод": (), "Валандово": (),
    "Демир Хисар": (), "Пехчево": (), "Македонска Каменица": (), "Богданци": (), "Дојран": (),
    "Демир Капија": (),
}
_SPELLINGS = sorted({(fold(t), t) for t in TOWNS} | {(alias, t) for t, aliases in TOWNS.items() for alias in aliases},
                    key=lambda p: -len(p[0]))
# the single synthetic store of a chain with one national list
SYNTHETIC_CITIES = {"National", "Online", "Company-wide"}
_MUNICIPALITY = re.compile(r"(?:Општина|Opština|Komuna e)\s+([^,\d]+)")


def town_in(address: str | None) -> str | None:
    """The town named in an address line, or None."""
    if not address:
        return None
    if "Град Скопје" in address:
        return "Скопје"
    # the town is near the end; a street named after one ("Охридска 5,
    # Скопје") comes first, so read the parts from the last one back
    for part in reversed(address.split(",")):
        text = " " + re.sub(r"[^a-z]+", " ", fold(part)) + " "
        for spelling, town in _SPELLINGS:
            # Albanian case endings ("Velesi", "Shkupi", "Shtipit"), but not
            # a longer word (the village Velešta)
            if re.search(rf"(?<![a-z]){re.escape(spelling)}(?:i|it|a|e)?(?![a-z])", text):
                return town
    m = _MUNICIPALITY.search(address)
    # a village's municipality, only when Google wrote it in Cyrillic
    return m.group(1).strip() if m and re.search("[а-яѓќљњџѕј]", m.group(1), re.I) else None


def real_city(city: str | None, name: str | None, address: str | None) -> bool:
    """False when the chain's city is empty or just repeats the store's name
    or address (a label, not a town)."""
    c = (city or "").strip()
    if not c:
        return False
    # Kipper writes some towns in Latin/Albanian ("Strumicë", "Xhon Kenedi"):
    # not the Cyrillic town the map's filter groups by
    if not re.search("[а-яѓќљњџѕј]", c, re.I) and c not in SYNTHETIC_CITIES:
        return False
    if c not in {(name or "").strip(), (address or "").strip()}:
        return True
    # KAM's "Велес" store is in Велес: a label that is exactly a town counts
    return town_in(c) is not None and fold(town_in(c)) == fold(c).strip()
