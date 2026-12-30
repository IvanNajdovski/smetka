"""multi-chain-merge: merges gold products whose chain sets don't overlap.
A fake LLM caller stands in for the provider; no network."""

import contextlib
import json

import pytest

import build_gold_products as bgp
import db
from build_gold_products import (
    apply_gold_merge,
    apply_multi_chain_merge, build_multi_merge_prompt, gold_products_with_chains,
    multi_chain_groups, multi_chain_merge,
)

BRILIJANT = "ОЛО БРИЛИЈАНТ 1Л"


class World:
    """One in-scope category, one brand, four chains."""

    def __init__(self, conn, seed):
        self.conn, self.seed = conn, seed
        self.oos = seed.out_of_scope_departments()  # the scope filter raises without them
        self.cat = seed.category("Масло")
        self.brand = seed.brand("Брилијант", "Brilijant")
        self.chain = {s: seed.chain(s) for s in ("kam", "vero", "ramstore", "spar")}
        # the drizzle migrations don't create these (a documented drift from the
        # real database), and apply_gold_merge()'s rejected_pair() reads them
        conn.execute("""create table if not exists gold_merge_candidates (
            id uuid primary key default gen_random_uuid(), source text not null, status text not null,
            reasoning text)""")
        conn.execute("alter table gold_merge_candidates add column if not exists reasoning text")
        conn.execute("""create table if not exists gold_merge_candidate_members (
            id uuid primary key default gen_random_uuid(), merge_candidate_id uuid not null, gold_product_id uuid not null)""")
        bgp.load_brand_families(conn)
        bgp.load_departments(conn)

    def product(self, chains: dict[str, str], name="Масло", **cols):
        """chains: slug -> raw string. Returns the gold product id."""
        defaults = dict(category_id=self.cat, brand_id=self.brand, unit_type="volume", size_value=1000,
                        size_unit="ml", package_size=1)
        defaults.update(cols)
        silvers = [self.seed.silver(self.chain[c], raw, **{k: v for k, v in defaults.items()})
                   for c, raw in chains.items()]
        gold_cols = {k: defaults[k] for k in ("category_id", "brand_id", "unit_type", "size_value", "package_size")}
        return self.seed.gold(name, silvers, **gold_cols)

    def members(self, gid):
        return self.conn.execute("select count(*) from silver_products_gold_product where gold_product_id = %s", (gid,)).fetchone()[0]

    def exists(self, gid):
        return self.conn.execute("select count(*) from gold_products where id = %s", (gid,)).fetchone()[0] == 1


@pytest.fixture
def world(conn, seed):
    return World(conn, seed)


def test_two_partial_groups_merge_into_four_chain_product(conn, world):
    a = world.product({"kam": BRILIJANT, "spar": "BRILIJANT OLO 1L"})
    b = world.product({"vero": "ОЛО БРИЛИЈАНТ 1 Л", "ramstore": "BRILIJANT OLO 1 L"})
    rows = gold_products_with_chains(conn)
    assert {r[0]: r[8] for r in rows} == {a: frozenset({world.chain["kam"], world.chain["spar"]}),
                                          b: frozenset({world.chain["vero"], world.chain["ramstore"]})}
    groups = multi_chain_groups(rows)
    assert [sorted(r[0] for r in g) for g in groups] == [sorted([a, b])]

    log = []
    assert apply_multi_chain_merge(conn, a, [b], log) == 1
    assert not world.exists(b) and world.members(a) == 4
    assert len(bgp._gold_chains(conn, a)) == 4
    assert log[0]["keep_id"] == a and len(log[0]["after"]) == 4 and b in log[0]["before"]


def test_single_chain_product_joins_a_larger_group_and_biggest_is_kept(conn, world):
    big = world.product({"vero": BRILIJANT, "ramstore": BRILIJANT})
    small = world.product({"kam": BRILIJANT})
    conn.execute("update gold_products set status = 'released' where id = %s", (small,))
    item = dict(id=small, name=BRILIJANT, qty=2, checked=True, addedAt=1)
    conn.execute("insert into shopping_lists(user_id, name, items) values (gen_random_uuid(), 'test', %s)",
                 (json.dumps([item]),))
    # the model named the single-chain product as keeper; the 2-chain one still wins
    assert apply_multi_chain_merge(conn, small, [big]) == 1
    assert world.exists(big) and not world.exists(small) and world.members(big) == 3
    saved = conn.execute("select items from shopping_lists").fetchone()[0]
    assert [line["id"] for line in saved] == [big]
    assert saved[0]["checked"] and saved[0]["qty"] == 2


