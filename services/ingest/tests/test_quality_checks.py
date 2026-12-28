"""One synthetic test per quality check: seeded rows that trigger it, and
clean rows next to them that must not. See tests/conftest.py for the
database setup (skipped without DATABASE_URL)."""

import json
from datetime import date

import quality_checks as qc
from price_store import write_chain_day


def ids(result, key="id"):
    return {str(r[key]) for r in result["examples"]}


# --- categories ------------------------------------------------------------

def test_c01_category_tree(conn, seed):
    main = seed.category("Пијалоци")
    sub = seed.category("Сокови", main)
    too_deep = seed.category("Јаболко", sub)
    self_parent = "5b6c0a3e-0000-4000-8000-000000000001"
    seed.category("Канта", self_parent, id=self_parent)
    res = qc.c01_category_tree(conn)
    assert ids(res) == {too_deep, self_parent}


def test_c02_category_names(conn, seed):
    seed.category("Пијалоци", name_en="Drinks")
    seed.category("LED сијалици", name_en="LED bulbs")
    latin = seed.category("Trash Can", name_en="Trash Can")
    no_en = seed.category("Чоколади", name_en=None)
    blank_en = seed.category("Бонбони", name_en=" ")
    assert ids(qc.c02_category_names(conn)) == {latin, no_en, blank_en}


def test_c03_empty_subcategories(conn, seed):
    ch = seed.chain("vero")
    main = seed.category("Пијалоци")
    used_by_silver = seed.category("Сокови", main)
    used_by_gold = seed.category("Вода", main)
    empty = seed.category("Пиво", main)
    seed.silver(ch, "СОК 1Л", category_id=used_by_silver)
    seed.gold("Вода", category_id=used_by_gold)
    assert ids(qc.c03_empty_subcategories(conn)) == {empty}


def test_c04_duplicate_subcategories(conn, seed):
    sweets = seed.category("Слатки")
    drinks = seed.category("Пијалоци")
    a = seed.category("Чоколада", sweets)
    b = seed.category(" чоколади", sweets)
    seed.category("Бонбони", sweets)
    seed.category("Сок", drinks)
    seed.category("Сокови", seed.category("Овошје"))  # same key, other department
    seed.category("Слатки", sweets)  # sweets vs jam: not the same thing
    seed.category("Слатко", sweets)
    res = qc.c04_duplicate_subcategories(conn)
    assert res["count"] == 1
    assert {str(s["id"]) for s in res["examples"][0]["subcategories"]} == {a, b}


def test_c05_in_scope_on_department(conn, seed):
    oos = seed.out_of_scope_departments()
    ch = seed.chain("vero")
    food = seed.category("Пијалоци")
    juice = seed.category("Сокови", food)
    bad = seed.silver(ch, "СОК 1Л", category_id=food)
    seed.silver(ch, "СОК 2Л", category_id=juice)
    seed.silver(ch, "МАИЦА", category_id=oos["Облека и обувки"])
    assert ids(qc.c05_in_scope_on_department(conn)) == {bad}


def test_c05_renamed_department_is_an_error_not_a_zero(conn, seed):
    seed.category("Пијалоци")
    results = qc.run_checks(conn, only=["c05_in_scope_on_department"])
    assert results["c05_in_scope_on_department"]["count"] is None
    assert "not found" in results["c05_in_scope_on_department"]["error"]


def test_c06_out_of_scope_on_subcategory(conn, seed):
    oos = seed.out_of_scope_departments()
    ch = seed.chain("vero")
    caps = seed.category("Капи", oos["Облека и обувки"])
    juice = seed.category("Сокови", seed.category("Пијалоци"))
    bad = seed.silver(ch, "КАПА", category_id=caps)
    seed.silver(ch, "МАИЦА", category_id=oos["Облека и обувки"])
    seed.silver(ch, "СОК", category_id=juice)
    assert ids(qc.c06_out_of_scope_on_subcategory(conn)) == {bad}


