"""run_log.py and db.run_id: the rows the admin Runs page reads, and the run
ids stamped on records (migrations 0049, 0051)."""
import contextlib
from datetime import date

import pytest

import run_log

DAY = date(2026, 11, 6)
RUN_ENV = ("SMETKA_INGEST_RUN_ID", "SMETKA_SILVER_RUN_ID", "SMETKA_GOLD_RUN_ID", "SMETKA_RUN_ID")


@pytest.fixture(autouse=True)
def no_run_env(monkeypatch):
    for k in RUN_ENV:
        monkeypatch.delenv(k, raising=False)


@pytest.fixture
def logged(conn, monkeypatch):
    # run_log opens its own connections; point them at the test schema
    monkeypatch.setattr(run_log.db, "connect", lambda *a, **k: contextlib.nullcontext(conn))
    return conn


@pytest.fixture
def ingest_run(logged, monkeypatch):
    rid = logged.execute("insert into ingest_runs (job) values ('poll_daily') returning id").fetchone()[0]
    monkeypatch.setenv("SMETKA_INGEST_RUN_ID", str(rid))
    return rid


def chain_rows(conn, rid):
    return {r[0]: r[1:] for r in conn.execute(
        """select chain, probe, archive_status, parse_status, archive_files, parse_rows, new_listings, error
           from ingest_run_chains where ingest_run_id = %s""", (rid,))}


def test_each_chain_goes_through_probe_archive_parse(logged, seed, ingest_run):
    kam = seed.chain("kam")
    # price_store.py's insert tags a listing with the run that first saw it
    for raw, first, rid in (("НОВО", DAY, ingest_run), ("СТАРО", date(2026, 10, 1), None)):
        logged.execute("insert into raw_products (chain_id, raw_string, first_seen, last_seen, ingest_run_id)"
                       " values (%s, %s, %s, %s, %s)", (kam, raw, first, DAY, rid))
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
    run_log.chain_parse("kam", "ok", day=DAY)
    run_log.gold_step("sync")
    assert logged.execute("select count(*) from ingest_run_chains").fetchone()[0] == 0
    # a broken database must not stop the pipeline run
    monkeypatch.setattr(run_log.db, "connect", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("db down")))
    assert run_log.silver_start(DAY, None, 2) is None
    assert "silver_start failed (db down)" in capsys.readouterr().err


def test_silver_run_links_to_the_ingest_run_and_tags_what_follows(logged, seed, ingest_run):
    sid = run_log.silver_start(DAY, None, 5)
    # the silver rows built next carry it (db.connect stamps it, a trigger copies it)
    assert run_log.db.run_id("silver") == sid
    seed.silver(seed.chain("kam"), "НОВО", silver_run_id=sid)
    assert run_log.silver_created(sid) == 1
    run_log.silver_finish(sid, "quota", created=1, linked=4, still_without=4, chains_left=["vero"])
    row = logged.execute("""select ingest_run_id, listings_found, status, silver_created, chains_left,
                                   finished_at is not null, source
                            from silver_runs where id = %s""", (sid,)).fetchone()
    assert row == (ingest_run, 5, "quota", 1, ["vero"], True, "ingest")
    assert run_log.db.run_id("silver") is None  # finished: later builds aren't its


def test_gold_finish_counts_what_the_run_created_and_moved(logged, seed, monkeypatch):
    a, b = seed.chain("kam"), seed.chain("vero")
    moved_silver = seed.silver(b, "M")
    old = seed.gold("Старо", [seed.silver(a, "A"), moved_silver])
    rid = logged.execute("insert into gold_runs default values returning id").fetchone()[0]
    new = seed.gold("Ново", [seed.silver(a, "B"), seed.silver(b, "C")], gold_run_id=rid)
    # what the triggers stamp: the run on its new gold product and links,
    # and on a link a merge re-pointed
    logged.execute("update silver_products_gold_product set gold_run_id = %s where gold_product_id = %s", (rid, new))
    logged.execute("update silver_products_gold_product set gold_product_id = %s, previous_gold_product_id = %s,"
                   " moved_at = now(), moved_by_gold_run_id = %s where silver_product_id = %s",
                   (new, old, rid, moved_silver))
    monkeypatch.setenv("SMETKA_GOLD_RUN_ID", str(rid))
    run_log.gold_step("sync")
    run_log.gold_finish(sync_aborted=True)
    steps, aborted, created, linked, moved, multi = logged.execute(
        "select steps, sync_aborted, gold_created, silver_linked, silver_moved, multi_chain from gold_runs where id = %s",
        (rid,)).fetchone()
    assert [s["step"] for s in steps] == ["sync"]
    assert (aborted, created, linked, moved, multi) == (True, 1, 2, 1, {"2": 1})


def test_run_id_reads_the_kind_and_the_old_name(monkeypatch):
    import db
    gold, old = "8f0e8a3c-1a2b-4c3d-9e8f-001122334455", "8f0e8a3c-1a2b-4c3d-9e8f-00112233aaaa"
    monkeypatch.setenv("SMETKA_GOLD_RUN_ID", gold)
    monkeypatch.setenv("SMETKA_RUN_ID", old)
    assert db.run_id("gold") == gold
    # what the scheduler set before 2026-11-07, for ingest and gold only
    assert db.run_id("ingest") == old
    assert db.run_id("silver") is None
    monkeypatch.setenv("SMETKA_SILVER_RUN_ID", "not-a-uuid")  # never reaches a ::uuid cast
    assert db.run_id("silver") is None


def test_manual_run_opens_and_closes_its_own_run(monkeypatch):
    calls = []
    monkeypatch.setattr(run_log, "_open_manual", lambda kind, source="manual": calls.append(("open", kind)) or "x")
    monkeypatch.setattr(run_log, "_close_manual", lambda kind, rid, status, code: calls.append(("close", status, code)))
    with pytest.raises(SystemExit):
        with run_log.manual_run("silver"):
            raise SystemExit("stopped: 429 daily quota exhausted")
    assert calls == [("open", "silver"), ("close", "quota", 1)]
    calls.clear()
    # under a run already (the scheduler) or a dry run: nothing opened
    monkeypatch.setenv("SMETKA_GOLD_RUN_ID", "8f0e8a3c-1a2b-4c3d-9e8f-00112233aaaa")
    with run_log.manual_run("gold"):
        pass
    monkeypatch.delenv("SMETKA_GOLD_RUN_ID")
    with run_log.manual_run("gold", enabled=False):
        pass
    assert calls == []
