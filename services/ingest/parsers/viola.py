"""Viola: identical column layout and formatting to Stokomak (same
proverkanaceni.mk platform — see adapters/viola.py). Reuses
parsers/stokomak.py's parse() directly rather than redefining it."""

from parsers.stokomak import parse

__all__ = ["parse"]
