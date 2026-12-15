"""run_daily.py's chain choice: the scheduler runs Tinex as a job of its
own (`run_daily_slow`) and the 11:00 run with --except=tinex, so the
other chains never wait ~12.5 h for it."""

import pytest

import archiver
import freshness
from run_daily import pick_chains


def test_default_skips_polled_chains():
    assert set(pick_chains(["--no-silver"])) == {c for c in archiver.CHAINS if c not in freshness.PROBES}


def test_except_leaves_tinex_out():
    chains = pick_chains(["--no-silver", "--except=tinex"])
    assert "tinex" not in chains
    assert set(chains) == {c for c in archiver.CHAINS if c not in freshness.PROBES} - {"tinex"}


def test_named_chain_alone():
    assert pick_chains(["--no-silver", "tinex"]) == ["tinex"]


def test_except_everything_named_is_empty():
    assert pick_chains(["tinex", "--except=tinex"]) == []


def test_unknown_chain_refused():
    with pytest.raises(SystemExit):
        pick_chains(["nosuchchain"])
