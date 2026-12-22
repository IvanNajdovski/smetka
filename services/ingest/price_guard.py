"""Price guards for gold matching (2026-12-22).

Turned from the brand reviews of 2026-12-22, where hand checks kept finding
the same two wrong merges:

- A listing with no brand joined a branded product although it costs a lot
  more or less: Vero's plain "ПРОДОЛЖЕН КАБЕЛ СО 4 ПРИКЛУЧОЦИ" (349) in
  Bajsel's 4-socket cable (499), a 359-den Prosecco beside four others at
  599-745. Of 189 such products, 103 held a listing that wasn't the brand.
  It joins only when its price is within `BRANDED_RATIO` of a branded
  listing's, or both print the same model code.
- Two unbranded non-food listings at different chains joined on a generic
  name: a picnic cooler at 799 with a "portable fridge" at 1,299, a 3 V
  torch with a LED one. Of 144 such pairs more than `NONFOOD_RATIO` apart,
  hand samples were nearly all different goods; the ones that weren't
  shared a model code ("РЕЗЕРВА ЗА ЏОГЕР 187" / "МОП ... НП 187").

Food keeps no unbranded rule: second-class produce, a "-50%" sticker or a
butcher's price is the same product priced differently, which the site
shows per chain. A price of `MIN_PRICE` or less (gifts, placeholders) and a
missing price never conflict."""
import re

BRANDED_RATIO = 1.3
NONFOOD_RATIO = 1.6
MIN_PRICE = 5.0

# departments where an unbranded name says little about the item
NONFOOD_DEPARTMENTS = (
    "Домаќинство и чистење",
    "Лична нега и козметика",
    "Електроника и апарати",
    "Производи за миленичиња",
    "Бебешки производи",
    "Здравје",
    "Тутун и пушачки производи",
)

# a model or article code: 3+ digits that aren't a size ("500ГР", "750МЛ")
_CODE_RE = re.compile(r"(?<![\d.,])(\d{3,})(?![\d.,]|\s?(?:ГР|Г|КГ|МЛ|Л|ЦЛ|ЦМ|ММ|ВАТ|W|В|GR|G|KG|ML|L|CL|CM|MM)(?!\w))",
                      re.IGNORECASE)


def codes(raw: str) -> set[str]:
    return set(_CODE_RE.findall(raw or ""))


def _price(p) -> float | None:
    return float(p) if p is not None and float(p) > MIN_PRICE else None


def apart(a, b, ratio: float) -> bool:
    """Both prices known and more than `ratio` apart."""
    a, b = _price(a), _price(b)
    return a is not None and b is not None and max(a, b) / min(a, b) > ratio


def unbranded_misfit(price, raw: str, branded: list[tuple]) -> bool:
    """An unbranded listing (price, raw) against the branded listings
    [(price, raw), ...] of the product it would join: True when no branded
    listing is within BRANDED_RATIO of its price and none shares a code."""
    if _price(price) is None or any(codes(raw) & codes(r) for _, r in branded):
        return False
    known = [p for p, _ in branded if _price(p) is not None]
    return bool(known) and all(apart(price, p, BRANDED_RATIO) for p in known)


def nonfood_misfit(a: tuple, b: tuple) -> bool:
    """Two unbranded non-food listings (price, raw) at different chains."""
    return apart(a[0], b[0], NONFOOD_RATIO) and not (codes(a[1]) & codes(b[1]))


def split_unbranded(items: list, price_of, raw_of, chain_of) -> list[list]:
    """Unbranded non-food listings into groups no two of which are
    nonfood_misfit across chains, cheapest first; listings without a price
    go with the first group."""
    known = sorted((i for i in items if _price(price_of(i)) is not None), key=lambda i: float(price_of(i)))
    groups: list[list] = []
    for item in known:
        home = next((g for g in groups if not any(
            chain_of(m) != chain_of(item) and nonfood_misfit((price_of(m), raw_of(m)), (price_of(item), raw_of(item)))
            for m in g)), None)
        if home is None:
            groups.append([item])
        else:
            home.append(item)
    rest = [i for i in items if _price(price_of(i)) is None]
    if not groups:
        return [rest] if rest else []
    groups[0].extend(rest)
    return groups
