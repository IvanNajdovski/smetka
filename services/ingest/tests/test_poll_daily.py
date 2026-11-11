"""poll_daily.py's choice of which chains to ingest on one poll. Offline:
probes, archiving, parsing and silver are replaced with stubs."""
import json
from datetime import date, datetime

import pytest

import freshness
import poll_daily

TODAY = date(2026, 11, 4)


def row(chain, as_of=None, fresh=False, error=None):
    return {"chain": chain, "as_of": as_of, "fresh": fresh, "error": error}


@pytest.fixture
def poll(monkeypatch, tmp_path):
    """poll(hour, probe_rows, state) -> (chains ingested, state after)"""
    def run(hour, rows, state=None):
        class Now(datetime):
            @classmethod
            def now(cls, tz=None):
                return datetime(2026, 11, 4, hour, 0, tzinfo=freshness.SKOPJE)
        ingested = []
        monkeypatch.setattr(poll_daily, "datetime", Now)
        monkeypatch.setattr(poll_daily, "STATE_DIR", tmp_path)
        monkeypatch.setattr(poll_daily.archiver, "TODAY", TODAY)
        monkeypatch.setattr(poll_daily.freshness, "probe", lambda chains: rows)
        monkeypatch.setattr(poll_daily.seed_stores, "run", lambda chains: None)
        monkeypatch.setattr(poll_daily.archiver, "run", lambda chains: ingested.extend(chains))
        monkeypatch.setattr(poll_daily.parse, "run", lambda *a: None)
        monkeypatch.setattr(poll_daily.chain_pipeline, "after_parse", lambda chain, day, silver: None)
        path = tmp_path / "poll_state_20261104.json"
        path.unlink(missing_ok=True)
        if state:
            path.write_text(json.dumps(state))
        poll_daily.main()
        return ingested, json.loads(path.read_text()) if path.exists() else {}
    return run


def test_fresh_chain_is_ingested_and_stale_waits(poll):
    ingested, state = poll(9, [row("kam", "2026-11-04T05:52:24+01:00", True), row("vero", "2026-11-03T08:02:00+01:00")])
    assert ingested == ["kam"]
    assert state == {"kam": "2026-11-04T05:52:24+01:00"}


def test_same_stamp_is_skipped_newer_one_is_ingested(poll):
    stamp = "2026-11-04T05:52:24+01:00"
    assert poll(10, [row("kam", stamp, True)], {"kam": stamp})[0] == []
    assert poll(10, [row("kam", "2026-11-04T12:00:00+01:00", True)], {"kam": stamp})[0] == ["kam"]


def test_spar_once_a_day(poll):
    rows = [row("spar", "2026-11-04T13:16:00+01:00", True)]
    assert poll(14, rows, {"spar": "2026-11-04T11:18:00+01:00"})[0] == []


def test_failed_probe_before_deadline_is_not_ingested(poll):
    # as_of None must not compare equal to a missing state entry
    assert poll(10, [row("vero", error="stamp not found")]) == ([], {})


def test_past_deadline_takes_what_is_published_once(poll):
    stale = "2026-11-03T08:02:00+01:00"
    rows = [row("vero", stale), row("kam", error="ConnectError")]
    ingested, state = poll(poll_daily.DEADLINE_HOUR, rows)
    assert ingested == ["vero", "kam"]
    assert state == {"vero": stale, "kam": "deadline"}
    # neither is re-ingested on the next poll (stale stamp, still no stamp)
    assert poll(poll_daily.DEADLINE_HOUR + 1, rows, state)[0] == []
    # a chain already ingested today isn't re-taken at the deadline
    assert poll(poll_daily.DEADLINE_HOUR, [row("vero", stale)], {"vero": "2026-11-04T08:02:00+01:00"})[0] == []
