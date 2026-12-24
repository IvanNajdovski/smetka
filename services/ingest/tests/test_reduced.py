"""Reduced stock (Zito's "-50%", Spar's "-30%", Tinex's "50% НАМАЛУВАЊЕ", Stokomak's
leading "акција") is its own price row, so it never sets a chain's price (migrations
0118 to 0120, chain_stats.py)."""

import datetime as dt

import pytest

from chain_stats import GOLD_CHAIN_PRICES_SQL, UNCONFIRMED_SQL
from test_short_dated import _sold, _with_trigger

DAY = dt.date(2026, 12, 23)

LISTINGS = [
    ("zito", "ЛЕБ ДОН ДОН ПАЛЕРМО 400гр -50%", True),
    ("zito", "КОЛБАСИ ПЕЧЕНИ КГ. -5%", True),
    ("zito", "КРОАСАН ЕК.СО ВРШЛА,СЕНФ100гр ЗАМРЗ.-50%", True),
    ("spar", "KOPAN KRATOK PTUJ 2.5KG REFUS SVEЖO-30%", True),
    ("spar", "PILE NP PTUJ 1.6KG -30%", True),
    ("spar", "PILE GRIL CEKIN SVEЖO 30% POPUST", True),
    ("spar", "KOPANI CEKIN TACNA SVEЖI 30%POPUST", True),
    ("spar", "PILE.KOPAN SO NADK PP 500-600GR SVEЖO30%", True),
    ("tinex", "МИЛКА АЛПИНЕ ЧОКОЛАДО 90ГР 50% НАМАЛУВАЊЕ", True),
    ("stokomak", "акција СИРЕЊЕ КАМЕМБЕРТ 120гр", True),
    ("stokomak", "Акција СОК ОД ПОРТОКАЛ 100% 1Л ЦФ", True),
    ("stokomak", "АКЦИЈА СВИНСКИ КРЕМЕНАДЛИ СВЕЖИ КГР ДИРО", True),
    # a promotion, a bundle, the plain listing
    ("kam", "ЧОКО.АЛПИКО 100ГР АКЦИЈА", False),
    ("ramstore", "АКЦИЈА ТЕТРАТКА А4 ЛИНИИ", False),
    ("eurofarm", "АКЦИЈА Бактоблис пастили x16 x2 + Бактоблис кесички за деца", False),
    ("stokomak", "СИРЕЊЕ КАМЕМБЕРТ 120гр", False),
    # a spirit's strength, fat, a pack's own offer, a voucher, second-class produce
    ("vero", "ВИСКИ ГЛЕНЛИВЕТ 18 ЈО 0.7Л - 40%", False),
    ("zito", "ВИСКИ ЏЕЈМИСОН 0.7л -40%", False),
    ("tinex", "МОНКЕЈ 47 ШВАРЦВА.ДРАЈ ЏИН***** 0.5Л-47%", False),
    ("ramstore", "МАГИ СУПА ШВАЈЦАРСКА 3Х49ГР -33%", False),
    ("zegin", "MEDELA SWING FLEX-VAUCER -10%", False),
    ("zito", "КАШКАВАЛ 45%", False),
    ("zito", "МЛЕКО БИТОЛСКО 1л 3.2%", False),
    ("eurofarm", "ВЕЛЕДА серум капки со вит.Ц за намалување пори 30мл", False),
    ("spar", "KRASTAVICA NAMALENA", False),
    ("spar", "SOK FRUKTAL 200ML PORTOKAL 50%", False),
    ("spar", "GAUDA OLDENBURG 45%", False),
    ("spar", "PANIRANA FILETA VICI 400 GR 65%", False),
    ("spar", "AIRVIK REZERVA 19ML VANILA NA VTOR 50%", False),
    ("vero", "СЕТ ЛЕБ ЖИТО ЛУКС СЕНДВИЧ ТОСТ 2 ПАРЧИЊА (50% ПОПУСТ НА ВТОРИОТ ПРОИЗВОД)", False),
]


@pytest.mark.parametrize("slug, raw, reduced", LISTINGS)
def test_listing_text(conn, slug, raw, reduced):
    assert conn.execute("select is_reduced_listing(%s, %s)", (slug, raw)).fetchone() == (reduced,)


def test_reduced_stock_is_its_own_price_row(conn, seed):
    _with_trigger(conn)
    zito = seed.chain("zito")
    stores = [seed.store(zito) for _ in range(3)]
    gold = seed.gold("ДОН ДОН Палермо Леб 400г", status="released")
    _sold(conn, seed, zito, gold, "ЛЕБ ДОН ДОН ПАЛЕРМО 400гр", 53, stores)
    _sold(conn, seed, zito, gold, "ЛЕБ ДОН ДОН ПАЛЕРМО 400гр -50%", 27, stores)
    conn.execute(GOLD_CHAIN_PRICES_SQL, {"day": DAY})
    assert conn.execute("""select reduced, short_dated, price, stores from gold_chain_prices
                           order by reduced""").fetchall() == [(False, False, 53.0, 3), (True, False, 27.0, 3)]


def test_reduced_stock_is_not_an_unconfirmed_price(conn, seed):
    _with_trigger(conn)
    gold = seed.gold("ДОН ДОН Палермо Леб 400г", status="released")
    for slug in ("vero", "kam", "zito"):
        chain = seed.chain(slug)
        stores = [seed.store(chain) for _ in range(3)]
        if slug == "zito":
            _sold(conn, seed, chain, gold, "ЛЕБ ДОН ДОН ПАЛЕРМО 400гр -50%", 27, stores[:1])
        else:
            _sold(conn, seed, chain, gold, "ЛЕБ ДОН ДОН ПАЛЕРМО 400ГР", 55, stores)
    rows = conn.execute(UNCONFIRMED_SQL.replace("and stores < %(share)s * stores30", ""),
                        {"day": DAY, "lookback": 30, "ratio": 0.75}).fetchall()
    assert rows == []