def test_overlapping_chain_sets_are_never_grouped_or_sent(conn, world):
    world.product({"kam": BRILIJANT, "vero": BRILIJANT})
    world.product({"kam": "ОЛО БРИЛИЈАНТ 1Л ПЕТ", "spar": "BRILIJANT"})
    assert multi_chain_groups(gold_products_with_chains(conn)) == []


def test_overlapping_member_is_pruned_but_disjoint_pair_stays(conn, world):
    a = world.product({"kam": BRILIJANT})
    b = world.product({"kam": "ОЛО БРИЛИЈАНТ 1Л ПЕТ"})   # overlaps a, partner of c
    c = world.product({"vero": BRILIJANT})
    ids = [r[0] for g in multi_chain_groups(gold_products_with_chains(conn)) for r in g]
    assert sorted(ids) == sorted([a, b, c])
    # applying a model answer that groups all three must not put a and b together
    assert apply_multi_chain_merge(conn, a, [b, c]) == 1
    assert world.exists(b) and not world.exists(c) and world.members(a) == 2


def test_variants_with_same_brand_and_size_stay_apart(conn, world):
    gliss = "ШАМПОН ГЛИС ОИЛ НУТРИТИВ 400МЛ"
    a = world.product({"kam": gliss, "vero": gliss}, size_value=400)
    b = world.product({"kam": "ШАМПОН ГЛИС ОЛЕО КЕРАТИН 400МЛ", "ramstore": "ШАМПОН ГЛИС ОЛЕО КЕРАТИН 400МЛ"}, size_value=400)
    # the fake model merges them anyway. Both chains overlap, so the wrapper never passes b on...
    assert apply_multi_chain_merge(conn, a, [b]) == 0
    # ...and the underlying guard refuses on its own: kam lists a different variant
    assert apply_gold_merge(conn, a, [b]) == 0
    assert world.exists(a) and world.exists(b) and world.members(a) == 2 and world.members(b) == 2


def test_same_listing_in_another_chain_is_not_a_variant(conn, world):
    a = world.product({"kam": "ШАМПОН ГЛИС 400МЛ (АКЦИЈА)"}, size_value=400)
    b = world.product({"vero": "ШАМПОН ГЛИС 400МЛ"}, size_value=400)
    assert apply_multi_chain_merge(conn, a, [b]) == 1


def test_different_brand_family_is_never_blocked_together_and_guard_refuses(conn, world):
    other = world.seed.brand("Друг", "Other")
    a = world.product({"kam": BRILIJANT})
    b = world.product({"vero": BRILIJANT}, brand_id=other)
    assert multi_chain_groups(gold_products_with_chains(conn)) == []
    assert apply_multi_chain_merge(conn, a, [b]) == 0 and world.exists(b)


def test_same_manufacturer_brands_share_a_block(conn, world):
    maker = world.seed.manufacturer("Макер")
    line = world.seed.brand("Линија", "Line", manufacturer_id=maker)
    parent = world.seed.brand("Брилијант 2", "Brilijant2", manufacturer_id=maker)
    a = world.product({"kam": BRILIJANT}, brand_id=line)
    b = world.product({"vero": BRILIJANT}, brand_id=parent)
    bgp.load_brand_families(conn)
    assert len(multi_chain_groups(gold_products_with_chains(conn))) == 1


def test_rejected_pair_is_refused(conn, world):
    from test_gold_merge_rejected import _reject  # tables already created by World
    a = world.product({"kam": BRILIJANT})
    b = world.product({"vero": BRILIJANT})
    _reject(conn, a, b)
    assert apply_multi_chain_merge(conn, a, [b]) == 0
    assert world.exists(a) and world.exists(b)


def test_out_of_scope_never_candidates_and_brandless_kept_apart(conn, world):
    oos = world.oos
    a = world.product({"kam": BRILIJANT})
    b = world.product({"vero": BRILIJANT})
    # same everything, but filed under an out-of-scope department
    world.product({"kam": "МАИЦА"}, category_id=next(iter(oos.values())))
    world.product({"vero": "МАИЦА"}, category_id=next(iter(oos.values())))
    # same category and size, no resolved brand
    c = world.product({"kam": "ОЛО БЕЗ БРЕНД"}, brand_id=None)
    d = world.product({"vero": "ОЛО БЕЗ БРЕНД"}, brand_id=None)
    rows = gold_products_with_chains(conn)
    assert len(rows) == 4  # out-of-scope pair dropped
    groups = multi_chain_groups(rows)
    # brandless products get their own block (since 2026-10-09), never mixed with branded ones
    assert sorted(sorted(r[0] for r in g) for g in groups) == sorted([sorted([a, b]), sorted([c, d])])