def test_c07_null_category(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    cat = seed.category("Сокови", seed.category("Пијалоци"))
    seed.silver(vero, "A")
    seed.silver(vero, "B")
    seed.silver(kam, "C")
    seed.silver(kam, "D", category_id=cat)
    res = qc.c07_null_category(conn)
    assert res["count"] == 3
    assert {r["chain"]: r["count"] for r in res["examples"]} == {"vero": 2, "kam": 1}


def test_c08_gold_category_mismatch(conn, seed):
    oos = seed.out_of_scope_departments()
    vero, kam = seed.chain("vero"), seed.chain("kam")
    drinks = seed.category("Пијалоци")
    juice, water = seed.category("Сокови", drinks), seed.category("Вода", drinks)
    clothes, toys = oos["Облека и обувки"], oos["Играчки"]
    caps = seed.category("Капи", clothes)
    albums = seed.category("Албуми", toys)
    bad = seed.gold("Сок", [seed.silver(vero, "СОК", category_id=juice),
                            seed.silver(kam, "СОК", category_id=juice)], category_id=water)
    seed.gold("Сок 2", [seed.silver(vero, "СОК 2", category_id=juice)], category_id=juice)
    # members disagree: no shared category, not flagged
    seed.gold("Мешано", [seed.silver(vero, "X", category_id=juice),
                         seed.silver(kam, "X", category_id=water)], category_id=drinks)
    # out-of-scope member on the department, gold in a subcategory under it: by design
    seed.gold("Капа", [seed.silver(vero, "КАПА", category_id=clothes)], category_id=caps)
    # out-of-scope member, gold under ANOTHER out-of-scope department: never
    # compared, not flagged
    seed.gold("Сликовница", [seed.silver(vero, "СЛИКОВНИЦА", category_id=clothes)], category_id=albums)
    # out-of-scope member, gold in a food category: non-food in comparisons
    leak = seed.gold("Маица", [seed.silver(kam, "МАИЦА", category_id=clothes)], category_id=juice)
    # gold with no category at all
    uncategorized = seed.gold("Шапка", [seed.silver(kam, "ШАПКА", category_id=clothes)])
    assert ids(qc.c08_gold_category_mismatch(conn)) == {bad, leak, uncategorized}


# --- brands ----------------------------------------------------------------

def test_b09_unused_brands(conn, seed):
    ch = seed.chain("vero")
    unused = seed.brand("Празен", "Prazen")
    in_silver = seed.brand("Зот", "Zott")
    in_gold = seed.brand("Данон", "Danone")
    seed.silver(ch, "ЗОТ", brand_id=in_silver)
    seed.gold("Данон", brand_id=in_gold)
    assert ids(qc.b09_unused_brands(conn)) == {unused}


def test_b10_brand_names(conn, seed):
    seed.brand("Кока-Кола", "Coca-Cola")
    latin = seed.brand("Milka", "Milka")
    no_en = seed.brand("Зот", None)
    seed.brand("48", "48")  # number-only brand names have no script
    assert ids(qc.b10_brand_names(conn)) == {latin, no_en}


def test_b11_duplicate_brands(conn, seed):
    a = seed.brand("Кока Кола", None)
    b = seed.brand("Coca-Cola", None)
    c = seed.brand("Котани", "Kotanyi")
    d = seed.brand("Kotanyi GmbH", "Kotanyi")
    seed.brand("Пепси", "Pepsi")
    seed.brand("Вивакс", "Vivaks")
    res = qc.b11_duplicate_brands(conn)
    groups = {frozenset(str(x["id"]) for x in g["brands"]) for g in res["examples"]}
    assert groups == {frozenset({a, b}), frozenset({c, d})}
    assert res["count"] == 2


def test_b11_skips_reviewed_distinct_pairs(conn, seed, monkeypatch):
    # Ед (pads) and Жед look alike once Ж is dropped; a person checked them
    seed.brand("Ед", "Ed")
    seed.brand("Жед", "Žed")
    monkeypatch.setattr(qc, "_distinct_brand_pairs", lambda: {frozenset({"Ед", "Жед"})})
    assert qc.b11_duplicate_brands(conn)["count"] == 0
    monkeypatch.setattr(qc, "_distinct_brand_pairs", lambda: set())
    assert qc.b11_duplicate_brands(conn)["count"] == 1


def test_b16_line_split_brands(conn, seed):
    vero, kam, spar = seed.chain("vero"), seed.chain("kam"), seed.chain("spar")
    sweets = seed.category("Слатки")
    roshen, lovita = seed.brand("Рошен", "Roshen"), seed.brand("Ловита", "Lovita")
    other = seed.brand("Друг", "Other")
    g = dict(size_value=127, unit_type="weight", category_id=sweets)

    def listing(chain, raw, brand):
        return seed.silver(chain, raw, category_id=sweets, brand_id=brand)

    a = seed.gold("РОШЕН Ловита Бисквит Чоко Полнење 127г", [listing(vero, "РОШЕН ЛОВИТА БИСКВИТ ЧОКО ПОЛНЕЊЕ 127Г", roshen)],
                  brand_id=roshen, **g)
    listing(vero, "КОЛАЧИ РОШЕН ЛОВИТА ЈАГОДА 168ГР", roshen)
    b = seed.gold("ЛОВИТА Бисквит Чоко Полнење 127г", [listing(kam, "РОШЕН ЛОВИТА БИСКВИТ ЧОКО ПОЛНЕЊЕ 127ГР", lovita)],
                  brand_id=lovita, **g)
    listing(kam, "РОШЕН ЛОВИТА БРАУНИ 152ГР", lovita)
    # not a duplicate: a chain in common, and another size
    seed.gold("ЛОВИТА Бисквит Чоко Полнење 127г", [listing(vero, "ЛОВИТА ЧОКО 127 РОШЕН", lovita)], brand_id=lovita, **g)
    seed.gold("ЛОВИТА Бисквит Чоко Полнење 150г", [listing(spar, "LOVITA ROШEN 150GR", lovita)],
              brand_id=lovita, **{**g, "size_value": 150})
    # a brand named one way only is no split
    listing(spar, "ДРУГ РОШЕН ПАКЕТ", other)
    listing(spar, "ДРУГ РОШЕН КУТИЈА", other)
    res = qc.b16_line_split_brands(conn)
    assert [(r["a"], r["b"]) for r in res["examples"]] in ([("Рошен", "Ловита")], [("Ловита", "Рошен")])
    assert res["examples"][0]["gold_pairs"] == 1
    import find_line_splits
    pairs = find_line_splits.line_splits(conn)[0]["gold_pairs"]
    assert {frozenset((p["a_gold"], p["b_gold"])) for p in pairs} == {frozenset((a, b))}


def test_b12_blocked_brand_names(conn, seed):
    blocked = seed.brand("Премиум", "Premium")
    one_char = seed.brand("М", "M")
    seed.brand("Зот", "Zott")
    assert ids(qc.b12_blocked_brand_names(conn)) == {blocked, one_char}


def test_b13_generic_aliases(conn, seed):
    ch = seed.chain("vero")
    choko = seed.brand("Чоко Ексклузив", "Choko Exclusive")
    generic = seed.alias(choko, "ЕКСКЛУЗИВ")   # part of its brand's name, not a spelling
    seed.alias(choko, "CHOCO EXCLUSIVE")       # a spelling (c->k, x->ks)
    zott = seed.brand("Зот", "Zott")
    seed.alias(zott, "ZOTT DOO")               # contains its brand: a spelling
    seed.alias(zott, "БЕЛРИСО")                # a product line, only in its own rows
    for i, name in enumerate(["Стоби", "Штарк", "Марбо"]):
        b = seed.brand(name, name)
        seed.silver(ch, f"{name.upper()} ЕКСКЛУЗИВ БИСКВИТ {i}", brand_id=b)
        seed.silver(ch, f"{name.upper()} CHOCO EXCLUSIVE {i}", brand_id=b)
        seed.silver(ch, f"ZOTT DOO {name.upper()} {i}", brand_id=b)
    seed.silver(ch, "БЕЛРИСО ЗОТ", brand_id=zott)
    seed.silver(ch, "ЕКСКЛУЗИВНИ ЧАШИ", brand_id=zott)  # a longer word, not the alias
    res = qc.b13_generic_aliases(conn)
    assert ids(res) == {generic}
    assert res["examples"][0]["other_brands"] == 3


def test_b13_needs_three_other_brands(conn, seed):
    ch = seed.chain("vero")
    gold = seed.brand("Голд", "Gold")
    seed.alias(gold, "ПИЛЕШКО")
    for name in ["Стоби", "Штарк"]:
        seed.silver(ch, f"ПИЛЕШКО {name}", brand_id=seed.brand(name, name))
    assert qc.b13_generic_aliases(conn)["count"] == 0


def test_b14_private_label_with_maker(conn, seed):
    kam = seed.chain("kam")
    maker = seed.manufacturer("Swisslion-Takovo")
    bad = seed.brand("Густо", "Gusto", private_label_chain_id=kam, manufacturer_id=maker)
    seed.brand("Лалин", "Lalin", private_label_chain_id=kam)
    seed.brand("Еурокрем", "Eurokrem", manufacturer_id=maker)
    assert ids(qc.b14_private_label_with_maker(conn)) == {bad}


def test_b14b_store_brand_elsewhere(conn, seed):
    kam, spar = seed.chain("kam"), seed.chain("spar")
    vita = seed.brand("Вита", "Vita", private_label_chain_id=kam)
    seed.silver(kam, "ПРОСО ВИТА 400 ГР", brand_id=vita)
    bad = seed.silver(spar, "DRVENI BOICI JUNIOR VITA", brand_id=vita)
    assert ids(qc.b14b_store_brand_elsewhere(conn)) == {bad}


def test_b15_shared_website(conn, seed):
    m1, m2 = seed.manufacturer("Danone"), seed.manufacturer("Zott")
    seed.brand("Активиа", "Activia", website_url="https://www.danone.com/", manufacturer_id=m1)
    seed.brand("Монте", "Monte", website_url="http://danone.com", manufacturer_id=m2)
    seed.brand("Актимел", "Actimel", website_url="https://zott.de", manufacturer_id=m2)
    seed.brand("Белрисо", "Belriso", website_url="https://zott.de/", manufacturer_id=m2)
    # KAM's private labels share KAM's page and have no maker: not flagged
    seed.brand("Лалин", "Lalin", website_url="https://kam.com.mk/manufacturer-products")
    seed.brand("Алпико", "Alpiko", website_url="https://kam.com.mk/manufacturer-products")
    res = qc.b15_shared_website(conn)
    assert [r["url"] for r in res["examples"]] == ["danone.com"]


# --- silver ----------------------------------------------------------------

def test_s16_brand_status_mismatch(conn, seed):
    ch = seed.chain("vero")
    b = seed.brand("Зот", "Zott")
    matched_no_brand = seed.silver(ch, "A", brand_status="matched")
    brand_not_matched = seed.silver(ch, "B", brand_id=b, brand_status="undetermined")
    seed.silver(ch, "C", brand_id=b)
    seed.silver(ch, "D", brand_status="unbranded")
    seed.silver(ch, "E")
    assert ids(qc.s16_brand_status_mismatch(conn)) == {matched_no_brand, brand_not_matched}


def test_s17_unbranded_names(conn, seed):
    ch = seed.chain("vero")
    bad = seed.silver(ch, "КОБАСИЦА 270Г", "(unbranded) 270g")
    seed.silver(ch, "КОБАСИЦА 300Г", "Кобасица 300g")
    assert ids(qc.s17_unbranded_names(conn)) == {bad}


def test_s18_stale_names(conn, seed):
    ch = seed.chain("vero")
    soleta = seed.brand("Солета", "Soleta")
    seed.alias(soleta, "СОЛЕТА")
    stale = seed.silver(ch, "СОЛЕТА КОБАСИЦА", "Solea Кобасица", brand_id=soleta)
    seed.silver(ch, "СОЛЕТА САЛАМА", "Солета Салама", brand_id=soleta)
    seed.silver(ch, "SOLETA PASTET", "Soleta Паштета", brand_id=soleta)
    seed.silver(ch, "КОБАСИЦА", "Кобасица")  # unbranded: out of scope for this check
    res = qc.s18_stale_names(conn)
    assert ids(res) == {stale} and res["count"] == 1


def test_s19_missing_size(conn, seed):
    ch = seed.chain("spar")
    bad = seed.silver(ch, "MARGARIN 250GR")
    seed.silver(ch, "MARGARIN 500GR", size_value=500, size_unit="g", unit_type="weight")
    seed.silver(ch, "ТАВА МАЈА")
    res = qc.s19_missing_size(conn)
    assert ids(res) == {bad}
    assert res["examples"][0]["parsed"] == "250g"


def test_s20_ungrounded(conn, seed):
    ch = seed.chain("vero")
    bad = seed.silver(ch, "НУТЕЛА БИСКВИТ 304Г", "Moët & Chandon шампањ")
    seed.silver(ch, "НУТЕЛА БИСКВИТ 166Г", "Нутела бисквит 166g")
    seed.silver(ch, "SAVEKS PRASOK 3KG", "Савекс прашок 3000g")
    seed.silver(ch, "КОБАСИЦА 270Г", "(unbranded) 270g")
    assert ids(qc.s20_ungrounded(conn)) == {bad}


def test_s21_mixed_script(conn, seed):
    ch = seed.chain("kam")
    bad = seed.silver(ch, "ТОРТИНА ЧОКО", "Тortina Чоко лешник 360g")
    homoglyph = seed.silver(ch, "КРЕМ БАНАНА", "Флеш Бананa 300g")  # Latin "a"
    seed.silver(ch, "МИЛКА ОРЕО", "Milka Oreo чоколадо 100g")
    seed.silver(ch, "ТАМПОНИ", "Тампони за уши 4count")
    res = qc.s21_mixed_script(conn)
    assert ids(res) == {bad, homoglyph}


# --- gold ------------------------------------------------------------------

def test_g22_empty_gold(conn, seed):
    ch = seed.chain("vero")
    empty = seed.gold("Празен")
    seed.gold("Полн", [seed.silver(ch, "A")])
    assert ids(qc.g22_empty_gold(conn)) == {empty}


def test_g23_mixed_brand_family(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    swisslion = seed.manufacturer("Swisslion-Takovo")
    sl = seed.brand("Свислион", "Swisslion", manufacturer_id=swisslion)
    eurokrem = seed.brand("Еурокрем", "Eurokrem", manufacturer_id=swisslion)
    hipp, bebivita = seed.brand("Хип", "HiPP"), seed.brand("Бебивита", "Bebivita")
    bad = seed.gold("Каша", [seed.silver(vero, "КАША БЕБИВИТА", brand_id=bebivita),
                             seed.silver(kam, "KASHA HIP", brand_id=hipp)])
    # maker and its line: one family
    seed.gold("Еурокрем", [seed.silver(vero, "ЕВРОКРЕМ", brand_id=eurokrem),
                           seed.silver(kam, "СЛ ЕВРОКРЕМ", brand_id=sl)])
    # an unbranded member doesn't count as a second family
    seed.gold("Хип", [seed.silver(vero, "ХИП", brand_id=hipp), seed.silver(kam, "ХИП КАША")])
    assert ids(qc.g23_mixed_brand_family(conn)) == {bad}


def test_g24_mixed_size(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    w = dict(size_unit="g", unit_type="weight")
    size = seed.gold("Салата", [seed.silver(vero, "A 350Г", size_value=350, **w),
                                seed.silver(kam, "A 800Г", size_value=800, **w)])
    pack = seed.gold("Пиво", [seed.silver(vero, "B 0.5Л", size_value=500, size_unit="ml", unit_type="volume"),
                              seed.silver(kam, "B 6x0.5Л", size_value=500, size_unit="ml", unit_type="volume",
                                          package_size=6)])
    null_vs_set = seed.gold("Маргарин", [seed.silver(vero, "C", **w),
                                         seed.silver(kam, "C 250Г", size_value=250, **w)])
    seed.gold("Ок", [seed.silver(vero, "D 250Г", size_value=250, **w),
                     seed.silver(kam, "D 250ГР", size_value=250, **w)])
    # sold by weight: no size beside 1 kg is not a mix, beside 500 g it is
    seed.gold("Домат", [seed.silver(vero, "ДОМАТ КГ", size_value=1000, package_size=1, **w),
                        seed.silver(kam, "ДОМАТ")])
    half = seed.gold("Сирење", [seed.silver(vero, "СИРЕЊЕ 500Г", size_value=500, package_size=1, **w),
                                seed.silver(kam, "СИРЕЊЕ")])
    assert ids(qc.g24_mixed_size(conn)) == {size, pack, null_vs_set, half}


def test_g25_same_chain_variants(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    bad = seed.gold("Пелистерка", [seed.silver(vero, "ВОДА ПЕЛИСТЕРКА ГАЗИРАНА 1.5Л"),
                                   seed.silver(vero, "ВОДА ПЕЛИСТЕРКА НЕГАЗИРАНА 1.5Л"),
                                   seed.silver(kam, "ПЕЛИСТЕРКА 1.5Л")])
    seed.gold("Ресана", [seed.silver(vero, "БИСКВИТИ РЕСАНА 500Г"),
                         seed.silver(vero, "БИСКВИТИ РЕСАНА 500Г (КРАТОК РОК)"),
                         seed.silver(kam, "РЕСАНА 500Г")])
    res = qc.g25_same_chain_variants(conn)
    assert ids(res) == {bad} and res["count"] == 1


def _spread_gold(seed):
    vero, kam, spar = seed.chain("vero"), seed.chain("kam"), seed.chain("spar")
    bad = seed.gold("Златен Даб", [seed.silver(vero, "ЗЛАТЕН ДАБ 0.5Л"), seed.silver(spar, "ZLATEN DAB 0.5L")])
    ok = seed.gold("Млеко", [seed.silver(vero, "МЛЕКО 1Л"), seed.silver(kam, "МЛЕКО 1Л")])
    one_chain = seed.gold("Леб", [seed.silver(vero, "ЛЕБ")])
    return (vero, kam, spar), bad, ok, one_chain


def test_g26_price_spread_raw_entries(conn, seed):
    _, bad, ok, _ = _spread_gold(seed)
    conn.execute("""insert into raw_entries (chain_slug, raw_string, price) values
        ('vero', 'ЗЛАТЕН ДАБ 0.5Л', 5), ('spar', 'ZLATEN DAB 0.5L', 53),
        ('vero', 'МЛЕКО 1Л', 60), ('kam', 'МЛЕКО 1Л', 70), ('vero', 'ЛЕБ', 30)""")
    res = qc.g26_price_spread(conn)
    assert res["price_source"] == "raw_entries"
    assert ids(res) == {bad}
    assert res["compared"] == 2
    assert res["examples"][0]["ratio"] == 10.6


def _write(conn, rows):
    """rows: (store, raw, price, day); written one chain-day at a time, as parse.py does."""
    days = {}
    for store, raw, price, day in rows:
        chain = conn.execute("select chain_id::text from stores where id = %s", (store,)).fetchone()[0]
        days.setdefault((chain, day), []).append({"store_id": store, "raw_string": raw, "price": price,
                                                  "is_promo": False, "in_stock": True})
    for (chain, day), day_rows in sorted(days.items(), key=lambda kv: kv[0][1]):
        write_chain_day(conn, chain, date.fromisoformat(day), day_rows, {r["store_id"] for r in day_rows})


def test_g26_price_spread_prices(conn, seed):
    (vero, kam, spar), bad, ok, _ = _spread_gold(seed)
    sv, sk, ss = seed.store(vero), seed.store(kam), seed.store(spar)
    sv2 = seed.store(vero)
    # raw_entries content must be ignored once prices has rows
    conn.execute("insert into raw_entries (chain_slug, raw_string, price) values ('vero', 'МЛЕКО 1Л', 1)")
    _write(conn, [
        (sv, "ЗЛАТЕН ДАБ 0.5Л", 50, "2026-09-01"),  # older day: ignored
        (sv, "ЗЛАТЕН ДАБ 0.5Л", 20, "2026-09-30"),
        (sv2, "ЗЛАТЕН ДАБ 0.5Л", 22, "2026-09-30"),
        (ss, "ZLATEN DAB 0.5L", 53, "2026-09-30"),
        (sv, "МЛЕКО 1Л", 60, "2026-09-30"),
        (sk, "МЛЕКО 1Л", 70, "2026-09-29"),
    ])
    res = qc.g26_price_spread(conn)
    assert res["price_source"] == "prices"
    assert ids(res) == {bad}
    assert res["examples"][0]["prices"] == {"vero": 21.0, "spar": 53.0}


def test_g27_gold_brand_mismatch(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    zott, danone = seed.brand("Зот", "Zott"), seed.brand("Данон", "Danone")
    bad = seed.gold("Монте", [seed.silver(vero, "МОНТЕ", brand_id=zott),
                              seed.silver(kam, "MONTE", brand_id=zott)], brand_id=danone)
    unset = seed.gold("Белрисо", [seed.silver(vero, "БЕЛРИСО", brand_id=zott)])
    seed.gold("Ок", [seed.silver(kam, "ЗОТ", brand_id=zott)], brand_id=zott)
    seed.gold("Делумно", [seed.silver(vero, "АКТИВИА", brand_id=danone), seed.silver(kam, "АКТИВИА")])
    assert ids(qc.g27_gold_brand_mismatch(conn)) == {bad, unset}


def test_g32_cross_department(conn, seed):
    oos = seed.out_of_scope_departments()
    vero, kam = seed.chain("vero"), seed.chain("kam")
    sweets, snacks = seed.category("Слатки"), seed.category("Снек")
    biscuits, crackers = seed.category("Колачи", sweets), seed.category("Крекери", snacks)
    podravka = seed.manufacturer("Podravka")
    pod = seed.brand("Подравка", "Podravka", manufacturer_id=podravka)
    lino = seed.brand("Лино", "Lino", manufacturer_id=podravka)
    sandej, other = seed.brand("Сандеј", "Sandej"), seed.brand("Друг", "Other")
    g = dict(size_value=350, unit_type="weight")

    def gold(name, chain, category, brand, raw=None, **cols):
        return seed.gold(name, [seed.silver(chain, raw or name, category_id=category, brand_id=brand)],
                         category_id=category, brand_id=brand, **{**g, **cols})

    # same product, two departments
    a = gold("САНДЕЈ Пиварки 350г", vero, biscuits, sandej)
    b = gold("САНДЕЈ Пиварки 350г", kam, crackers, sandej, raw="ПИВАРКИ САНДЕЈ")
    # one family, different line names: compared without the brand words
    c = gold("ПОДРАВКА Ванилино 350г", vero, biscuits, pod, raw="ВАНИЛИНО ПОДРАВКА")
    d = gold("ЛИНО Ванилино 350г", kam, crackers, lino, raw="ЛИНО ВАНИЛИНО")
    # not flagged: same department, shared chain, other size, other brand,
    # unlike names, out of scope
    gold("САНДЕЈ Стапчиња 350г", vero, seed.category("Бисквити", sweets), sandej, raw="СТАПЧИЊА")
    gold("САНДЕЈ Стапчиња 350г", kam, biscuits, sandej, raw="СТАПЧИЊА САНДЕЈ")
    gold("САНДЕЈ Пиварки 350г", vero, crackers, sandej, raw="ПИВАРКИ 350")
    gold("САНДЕЈ Пиварки 200г", kam, crackers, sandej, raw="ПИВАРКИ 200", size_value=200)
    gold("ДРУГ Пиварки 350г", kam, crackers, other)
    gold("САНДЕЈ Чоколадни Топчиња 350г", kam, crackers, sandej)
    gold("САНДЕЈ Пиварки 350г", kam, oos["Играчки"], sandej, raw="ИГРАЧКА")
    res = qc.g32_cross_department(conn)
    assert {frozenset((r["a_gold"], r["b_gold"])) for r in res["examples"]} == {
        frozenset((a, b)), frozenset((c, d))}


def test_g33_out_of_scope_gold(conn, seed):
    oos = seed.out_of_scope_departments()
    vero = seed.chain("vero")
    food = seed.category("Храна")
    toys_sub = seed.category("Коли", oos["Играчки"])
    filed = seed.gold("Кола", [seed.silver(vero, "КОЛА ИГРАЧКА", category_id=toys_sub)], category_id=toys_sub)
    # the gold product looks in scope, but a listing was moved out of scope
    member = seed.gold("Топка", [seed.silver(vero, "ТОПКА", category_id=oos["Играчки"])], category_id=food)
    seed.gold("Леб", [seed.silver(vero, "ЛЕБ", category_id=food)], category_id=food)
    assert ids(qc.g33_out_of_scope_gold(conn)) == {filed, member}


# --- prices -----------------------------------------------------------------

def _price(conn, store, raw, silver=None, day="2026-10-10"):
    """A price row whose listing links to `silver` (None: unlinked)."""
    _write(conn, [(store, raw, 99, day)])
    conn.execute("""update raw_products set silver_product_id = %s
                    where chain_id = (select chain_id from stores where id = %s) and raw_string = %s""", (silver, store, raw))


def test_price_link_checks(conn, seed):
    vero, kam, dm = seed.chain("vero"), seed.chain("kam"), seed.chain("dm_mk")
    vs, ks, ds = seed.store(vero), seed.store(kam), seed.store(dm)
    linked = seed.silver(vero, "ЛОСОС СВЕЖ")
    unlinked = seed.silver(vero, "ПАСТРМКА")
    kam_salmon = seed.silver(kam, "ЛОСОС СВЕЖ")
    seed.silver(kam, "БЕЗ ЦЕНА")                       # no price row points to it
    _price(conn, vs, "ЛОСОС СВЕЖ", linked)
    _price(conn, vs, "ПАСТРМКА")                         # p28: silver exists, no link
    _price(conn, ks, "ЛОСОС СВЕЖ", linked)               # p29: KAM price linked to Vero's row
    _price(conn, vs, "НОВ ПРОИЗВОД")                     # p31: new product
    _price(conn, ds, "DM ARTIKAL")                       # chain without silver: left out
    assert [r["raw_string"] for r in qc.p28_unlinked_prices(conn)["examples"]] == ["ПАСТРМКА"]
    assert [r["chain"] for r in qc.p29_wrong_price_link(conn)["examples"]] == ["kam"]
    assert {r["raw_string"] for r in qc.p30_silver_without_prices(conn)["examples"]} == {"БЕЗ ЦЕНА", "ЛОСОС СВЕЖ", "ПАСТРМКА"}
    waiting = qc.p31_waiting_for_silver(conn)
    assert waiting["count"] == 1 and waiting["examples"][0]["chain"] == "vero"
    assert unlinked and kam_salmon


# --- runner ----------------------------------------------------------------

def test_runner_skips_checks_on_empty_tables_and_never_writes(conn, seed):
    ch = seed.chain("vero")
    seed.silver(ch, "A", "(unbranded) A")
    conn.commit()
    conn.read_only = True
    results = qc.run_checks(conn)
    assert len(results) == 39
    assert results["b09_unused_brands"]["skipped"] == "no rows in brands"
    assert results["c01_category_tree"]["count"] is None
    assert results["s17_unbranded_names"]["count"] == 1
    assert not [k for k, r in results.items() if r.get("error")]


def test_report_files_and_deltas(tmp_path):
    def res(count, **kw):
        return {"group": "g", "title": "t", "count": count, "examples": [], **kw}

    yesterday = {"checks": {"a": res(5), "b": res(10), "c": res(3)}}
    (tmp_path / "quality_20260930.json").write_text(json.dumps(yesterday))
    (tmp_path / "quality_20261005.json").write_text(json.dumps({"checks": {"a": res(999)}}))  # later: ignored
    today = {"a": res(5), "b": res(22), "c": res(1), "d": res(None, error="boom"), "e": res(None, skipped="no rows")}
    json_path, md_path = qc.write_report(today, tmp_path, date(2026, 10, 1))
    assert json_path.name == "quality_20261001.json"
    assert json.loads(json_path.read_text())["checks"]["b"]["count"] == 22
    lines = [l for l in md_path.read_text().splitlines() if l.startswith("- ")]
    assert "Compared with 20260930." in md_path.read_text()
    assert lines[0].startswith("- **d** ERROR")
    assert lines[1] == "- **b** 22 (+12) — t"
    assert "- **a** 5 (=) — t" in lines
    assert "- **c** 1 (-2) — t" in lines
    assert any(l.startswith("- **e** skipped") for l in lines)


def test_g34_price_per_unit_outlier(conn, seed):
    vero = seed.chain("vero")
    cat = seed.category("Кафе")
    golds = {}
    for i in range(10):  # 100г coffees at about 100 ден: 1,000 ден/кг
        raw = f"КАФЕ {i} 100Г"
        golds[raw] = seed.gold(f"Кафе {i} 100г", [seed.silver(vero, raw)], category_id=cat, size_value=100,
                               size_unit="g", package_size=1)
    # a sachet stored as a 432г box: 10 ден for 432г is 23 ден/кг, 43x off
    wrong = seed.gold("Кафе Кесичка", [seed.silver(vero, "КАФЕ КЕСИЧКА")], category_id=cat, size_value=432,
                      size_unit="g", package_size=1)
    # another unit is never compared with grams
    seed.gold("Кафе Капсули", [seed.silver(vero, "КАФЕ КАПСУЛИ")], category_id=cat, size_value=10,
              size_unit="count", package_size=1)
    values = ", ".join(f"('vero', '{raw}', {95 + i})" for i, raw in enumerate(golds))
    conn.execute(f"""insert into raw_entries (chain_slug, raw_string, price) values {values},
        ('vero', 'КАФЕ КЕСИЧКА', 10), ('vero', 'КАФЕ КАПСУЛИ', 300)""")
    res = qc.g34_price_per_unit_outlier(conn)
    assert ids(res) == {wrong}
    assert res["examples"][0]["ratio"] > 40


def test_g35_g36_english_names(conn, seed):
    for i in range(8):
        seed.gold(f"Алпска Салама {i}", canonical_name_en=f"Alpine Salami {i}")
    word = seed.gold("Алпска Паштета", canonical_name_en="Alpska Pate")
    size = seed.gold("Кал Од Алги 500г", canonical_name_en="Algae Mud")
    seed.gold("Ладна Кал 500г", canonical_name_en=None)  # empty names are fill-english's
    assert ids(qc.g35_untranslated_english(conn)) == {word}
    assert ids(qc.g36_english_size(conn)) == {size}
