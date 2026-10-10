"""Brand-line rule (neither side names the other's brand) in _fits_existing()/compatible_groups(), the variant rule
through apply_gold_merge(), and `recheck-merges`. Synthetic rows in a
throwaway schema (see conftest)."""

import pytest

import build_gold_products as bgp
from build_gold_products import SilverItem, apply_gold_merge, compatible_groups, rejected_pair, recheck_merges


@pytest.fixture
def w(conn, seed):
    # the drizzle migrations don't create these (known drift from the real database)
    conn.execute("""create table if not exists gold_merge_candidates (
        id uuid primary key default gen_random_uuid(), source text not null, status text not null,
        keeper_gold_product_id uuid)""")
    conn.execute("""create table if not exists gold_merge_candidate_members (
        id uuid primary key default gen_random_uuid(), merge_candidate_id uuid not null, gold_product_id uuid not null)""")
    # public.quality_reviews exists from the migrations; keep the test schema's view of it empty
    conn.execute("create table quality_reviews (like public.quality_reviews including all)")

    class W:
        c = conn
        s = seed
        chains = {n: seed.chain(n) for n in ("kam", "vero", "ramstore", "spar")}
        mk = seed.manufacturer("Нестле")
        maker = seed.brand("Нестле", "Nestle", manufacturer_id=mk)
        line_a = seed.brand("Лајф", "Life", manufacturer_id=mk)
        line_b = seed.brand("Фемили", "Family", manufacturer_id=mk)
        other = seed.brand("Друг", "Other")

        def gold(self, chain, raw, brand, **cols):
            cols = {"unit_type": "volume", "size_value": 1000, "size_unit": "ml", "package_size": 1, **cols}
            sid = seed.silver(self.chains[chain], raw, brand_id=brand, **cols)
            return seed.gold(raw, [sid], brand_id=brand, **cols)

        def item(self, chain, raw, brand):
            return SilverItem(id=raw, chain_id=self.chains[chain], raw_string=raw, category_id="", unit_type="volume",
                              size_value=1000, size_unit="ml", package_size=1, brand_id=brand, brand_raw=None, sale_type="")

        def merged(self, keep, other):
            return apply_gold_merge(conn, keep, [other]) == 1

    bgp.load_brand_families(conn)
    return W()


def test_brand_names_include_aliases(w):
    w.s.alias(w.line_a, "LAJF PREMIUM")
    bgp.load_brand_families(w.c)
    assert set(bgp._BRAND_NAMES[w.line_a]) == {"Лајф", "Life", "LAJF PREMIUM"}
    assert bgp._BRAND_NAMES[w.other] == ("Друг", "Other")


def test_maker_filed_listing_naming_the_line_merges(w):
    a = w.gold("kam", "НЕКТАР ЛАЈФ 1Л", w.maker)
    b = w.gold("vero", "НЕКТАР ЛАЈФ 1Л", w.line_a)
    assert w.merged(a, b)


def test_maker_level_flag_from_manufacturer_name(w):
    assert w.maker in bgp._MAKER_LEVEL
    assert w.line_a not in bgp._MAKER_LEVEL and w.other not in bgp._MAKER_LEVEL


def test_maker_level_brand_never_conflicts_with_a_line(w):
    a = w.gold("kam", "НЕКТАР 1Л", w.maker)
    b = w.gold("vero", "НЕКТАР 1Л", w.line_a)
    assert w.merged(a, b)


def test_one_side_naming_the_other_brand_is_enough(w):
    a = w.gold("kam", "НЕКТАР ФЕМИЛИ ЛАЈФ 1Л", w.line_b)
    b = w.gold("vero", "НЕКТАР 1Л", w.line_a)
    assert w.merged(a, b)


def test_brand_alias_counts_as_a_mention(w):
    w.s.alias(w.line_a, "LAJF PREMIUM")
    bgp.load_brand_families(w.c)
    a = w.gold("kam", "NEKTAR LAJF PREMIUM 1L", w.line_b)
    b = w.gold("vero", "НЕКТАР 1Л", w.line_a)
    assert w.merged(a, b)


def test_line_and_line_in_one_family_refused(w):
    a = w.gold("kam", "НЕКТАР 1Л", w.line_a)
    b = w.gold("vero", "НЕКТАР 1Л", w.line_b)
    assert not w.merged(a, b)
    assert w.c.execute("select count(*) from gold_products where id = %s", (b,)).fetchone()[0] == 1


def test_different_families_still_refused(w):
    a = w.gold("kam", "НЕКТАР 1Л", w.line_a)
    b = w.gold("vero", "НЕКТАР 1Л", w.other)
    assert not w.merged(a, b)


def test_unbranded_side_unchanged(w):
    a = w.gold("kam", "НЕКТАР 1Л", w.line_a)
    b = w.gold("vero", "НЕКТАР 1Л", None)
    assert w.merged(a, b)


def test_milk_animal_and_percent_refuse_a_merge(w):
    a = w.gold("kam", "СИРЕЊЕ ОВЧО 400ГР", None, size_value=400, size_unit="g", unit_type="weight")
    b = w.gold("vero", "СИРЕЊЕ КРАВЈО 400ГР", None, size_value=400, size_unit="g", unit_type="weight")
    assert not w.merged(a, b)
    c = w.gold("kam", "СОК ПОРТОКАЛ 50% 1Л", None)
    d = w.gold("vero", "СОК ПОРТОКАЛ 100% 1Л", None)
    assert not w.merged(c, d)


