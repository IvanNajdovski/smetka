"""run_daily parses each chain as soon as its own download ends, not after
the slowest chain (Eurofarm waited from 11:01 for Zito's ~4,450 files on
2026-11-11). No network or database: the steps are stubbed."""

import threading

import pytest

import run_daily


@pytest.fixture
def steps(monkeypatch):
    events: list[str] = []
    zito_may_finish = threading.Event()

    def archive(chains, on_chain_done=None):
        for chain in chains:
            if chain == "zito":
                # zito is still downloading until the others are parsed
                assert zito_may_finish.wait(5), "eurofarm wasn't parsed while zito was downloading"
            events.append(f"archived {chain}")
            on_chain_done(chain)

    def parse(start, end, chains):
        (chain,) = chains
        events.append(f"parsed {chain}")
        if chain == "eurofarm":
            zito_may_finish.set()
        if chain == "broken":
            raise SystemExit(f"parse failed for: {start} broken")

    monkeypatch.setattr(run_daily.archiver, "run", archive)
    monkeypatch.setattr(run_daily.seed_stores, "run", lambda chains: events.append(f"seeded {chains[0]}"))
    monkeypatch.setattr(run_daily.parse, "run", parse)
    monkeypatch.setattr(run_daily.chain_pipeline, "after_parse",
                        lambda chain, day, silver: events.append(f"silver+gold {chain}"))
    return events


def test_parses_a_chain_while_a_slower_one_downloads(steps):
    run_daily.run(["eurofarm", "zito"])
    assert steps.index("parsed eurofarm") < steps.index("archived zito")
    assert steps.index("parsed eurofarm") < steps.index("silver+gold eurofarm")
    assert steps.index("seeded zito") < steps.index("parsed zito") < steps.index("silver+gold zito")


def test_a_failed_parse_fails_the_run_after_the_rest(steps):
    with pytest.raises(SystemExit, match="broken"):
        run_daily.run(["broken", "eurofarm", "zito"])
    assert "silver+gold zito" in steps
    assert "silver+gold broken" not in steps  # nothing new to build from a failed parse


def test_gold_sync_skips_while_another_gold_writer_holds_the_lock(tmp_path, monkeypatch, capsys):
    import fcntl

    import chain_pipeline

    lock = tmp_path / "gold.lock"
    monkeypatch.setattr(chain_pipeline, "GOLD_LOCK", lock)
    ran = []
    monkeypatch.setattr(chain_pipeline.subprocess, "run", lambda *a, **k: ran.append(a) or type("R", (), {"returncode": 0})())
    with open(lock, "w") as held:
        fcntl.flock(held, fcntl.LOCK_EX)  # run_gold_daily.sh is running
        chain_pipeline.gold_sync("zito")
    assert ran == [] and "gold is busy" in capsys.readouterr().out
    chain_pipeline.gold_sync("zito")
    assert ran and "--chains" in ran[0][0] and "zito" in ran[0][0]
