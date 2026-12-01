"""run_daily.py --missing-only: the catch-up skips chains already parsed today."""
from datetime import date

import run_daily


def test_keeps_only_chains_without_a_list(monkeypatch):
    monkeypatch.setattr(run_daily, "parsed_today", lambda day: {"zegin", "kipper", "dm_mk"})
    assert run_daily.missing_only(["zegin", "stokomak", "kipper", "tinex"], date(2026, 12, 1)) == ["stokomak", "tinex"]


def test_nothing_missing(monkeypatch):
    monkeypatch.setattr(run_daily, "parsed_today", lambda day: {"zegin"})
    assert run_daily.missing_only(["zegin"], date(2026, 12, 1)) == []
