"""audit_gold_findings: the checks behind the nightly wrong-match and
duplicate findings (2026-12-04), each case from a real fix that day, and how
a finding moves between open / correct / fixed / gone."""
import datetime as dt

import audit_gold_findings as a


def L(chain, raw, **kw):
    return {"id": raw, "chain": chain, "raw": raw, **kw}


# ---------------------------------------------------------------- price

def test_chain_price_is_the_median_of_its_days():
    days = {"2026-12-01": {"tinex": 710.0}, "2026-12-02": {"dm_mk": 445.0},
            "2026-12-03": {"ramstore": 415.0, "dm_mk": 445.0}, "2026-12-04": {"ramstore": 9999.0}}
    assert a.chain_prices(days) == {"tinex": 710.0, "dm_mk": 445.0, "ramstore": (415.0 + 9999.0) / 2}


def test_price_outlier_one_chain_far_from_the_rest():
    ev = a.price_outliers({"amaro": 65.0, "ramstore": 130.0, "spar": 130.0, "vero": 130.0})
    assert ev["odd"] == ["amaro"] and ev["ratio"] == 2.0


def test_price_outlier_two_chains_far_apart_are_both_odd():
    assert a.price_outliers({"kam": 245.0, "vero": 499.0})["odd"] == ["kam", "vero"]


def test_per_sachet_and_per_carton_prices_are_unit_price():
    # Viola sells Ferozomal per sachet, the others the box of 30
    po = a.price_outliers({"viola": 22.0, "eurofarm": 588.0, "zegin": 560.0})
    assert a.unit_priced(po, ["FEROZOMAL kesicki x30 (x1)", "Ферозомал кесички x 30"]) == {"viola": 30}
    # Zegin's Tofita is the carton of 20
    po = a.price_outliers({"zegin": 600.0, "spar": 35.0, "vero": 33.0})
    assert a.unit_priced(po, ["TOFITA PORTOKAL 47g. bomboni /20", "BON.TOFITA PORTOKAL 47GR"]) == {"spar": 20, "vero": 20}
    # a gap no count explains, and sizes aren't counts
    po = a.price_outliers({"amaro": 65.0, "ramstore": 130.0, "spar": 130.0})
    assert a.unit_priced(po, ["Орео чаШка 145 мл", "ОРЕО СЛАДОЛЕД 145МЛ 2/1"]) is None


def test_sizes_times_packs_that_agree_are_one_size():
    def m(v, u, p):
        return {"size_value": v, "size_unit": u, "package_size": p}
    assert a.totals_agree([m(40, "g", 1), m(2, "g", 20), m(None, None, 1)])
    assert not a.totals_agree([m(40, "g", 1), m(2, "g", 10)])


def test_non_says_without():
    assert not a.word_conflicts([L("a", "ПАРОДОНТАКС НОН-ФЛУОР 75МЛ"), L("b", "ПАРОДОНТАКС БЕЗ ФЛУОР 75МЛ")])


def test_prices_in_line_are_no_finding():
    assert a.price_outliers({"a": 100.0, "b": 140.0, "c": 120.0}) is None
    assert a.price_outliers({"a": 100.0}) is None


# ---------------------------------------------------------------- words

def whats(listings, prices=None):
    return {c["what"] for c in a.word_conflicts(listings) + a.marker_conflicts(listings, prices or {})}


def test_vacuum_vs_loose_cheese():
    assert "vacuum-loose" in whats([L("ramstore", "КАШКАВАЛ ОСОГОВСКИ МЕШАН ВАКУМ"), L("kam", "ОСОГОВСКИ КАШКАВАЛ МЕШАН РЕФУС")])


def test_a_listing_naming_both_sides_conflicts_with_neither():
    assert "vacuum-loose" not in whats([L("a", "КАШКАВАЛ ВАКУМ/РЕФУС"), L("b", "КАШКАВАЛ ВАКУМ")])


def test_spread_kinds():
    assert "spread" in whats([L("spar", "PUTER MEGLE 200GR"), L("kam", "КАЈМАК МЕГЛЕ 200Г")])


def test_without_vs_with():
    assert "без seker" in whats([L("a", "ЧАЈ БЕЗ ШЕЌЕР 500МЛ"), L("b", "ЧАЈ СО ШЕЌЕР 500МЛ")])


