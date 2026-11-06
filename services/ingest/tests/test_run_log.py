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


@pytest.fixture
def ingest_run(logged, monkeypatch):
    rid = logged.execute("insert into ingest_runs (job) values ('poll_daily') returning id").fetchone()[0]
    monkeypatch.setenv("SMETKA_RUN_ID", str(rid))
    return rid


def chain_rows(conn, rid):
    return {r[0]: r[1:] for r in conn.execute(
        """select chain, probe, archive_status, parse_status, archive_files, parse_rows, new_listings, error
           from ingest_run_chains where ingest_run_id = %s""", (rid,))}


def test_each_chain_goes_through_probe_archive_parse(logged, seed, ingest_run):
    kam = seed.chain("kam")
    for raw, first in (("НОВО", DAY), ("СТАРО", date(2026, 10, 1))):
        logged.execute("insert into raw_products (chain_id, raw_string, first_seen, last_seen) values (%s, %s, %s, %s)",
                       (kam, raw, first, DAY))
    run_log.chain_probe("spar", "not_out", as_of="2026-11-05")
    run_log.chain_probe("kam", "due", as_of="2026-11-06 08:00")
    run_log.chain_archive("kam", "running")
    assert chain_rows(logged, ingest_run)["kam"][1:3] == ("running", "pending")  # shown while in progress
    run_log.chain_archive("kam", "ok", files=3, new_files=1)
    run_log.chain_parse("kam", "running")
    run_log.chain_parse("kam", "ok", day=DAY, rows=120, stores=3, new_prices=7)
    rows = chain_rows(logged, ingest_run)
    assert rows["spar"] == ("not_out", "skipped", "skipped", None, None, None, None)
    assert rows["kam"] == ("due", "ok", "ok", 3, 120, 1, None)
    assert logged.execute("select ingested_count from ingest_runs where id = %s", (ingest_run,)).fetchone()[0] == 1


def test_failed_archive_skips_parse_and_failed_parse_keeps_the_error(logged, ingest_run):
    run_log.chain_archive("vero", "running")
    run_log.chain_archive("vero", "failed", files=0, new_files=0, error="fetched 0 files")
    run_log.chain_archive("zito", "ok", files=2, new_files=2)
    run_log.chain_parse("zito", "failed", error="KeyError('price')")
    rows = chain_rows(logged, ingest_run)
    assert rows["vero"][1:3] == ("failed", "skipped") and rows["vero"][-1] == "fetched 0 files"
    assert rows["zito"][1:3] == ("ok", "failed") and rows["zito"][-1] == "KeyError('price')"
    assert logged.execute("select ingested_count from ingest_runs where id = %s", (ingest_run,)).fetchone()[0] == 0


def test_no_run_id_writes_nothing_and_errors_never_raise(logged, monkeypatch, capsys):
    monkeypatch.delenv("SMETKA_RUN_ID", raising=False)
    run_log.chain_parse("kam", "ok", day=DAY)
    run_log.gold_step("sync")
    assert logged.execute("select count(*) from ingest_run_chains").fetchone()[0] == 0
    # a broken database must not stop the pipeline run
    monkeypatch.setattr(run_log.db, "connect", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("db down")))
    assert run_log.silver_start(DAY, None, 2) is None
    assert "silver_start failed (db down)" in capsys.readouterr().err


def test_silver_run_links_to_the_ingest_run(logged, ingest_run):
    sid = run_log.silver_start(DAY, None, 5)
    run_log.silver_finish(sid, "quota", created=1, linked=4, still_without=4, chains_left=["vero"])
    row = logged.execute("""select ingest_run_id, listings_found, status, silver_created, chains_left, finished_at is not null
                            from silver_runs where id = %s""", (sid,)).fetchone()
    assert row == (ingest_run, 5, "quota", 1, ["vero"], True)


def test_gold_finish_counts_what_the_run_created_and_moved(logged, seed, monkeypatch):
    a, b = seed.chain("kam"), seed.chain("vero")
    moved_silver = seed.silver(b, "M")
    old = seed.gold("Старо", [seed.silver(a, "A"), moved_silver])
    logged.execute("update gold_products set created_at = now() - interval '2 days' where id = %s", (old,))
    logged.execute("update silver_products_gold_product set created_at = now() - interval '2 days'")
    rid = logged.execute("insert into gold_runs default values returning id").fetchone()[0]
    new = seed.gold("Ново", [seed.silver(a, "B"), seed.silver(b, "C")])
    # what the migration's trigger stamps when a merge re-points a link
    logged.execute("""update silver_products_gold_product set gold_product_id = %s, previous_gold_product_id = %s,
                      moved_at = now() where silver_product_id = %s""", (new, old, moved_silver))
    monkeypatch.setenv("SMETKA_RUN_ID", str(rid))
    run_log.gold_step("sync")
    run_log.gold_finish(sync_aborted=True)
    steps, aborted, created, linked, moved, multi = logged.execute(
        "select steps, sync_aborted, gold_created, silver_linked, silver_moved, multi_chain from gold_runs where id = %s",
        (rid,)).fetchone()
    assert [s["step"] for s in steps] == ["sync"]
    assert (aborted, created, linked, moved, multi) == (True, 1, 2, 1, {"2": 1})
