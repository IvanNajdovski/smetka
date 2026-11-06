"""run_log.py: the rows the admin Runs page reads (migration 0049)."""
import contextlib
from datetime import date

import pytest

import run_log

DAY = date(2026, 11, 6)


@pytest.fixture
def logged(conn, monkeypatch):
    # run_log opens its own connections; point them at the test schema
    monkeypatch.setattr(run_log.db, "connect", lambda *a, **k: contextlib.nullcontext(conn))
    return conn


def test_ingest_chain_appends_outcomes_and_counts_new_listings(logged, seed, monkeypatch):
    kam = seed.chain("kam")
    for raw, first in (("НОВО", DAY), ("СТАРО", date(2026, 10, 1))):
        logged.execute("insert into raw_products (chain_id, raw_string, first_seen, last_seen) values (%s, %s, %s, %s)",
                       (kam, raw, first, DAY))
    rid = logged.execute("insert into ingest_runs (job) values ('poll_daily') returning id").fetchone()[0]
    monkeypatch.setenv("SMETKA_RUN_ID", str(rid))
    run_log.ingest_chain("spar", "not_out", as_of="2026-11-05")
    run_log.ingest_chain("kam", "ingested", as_of="2026-11-06 08:00", day=DAY)
    chains, n = logged.execute("select chains, ingested_count from ingest_runs where id = %s", (rid,)).fetchone()
    assert [(c["chain"], c["outcome"], c["newListings"]) for c in chains] == [("spar", "not_out", None), ("kam", "ingested", 1)]
    assert n == 1


def test_no_run_id_writes_nothing_and_errors_never_raise(logged, monkeypatch, capsys):
    monkeypatch.delenv("SMETKA_RUN_ID", raising=False)
    run_log.ingest_chain("kam", "ingested", day=DAY)
    run_log.gold_step("sync")
    assert logged.execute("select count(*) from ingest_runs").fetchone()[0] == 0
    # a broken database must not stop the pipeline run
    monkeypatch.setattr(run_log.db, "connect", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("db down")))
    assert run_log.silver_start(DAY, None, {"kam": 2}) is None
    assert "silver_start failed (db down)" in capsys.readouterr().err


def test_silver_run_links_to_the_ingest_run(logged, monkeypatch):
    rid = logged.execute("insert into ingest_runs (job) values ('run_daily') returning id").fetchone()[0]
    monkeypatch.setenv("SMETKA_RUN_ID", str(rid))
    sid = run_log.silver_start(DAY, None, {"kam": 2, "vero": 3})
    run_log.silver_finish(sid, "quota", created=1, linked=4, still_without=4, chains_left=["vero"])
    row = logged.execute("""select ingest_run_id, listings_found, status, silver_created, chains_left, finished_at is not null
                            from silver_runs where id = %s""", (sid,)).fetchone()
    assert row == (rid, 5, "quota", 1, ["vero"], True)


def test_gold_finish_counts_what_the_run_created(logged, seed, monkeypatch):
    a, b = seed.chain("kam"), seed.chain("vero")
    old = seed.gold("Старо", [seed.silver(a, "A")])
    logged.execute("update gold_products set created_at = now() - interval '2 days' where id = %s", (old,))
    logged.execute("update silver_products_gold_product set created_at = now() - interval '2 days'")
    rid = logged.execute("insert into gold_runs default values returning id").fetchone()[0]
    seed.gold("Ново", [seed.silver(a, "B"), seed.silver(b, "C")])
    monkeypatch.setenv("SMETKA_RUN_ID", str(rid))
    run_log.gold_step("sync")
    run_log.gold_finish(sync_aborted=True)
    steps, aborted, created, linked, multi = logged.execute(
        "select steps, sync_aborted, gold_created, silver_linked, multi_chain from gold_runs where id = %s", (rid,)).fetchone()
    assert [s["step"] for s in steps] == ["sync"]
    assert (aborted, created, linked, multi) == (True, 1, 2, {"2": 1})
