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


# what chains write in a store's city (or name) that isn't a town, mapped to
# its town: Skopje's municipalities, neighbourhoods, malls and boulevards and
# the suburbs around it are Скопје; a village goes to its nearest town
_SKOPJE_PARTS = (
    "Центар", "Карпош", "Чаир", "Аеродром", "Кисела Вода", "Бутел", "Гази Баба", "Ѓорче Петров", "Сарај",
    "Шуто Оризари", "Шуто Оризаре", "Ченто", "Драчево", "Топанско", "Топанско Поле", "Север", "Сингелич",
    "Мичурин", "Тафталиџе", "Чаирчанка", "Маџари", "Визбегово", "Серава", "Радишани", "Долни Нерез", "Ласкарци",
    "Н. Лисиче", "Н.Лисиче", "Ново Лисиче", "Лисиче", "Аптека Виола Ново Лисиче", "П.Влае", "П. Влае", "Влае",
    "Новоселски Пат", "Новоселки Пат", "Капитол Мол", "Кл.Охридски", "Ла Фамилиа Центар", "Ла Фамилиа Еаст Гате",
    "Аптека Виола Рампа", "Аптека Табако Аеродром", "Илинден", "Миладиновци", "Петровец", "Арачиново",
    "Студеничани", "Сопиште", "Batincë", "Батинци",
)
TOWN_ALIASES: dict[str, str] = {
    **{k: "Скопје" for k in _SKOPJE_PARTS},
    **{k: "Тетово" for k in ("Џепчиште", "Боговиње", "Брвеница", "Радиовце", "Голема Речица", "Мала Речица",
                              "Доброште", "Желино", "Калник", "Камењане", "Лешок", "Порој", "Пршовце", "Теарце")},
    **{k: "Гостивар" for k in ("Врапчиште", "Дебреше", "Долна Бањица", "Чегране")},
    **{k: "Куманово" for k in ("Липково", "Опае", "Никуштак")},
    **{k: "Струмица" for k in ("Дабиле", "Босилово", "Василево")},
    **{k: "Кочани" for k in ("Зрновци", "Чешиново-Облешево", "Облешево")},
    "Мак. Каменица": "Македонска Каменица", "Русиново": "Берово", "Росоман": "Кавадарци", "Чашка": "Велес",
    "Карбинци": "Штип", "Конче": "Радовиш",
}

# Kipper names its stores "Киппер 032, Скопје - Ѓорче Петров": the town
# before the dash, its neighbourhood or village after it
_NAME_TOWN = re.compile(r"(?:^|,)\s*([^\W\d_][^,\d–-]*?)\s*[-–]\s*\S")


def _title(text: str) -> str:
    """'ВЕЛЕС' and 'велес' read 'Велес' (each word after a space, dot or
    hyphen starts upper case)."""
    return re.sub(r"(^|[\s.-])(\w)", lambda m: m.group(1) + m.group(2).upper(), text.lower())


def _as_town(text: str | None) -> str | None:
    if not text:
        return None
    key = _title(re.sub(r"^\d+\s+|\s*\d+$", "", text.strip()))
    if key in TOWNS:
        return key
    if key in TOWN_ALIASES:
        return TOWN_ALIASES[key]
    found = town_in(key)
    if found in TOWNS:
        return found
    return TOWN_ALIASES.get(found or "")


def store_town(city: str | None, name: str | None, address: str | None) -> str | None:
    """The town the chain page groups a store by, from what the chain wrote:
    the town in a Kipper-style name, else the city column (title-cased, a
    store number dropped, a Skopje part or village mapped by TOWN_ALIASES),
    else a town named in the name or address. Only TOWNS come out: a label,
    a mall or "Online" gives None."""
    m = _NAME_TOWN.search(name or "")
    if m and _title(m.group(1).strip()) in TOWNS:
        return _title(m.group(1).strip())
    if (city or "").strip() in SYNTHETIC_CITIES:
        return None
    for text in (city, name, address):
        town = _as_town(text)
        if town:
            return town
    return None