def test_variant_words_refuse_a_merge_without_brands(w):
    a = w.gold("kam", "ГРАШОК ПОСЕН 400ГР", None, size_value=400, size_unit="g", unit_type="weight")
    b = w.gold("vero", "ГРАВ ПОСЕН 400ГР", None, size_value=400, size_unit="g", unit_type="weight")
    assert not w.merged(a, b)


def test_compatible_groups_splits_lines_and_variants(w):
    items = [w.item("kam", "НЕКТАР ЛАЈФ 1Л", w.line_a), w.item("ramstore", "НЕКТАР ЛАЈФ ПРЕМИУМ 1Л", w.line_a),
             w.item("vero", "НЕКТАР ФЕМИЛИ 1Л", w.line_b), w.item("spar", "NEKTAR LAJF 1L", w.maker)]
    groups = compatible_groups(items)
    assert [sorted(i.chain_id for i in g) for g in groups] == [
        sorted([w.chains["kam"], w.chains["ramstore"], w.chains["spar"]]), [w.chains["vero"]]]


def _seed_bad(w, tag=""):
    """kam+spar+vero one gold product; vero is the Family line."""
    s = w.s
    mem = [s.silver(w.chains["kam"], "НЕКТАР ЛАЈФ 1Л" + tag, brand_id=w.line_a, unit_type="volume", size_value=1000, package_size=1),
           s.silver(w.chains["spar"], "SOK NEKTAR LAJF 1L" + tag, brand_id=w.line_a, unit_type="volume", size_value=1000, package_size=1),
           s.silver(w.chains["vero"], "НЕКТАР ФЕМИЛИ 1Л" + tag, brand_id=w.line_b, unit_type="volume", size_value=1000, package_size=1)]
    return s.gold("Нектар", mem, unit_type="volume", size_value=1000, package_size=1), mem


def test_recheck_dry_run_changes_nothing(w):
    gold, _ = _seed_bad(w)
    log = recheck_merges(w.c, apply=False)
    assert [e["gold_product_id"] for e in log] == [gold]
    assert w.c.execute("select count(*) from gold_products").fetchone()[0] == 1


def test_recheck_apply_splits_and_records_rejected_pair(w):
    gold, mem = _seed_bad(w)
    log = recheck_merges(w.c, apply=True)
    new_id = log[0]["split"][0]["new_gold_product_id"]
    assert new_id and new_id != gold
    link = lambda sid: w.c.execute("select gold_product_id::text from silver_products_gold_product where silver_product_id = %s", (sid,)).fetchone()[0]
    assert (link(mem[0]), link(mem[1]), link(mem[2])) == (gold, gold, new_id)
    assert rejected_pair(w.c, gold, new_id)
    assert recheck_merges(w.c, apply=True) == []  # nothing left to split


def test_recheck_skips_what_a_person_approved(w):
    gold, _ = _seed_bad(w)
    w.c.execute("insert into gold_merge_candidates (source, status, keeper_gold_product_id) values ('manual', 'approved', %s)", (gold,))
    assert recheck_merges(w.c, apply=True) == []
    gold2, _ = _seed_bad(w, " 2")
    w.c.execute("insert into quality_reviews (layer, product_id, verdict) values ('gold', %s, 'ok')", (gold2,))
    assert [e["gold_product_id"] for e in recheck_merges(w.c, apply=False)] == []


def test_store_brand_never_shares_gold_with_another_chain(w):
    # 2026-10-10: Spar's DE LUKS banichki had joined Ramstore's own "ДЕ ЛУКС"
    deluks = w.s.brand("Делукс", "Deluks", private_label_chain_id=w.chains["spar"])
    bgp.load_brand_families(w.c)
    a = w.gold("spar", "BANIЧKI SO PRAZ DE LUKS", deluks)
    b = w.gold("ramstore", "ДЕ ЛУКС БАНИЧКА СО ПРАЗ", None)
    assert not w.merged(a, b)
    items = [w.item("spar", "BANIЧKI SO PRAZ DE LUKS", deluks), w.item("ramstore", "ДЕ ЛУКС БАНИЧКА СО ПРАЗ", None)]
    assert sorted(len(g) for g in compatible_groups(items)) == [1, 1]


def test_store_brand_cleared_from_other_chains(w):
    # "VITA" is KAM's Вита and also Spar's "JUNIOR VITA" crayons
    vita = w.s.brand("Вита", "Vita", private_label_chain_id=w.chains["kam"])
    kam = w.s.silver(w.chains["kam"], "ПРОСО ВИТА 400 ГР", brand_id=vita)
    spar = w.s.silver(w.chains["spar"], "DRVENI BOICI JUNIOR VITA", brand_id=vita)
    assert bgp.drop_foreign_store_brands(w.c) == 1
    brands = dict(w.c.execute("select id::text, brand_id::text from silver_products where id = any(%s::uuid[])", ([kam, spar],)).fetchall())
    assert brands == {kam: vita, spar: None}