def test_prompt_shows_every_listing_with_its_chain(conn, world):
    world.product({"kam": BRILIJANT, "spar": "BRILIJANT OLO 1L"})
    world.product({"vero": "ОЛО БРИЛИЈАНТ 1 Л"})
    prompt = build_multi_merge_prompt(pack := bgp.pack_merge_groups(multi_chain_groups(gold_products_with_chains(conn)))[0])
    assert "SECTION 1:" in prompt and "chains=2" in prompt and "chains=1" in prompt
    for chain, raw in (("kam", BRILIJANT), ("spar", "BRILIJANT OLO 1L"), ("vero", "ОЛО БРИЛИЈАНТ 1 Л")):
        assert f"[{chain}] {raw!r}" in prompt


# ------------------------------------------------------------- end to end


@pytest.fixture
def run(conn, monkeypatch, tmp_path):
    @contextlib.contextmanager
    def fake_connect(*a, **k):
        yield conn
    monkeypatch.setattr(db, "connect", fake_connect)
    monkeypatch.setattr(bgp, "MULTI_MERGE_LOG_DIR", tmp_path)
    monkeypatch.setattr(bgp, "CHECKED_SECTIONS_DIR", tmp_path / "checked")

    def go(answers, **kw):
        calls = []

        def caller(prompt, system):
            calls.append((prompt, system))
            r = answers(len(calls), prompt)
            if isinstance(r, Exception):
                raise r
            return json.dumps({"merges": r})

        monkeypatch.setitem(bgp._LOCAL_PROVIDERS, "fake", caller)
        multi_chain_merge("fake", **kw)
        return calls
    go.logs = lambda: sorted(tmp_path.glob("multi_chain_merge_*.json"))
    return go


def test_end_to_end_merges_and_writes_log(conn, world, run):
    a = world.product({"kam": BRILIJANT, "spar": "BRILIJANT OLO 1L"})
    b = world.product({"vero": "ОЛО БРИЛИЈАНТ 1 Л", "ramstore": "BRILIJANT OLO 1 L"})
    calls = run(lambda n, p: [{"keep_id": b, "merge_ids": [a, "not-an-id"]}])
    assert len(calls) == 1 and "IMPORTANT" in calls[0][1]
    assert world.members(a) + world.members(b) == 4 and world.exists(a) != world.exists(b)
    (log,) = run.logs()
    entry = json.loads(log.read_text())[0]
    assert len(entry["after"]) == 4 and len(entry["before"]) == 2


def test_dry_run_makes_no_calls(conn, world, run):
    world.product({"kam": BRILIJANT})
    world.product({"vero": BRILIJANT})
    assert run(lambda n, p: pytest.fail("called"), dry_run=True) == []
    assert run.logs() == []


def test_like_and_limit(conn, world, run):
    world.product({"kam": BRILIJANT}, name="Масло А")
    world.product({"vero": BRILIJANT}, name="Масло А")
    assert run(lambda n, p: [], like="нема-такво") == []
    assert run(lambda n, p: [], limit=0) == []
    assert len(run(lambda n, p: [], like="Масло")) == 1


def test_stops_after_two_consecutive_429s(conn, world, run):
    # four size groups, packed two products per request -> four requests
    for i, size in enumerate((100, 200, 300, 400)):
        world.product({"kam": f"{BRILIJANT} {size}"}, name="Масло", size_value=size)
        world.product({"vero": f"{BRILIJANT} {size}"}, name="Масло", size_value=size)
    import functools
    orig = bgp.pack_merge_groups
    bgp.pack_merge_groups = functools.partial(orig, max_items=2)
    try:
        calls = run(lambda n, p: RuntimeError("429 Too Many Requests"))
    finally:
        bgp.pack_merge_groups = orig
    assert len(calls) == 2


def test_answered_sections_are_skipped_until_they_change(conn, world, run):
    # the daily job used to re-ask the same first ~430 requests every day
    world.product({"kam": BRILIJANT})
    world.product({"vero": BRILIJANT})
    assert len(run(lambda n, p: RuntimeError("503"))) == 1  # a failed request isn't recorded
    assert len(run(lambda n, p: [])) == 1
    assert run(lambda n, p: pytest.fail("re-asked an unchanged section")) == []
    assert len(run(lambda n, p: [], recheck=True)) == 1
    world.product({"ramstore": BRILIJANT})  # the section changes, so it's asked again
    assert len(run(lambda n, p: [])) == 1


