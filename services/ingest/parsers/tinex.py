"""Tinex: same table and formats as Stokomak (ceni.tinex.mk runs the
proverkanaceni.mk software; see adapters/tinex.py)."""

from parsers.stokomak import parse

__all__ = ["parse"]
