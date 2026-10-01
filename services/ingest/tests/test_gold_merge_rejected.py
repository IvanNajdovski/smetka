"""apply_gold_merge must never merge a pair a person rejected (added
2026-10-01: the daily cross-chain merge had no memory of reviews)."""

from build_gold_products import apply_gold_merge, rejected_pair


def _reject(conn, *gold_ids):
    # created here: the drizzle migrations don't include these tables yet
    # (they were added to the real database by hand), so the test schema
    # can't copy them from public
    conn.execute("""create table if not exists gold_merge_candidates (
        id uuid primary key default gen_random_uuid(), source text not null, status text not null)""")
    conn.execute("""create table if not exists gold_merge_candidate_members (
        id uuid primary key default gen_random_uuid(), merge_candidate_id uuid not null, gold_product_id uuid not null)""")
    cid = conn.execute("insert into gold_merge_candidates (source, status) values ('manual', 'rejected') returning id").fetchone()[0]
    for g in gold_ids:
        conn.execute("insert into gold_merge_candidate_members (merge_candidate_id, gold_product_id) values (%s, %s)", (cid, g))


def test_rejected_pair_blocks_merge(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    a = seed.gold("Чадор", [seed.silver(vero, "ЧАДОР")])
    b = seed.gold("Чадор", [seed.silver(kam, "ЧАДОР")])
    c = seed.gold("Чадор", [seed.silver(kam, "ЧАДОР ГОЛЕМ")])
    _reject(conn, a, b)
    assert rejected_pair(conn, a, b) and rejected_pair(conn, b, a)
    assert not rejected_pair(conn, a, c)
    assert apply_gold_merge(conn, a, [b]) == 0
    assert conn.execute("select count(*) from gold_products where id = %s", (b,)).fetchone()[0] == 1


def test_pending_or_approved_pairs_dont_block(conn, seed):
    vero, kam = seed.chain("vero"), seed.chain("kam")
    a = seed.gold("Сок", [seed.silver(vero, "СОК")])
    b = seed.gold("Сок", [seed.silver(kam, "СОК")])
    _reject(conn, a, b)
    conn.execute("update gold_merge_candidates set status = 'pending'")
    assert not rejected_pair(conn, a, b)