def test_free_and_zero_say_without_too():
    assert not whats([L("a", "БАЛВИТЕН БЕЛ ЛЕБ БЕЗ ГЛУТЕН 250ГР"), L("b", "БАЛВИТЕН ГЛУТЕН ФРИ БЕЛ ЛЕБ 250ГР")])
    assert not whats([L("a", "РЕД БУЛ 250мл БЕЗ ШЕЌЕР"), L("b", "РЕД БУЛ ЗЕРО ШЕЌЕР 250МЛ")])


def test_bounty_chocolate_is_no_coconut_conflict():
    assert "coconut-cocoa" not in whats([L("a", "БАУНТИ СО КОКОС 57гр."), L("spar", "ЧOKOLADO BAUNTI 57GR")])
    assert "coconut-cocoa" in whats([L("a", "КИБЕЛА КОКОС 100Г"), L("b", "КИБЕЛА КАКАО 100Г")])


def test_spar_bracket_is_kje():
    assert a.tokens("LE]A ALЧE NERO 400GR") == ["leka", "alce", "nero", "400gr"]


def test_refill_counts_only_with_a_price_gap():
    ls = [L("tinex", "ВИЛЕДА МОЧО СУПЕР СО ЛЕНТИ И ДРЖАЧ"), L("dm_mk", "ВИЛЕДА МОЧО СУПЕР ЛЕНТИ СО ДРЖАЧ"),
          L("ramstore", "ВИЛЕДА МОЧО РЕЗЕРВНА РЕСА - СУПЕР")]
    assert "marker:refill" in whats(ls, {"tinex": 710.0, "dm_mk": 445.0, "ramstore": 415.0})
    assert "marker:refill" not in whats(ls, {"tinex": 430.0, "dm_mk": 445.0, "ramstore": 415.0})
    assert "marker:refill" not in whats(ls)


def test_odd_listing_lacks_a_shared_word_and_is_priced_apart():
    ls = [L("vero", "ЈОГУРТ ГРЕКОС ГРЧКИ БАНАНА КИКИРИКИ 150ГР"), L("ramstore", "ГРЕКОС ПРОТЕИН ЈОГУРТ БАНАНА И КИКИРИКИ 150ГР"),
          L("zurmarket", "ГРЕКОС ГРЧКИ ТИП ЈОГ.БАНАНА+КИКИР.150ГР"), L("montenegro", "ЈОГУРТ ПРОТЕИН 1.5%ММ 150ГР. ГРЕКОС")]
    prices = {"zurmarket": 51.0, "ramstore": 52.0, "vero": 48.0, "montenegro": 39.0}
    odd = a.odd_listings(ls, prices)
    assert [o["chain"] for o in odd] == ["montenegro"] and "banan" in odd[0]["lacks"]
    assert not a.odd_listings(ls, {**prices, "montenegro": 47.0})


# ---------------------------------------------------------------- categories

def test_category_split_department_beats_category():
    ev, strength = a.category_split([L("a", "x", dept="Food", cat="Legumes"), L("b", "y", dept="Drinks", cat="Juice")])
    assert ev["level"] == "department" and strength == 1.0
    ev, strength = a.category_split([L("a", "x", dept="Food", cat="Legumes"), L("b", "y", dept="Food", cat="Canned tomatoes")])
    assert ev["level"] == "category" and strength == 0.6
    assert a.category_split([L("a", "x", dept="Food", cat="Legumes"), L("b", "y", dept="Food", cat="Legumes")]) is None


# ---------------------------------------------------------------- duplicates

def P(name, chains, size=("1.0", "kg", 1), status="released"):
    return {"name": name, "chains": set(chains), "size": size, "size_text": "1 kg", "status": status}


def test_same_name_strengths():
    products = {"1": P("Браво Класик 100г", ["tinex"]), "2": P("браво  класик 100г", ["montenegro"]),
                "3": P("Чешел", ["viola"], None), "4": P("Чешел", ["viola"], None)}
    got = {(x, y): s for x, y, _, s in a.same_name_pairs(products, set())}
    assert got[("1", "2")] == 2.0     # same size, no chain in common: one product twice
    assert got[("3", "4")] == 0.3     # both only at viola: two of its products to tell apart
    assert not a.same_name_pairs(products, {frozenset(("1", "2")), frozenset(("3", "4"))})


def test_names_that_name_different_things():
    assert a.names_differ("Метла Без Рачка", "Метла Со Рачка")
    assert a.names_differ("ХЕЛ Енергетски Пијалок Зеро 250мл", "ХЕЛ Енергетски Пијалок 250мл")
    assert not a.names_differ("РОЈАЛ ФЕМИЛИ Moki Ванила Крем 120гр", "РОЈАЛ ФЕМИЛИ Мочи Ванила Крем 120гр")


