"""Dim (ДИМ Маркети, covers Spar too — see adapters/dim.py): same
ceni.zur.mk platform as Zurmarket (see parsers/ceni_zur.py) — reuses its
parse() directly."""

from parsers.ceni_zur import parse

__all__ = ["parse"]