def test_sibling_subcategories_are_grouped_by_department(conn, seed, world):
    # Elephant crackers, 2026-10-09: Zito filed them under "Барови, галети,
    # чипс", Spar under "Останати грицки" — both in "Снек производи"
    snacks = seed.category("Снек производи")
    bars = seed.category("Барови, галети, чипс", parent_id=snacks)
    other = seed.category("Останати грицки", parent_id=snacks)
    drinks = seed.category("Пијалоци")
    juice = seed.category("Сокови", parent_id=drinks)
    a = world.product({"kam": "КРЕКЕР ЕЛЕФАНТ 80гр"}, category_id=bars)
    b = world.product({"spar": "GRICKI ELEFANT 80GR"}, category_id=other)
    world.product({"vero": "ЕЛЕФАНТ 80Г"}, category_id=juice)  # another department: never with a/b
    bgp.load_departments(conn)
    groups = multi_chain_groups(gold_products_with_chains(conn))
    assert [sorted(r[0] for r in g) for g in groups] == [sorted([a, b])]


def test_merge_across_subcategories_keeps_the_majority_category(conn, seed, world):
    snacks = seed.category("Снек производи")
    bars = seed.category("Барови, галети, чипс", parent_id=snacks)
    other = seed.category("Останати грицки", parent_id=snacks)
    keep = world.product({"ramstore": "ЕЛЕФАНТ КРЕКЕР 80Г", "spar": "GRICKI ELEFANT 80GR"}, category_id=other)
    new = world.product({"kam": "КРЕКЕР ЕЛЕФАНТ 80гр"}, category_id=bars)
    bgp.load_departments(conn)  # the merge guard compares departments
    assert apply_multi_chain_merge(conn, keep, [new]) == 1
    got = conn.execute("select category_id::text from gold_products where id = %s", (keep,)).fetchone()[0]
    assert got == other  # 2 members vs 1; before, mixed members left the category NULL


@pytest.mark.parametrize("members, current, expected", [
    (["a", "a", "b"], "b", "a"),     # majority wins over the current category
    (["a", "b"], "b", "b"),          # tie: keep the current one
    (["b", "a"], None, "a"),         # tie, no current: smallest id
    ([None, "a"], None, "a"),        # members without a category don't count
    ([None, None], "a", None),
])
def test_majority_category(members, current, expected):
    assert bgp.majority_category(members, current) == expected


def test_unbranded_multi_chain_product_meets_another_chain(conn, seed, world):
    # Gala apples, 2026-10-09: KAM+Vero's gold product never met Spar's
    # (cross-chain only takes single-chain products, multi-chain needed a brand)
    apples = seed.category("Јаболка")
    kw = dict(category_id=apples, brand_id=None, unit_type="weight", size_value=1000)
    a = world.product({"kam": "ЈАБОЛКО ГАЛА КГ", "vero": "ЈАБОЛКА ГАЛА КГ"}, **kw)
    b = world.product({"spar": "JABOLKA GALA KG"}, **kw)
    world.product({"ramstore": "ЈАБОЛКА ГАЛА КГ"}, category_id=apples, unit_type="weight", size_value=1000)  # branded: other block
    bgp.load_departments(conn)
    groups = multi_chain_groups(gold_products_with_chains(conn))
    assert [sorted(r[0] for r in g) for g in groups] == [sorted([a, b])]


def test_unbranded_products_are_blocked_by_subcategory_not_department(conn, seed, world):
    fruit = seed.category("Овошје и зеленчук")
    apples = seed.category("Јаболка", parent_id=fruit)
    pears = seed.category("Круши", parent_id=fruit)
    world.product({"kam": "ЈАБОЛКО КГ"}, category_id=apples, brand_id=None, unit_type="weight", size_value=1000)
    world.product({"spar": "KRUSI KG"}, category_id=pears, brand_id=None, unit_type="weight", size_value=1000)
    bgp.load_departments(conn)
    assert multi_chain_groups(gold_products_with_chains(conn)) == []