def test_fingerprint_ignores_listing_order_but_not_product_order():
    assert a.fingerprint(["b", "a"]) == a.fingerprint(["a", "b"])
    assert a.fingerprint(["a"], ["b"]) != a.fingerprint(["b"], ["a"])


# ---------------------------------------------------------------- lifecycle (DB)

def test_finding_lifecycle(conn):
    day1, day2, day3 = dt.date(2026, 12, 1), dt.date(2026, 12, 2), dt.date(2026, 12, 3)
    g = "00000000-0000-0000-0000-0000000000a1"
    listings = {g: [{"id": "s1"}, {"id": "s2"}]}
    f = {"kind": "price_outlier", "gid": g, "other": None, "fingerprint": a.fingerprint(["s1", "s2"]),
         "evidence": {"ratio": 2}, "score": 3.0}
    status = lambda: conn.execute("select status from gold_audit_findings").fetchone()[0]
    assert a.write(conn, day1, [f], listings)["new"] == 1
    assert a.write(conn, day2, [f], listings)["still open"] == 1
    # not found on the same listings: the condition went away
    assert a.write(conn, day3, [], listings)["gone"] == 1 and status() == "gone"
    # back again: reopened
    a.write(conn, day3 + dt.timedelta(1), [f], listings)
    assert status() == "open"
    # a person marks it correct: it stays correct while the listings are the same
    conn.execute("update gold_audit_findings set status = 'correct'")
    a.write(conn, day3 + dt.timedelta(2), [f], listings)
    assert status() == "correct"
    # an open finding whose listings changed closes as fixed
    conn.execute("update gold_audit_findings set status = 'open'")
    assert a.write(conn, day3 + dt.timedelta(3), [], {g: [{"id": "s1"}]})["fixed"] == 1
    assert conn.execute("select count(*) from gold_audit_findings").fetchone()[0] == 1


def test_second_run_on_the_same_day_closes_what_it_no_longer_finds(conn):
    # a hand re-run after a merge used to leave the first run's rows open,
    # since only rows last seen on an earlier day were closed
    day = dt.date(2026, 12, 4)
    g = "00000000-0000-0000-0000-0000000000a2"
    f = {"kind": "same_name", "gid": g, "other": None, "fingerprint": a.fingerprint(["s1", "s2"]),
         "evidence": {}, "score": 6.0}
    a.write(conn, day, [f], {g: [{"id": "s1"}, {"id": "s2"}]})
    assert a.write(conn, day, [], {g: [{"id": "s1"}, {"id": "s2"}, {"id": "s3"}]})["fixed"] == 1
    assert conn.execute("select status from gold_audit_findings").fetchone()[0] == "fixed"


def _split(dups=0, naming=(3, 2)):
    pairs = [{"score": 90.0, "a_gold": f"g{i}a", "a": f"A {i}", "b_gold": f"g{i}b", "b": f"B {i}"} for i in range(dups)]
    return {"a": {"id": "brand-b", "name": "Рошен", "naming_b": naming[0], "examples": ["РОШЕН ЛОВИТА 150Г"]},
            "b": {"id": "brand-a", "name": "Ловита", "naming_a": naming[1], "examples": ["ЛОВИТА РОШЕН 127Г"]},
            "gold_pairs": pairs}


def test_line_split_with_a_duplicate_pair_reaches_the_queue_and_carries_it():
    [f] = a.line_split_findings([_split(dups=2)])
    assert f["kind"] == "line_split" and f["score"] >= a.LINE_SPLIT_DUP_SCORE
    assert (f["gid"], f["other"]) == ("g0a", "g0b")  # the top pair, lower id first
    assert f["evidence"]["duplicates"] == 2


def test_line_split_without_duplicates_stays_under_the_queue_floor():
    [f] = a.line_split_findings([_split(dups=0, naming=(400, 300))])
    assert f["score"] < a.LINE_SPLIT_DUP_SCORE and f["gid"] is None and f["other"] is None


def test_line_split_fingerprint_ignores_more_mentions_but_not_a_new_duplicate():
    base = a.line_split_findings([_split(dups=1)])[0]["fingerprint"]
    assert a.line_split_findings([_split(dups=1, naming=(9, 9))])[0]["fingerprint"] == base
    assert a.line_split_findings([_split(dups=2)])[0]["fingerprint"] != base