def test_sizeless_unbranded_counts_as_one_kg(conn, seed, world):
    # KAM writes loose produce with no unit ("ЈАБОЛКО ГАЛА", 39 ден/kg),
    # Ramstore "ЈАБОЛКА ГАЛА 1КГ (Р)": the same goods
    apples = seed.category("Јаболка")
    kam = world.product({"kam": "ЈАБОЛКО ГАЛА"}, category_id=apples, brand_id=None,
                        unit_type=None, size_value=None, size_unit=None)
    ram = world.product({"ramstore": "ЈАБОЛКА ГАЛА 1КГ (Р)"}, category_id=apples, brand_id=None,
                        unit_type="weight", size_value=1000, size_unit="g")
    bgp.load_departments(conn)
    groups = multi_chain_groups(gold_products_with_chains(conn))
    assert [sorted(r[0] for r in g) for g in groups] == [sorted([kam, ram])]
    assert apply_multi_chain_merge(conn, ram, [kam]) == 1  # the size guard agrees


def test_sizeless_branded_product_is_not_one_kg(conn, world):
    sizeless = world.product({"kam": "ОЛО БРИЛИЈАНТ"}, unit_type=None, size_value=None, size_unit=None)
    one_kg = world.product({"vero": "ОЛО БРИЛИЈАНТ 1КГ"}, unit_type="weight", size_value=1000, size_unit="g")
    assert multi_chain_groups(gold_products_with_chains(conn)) == []
    assert apply_multi_chain_merge(conn, one_kg, [sizeless]) == 0


def _english(conn, gid, kam=None, vero=None):
    for slug, en in (("kam", kam), ("vero", vero)):
        if en is not None:
            text, conf, review = en
            conn.execute("""update silver_products s set canonical_name_en = %s, canonical_name_en_confidence = %s,
                            canonical_name_en_review = %s from silver_products_gold_product m, chains c
                            where m.silver_product_id = s.id and m.gold_product_id = %s and c.id = s.chain_id and c.slug = %s""",
                         (text, conf, review, gid, slug))


def gold_en(conn, gid):
    return conn.execute("select canonical_name_en from gold_products where id = %s", (gid,)).fetchone()[0]


def test_fill_gold_english_takes_the_best_unflagged_member(conn, world):
    # splits and sync's fallback created 2,872 gold products with no English (2026-10-12)
    gid = world.product({"kam": BRILIJANT, "vero": "ОЛО БРИЛИЈАНТ 1 Л"})
    _english(conn, gid, kam=("brilijant oil 1l", 0.6, None), vero=("Brilijant sunflower oil 1l", 0.95, None))
    bgp.fill_gold_english(conn, [gid])
    assert gold_en(conn, gid) == "BRILIJANT Sunflower Oil 1l"


def test_fill_gold_english_leaves_flagged_and_bad_sizes_for_a_person(conn, world):
    flagged = world.product({"kam": BRILIJANT})
    _english(conn, flagged, kam=("Brilijant oil 1l", 0.4, "second opinion: olive oil"))
    wrong_size = world.product({"vero": "ОЛО БРИЛИЈАНТ 5Л"}, size_value=5000)
    _english(conn, wrong_size, vero=("Brilijant oil 2l", 0.9, None))
    plan = bgp.fill_gold_english(conn, [flagged, wrong_size])
    assert gold_en(conn, flagged) is None and gold_en(conn, wrong_size) is None
    assert {f for p in plan for f in p["flags"]} == {"only flagged members", "size differs"}


def test_two_flavours_no_chain_lists_together_wait_for_a_person(conn, world):
    """2026-12-30: Tommy Collins joined Tequila Sunrise; neither chain sold both,
    so no line word was learned."""
    collins = world.product({"ramstore": "КОКТЕЛ ТОМИ КОЛИНС 4.7% 0.33Л", "vero": "ПИЈАЛОК ТОМИ КОЛИНС АЛКОХОЛЕН КОКТЕЛ 330МЛ"}, size_value=330)
    sunrise = world.product({"kam": "КОКТЕЛ ТЕКИЛА САНРАЈС 330 МЛ", "spar": "Текила санрајз коктел0.33л"}, size_value=330)
    for _ in range(2):  # asked again another night: still one row
        assert apply_multi_chain_merge(conn, sunrise, [collins]) == 0
    assert world.exists(collins) and world.exists(sunrise)
    waiting = conn.execute("""select c.status, array_agg(m.gold_product_id::text) from gold_merge_candidates c
        join gold_merge_candidate_members m on m.merge_candidate_id = c.id group by c.id""").fetchall()
    assert [(s, sorted(g)) for s, g in waiting] == [("pending", sorted([collins, sunrise]))]
