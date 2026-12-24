"""offsite_backup.py: encryption round trip, tamper/cut detection, retention."""
import os
from datetime import datetime, timedelta, timezone

import pytest
from cryptography.exceptions import InvalidTag

import offsite_backup as ob


@pytest.fixture(autouse=True)
def small_chunks(monkeypatch):
    monkeypatch.setattr(ob, "CHUNK", 1000)
    monkeypatch.setattr(ob, "SCRYPT_N", 2**10)


@pytest.mark.parametrize("size", [0, 1, 999, 1000, 1001, 3500])
def test_round_trip(tmp_path, size):
    src, enc, out = tmp_path / "a.dump", tmp_path / "a.enc", tmp_path / "b.dump"
    src.write_bytes(os.urandom(size))
    sha = ob.encrypt_file(src, enc, "pass")
    assert ob.decrypt_file(enc, out, "pass") == sha
    assert out.read_bytes() == src.read_bytes()


def test_wrong_passphrase_fails(tmp_path):
    src, enc = tmp_path / "a.dump", tmp_path / "a.enc"
    src.write_bytes(b"x" * 2500)
    ob.encrypt_file(src, enc, "pass")
    with pytest.raises(InvalidTag):
        ob.decrypt_file(enc, tmp_path / "b", "other")


def test_cut_short_at_a_chunk_boundary_fails(tmp_path):
    src, enc = tmp_path / "a.dump", tmp_path / "a.enc"
    src.write_bytes(b"x" * 2500)  # three chunks
    ob.encrypt_file(src, enc, "pass")
    data = enc.read_bytes()
    first_two = len(ob.MAGIC) + 16 + 2 * (4 + 1000 + 16)
    enc.write_bytes(data[:first_two])
    with pytest.raises(InvalidTag):
        ob.decrypt_file(enc, tmp_path / "b", "pass")


def _key(d: datetime) -> str:
    return f"db/{d:%Y/%m}/smetka-{d:%Y%m%dT%H%M%SZ}.dump.enc"


def test_never_more_than_seven_copies_reaching_back_about_three_weeks():
    held, start = [], datetime(2026, 12, 25, 1, 30, tzinfo=timezone.utc)
    for n in range(400):  # a copy a night, pruned after each, over two new years
        day = start + timedelta(days=n)
        held.append(f"db/{day:%Y/%m}/smetka-{day:%Y%m%dT%H%M%SZ}.dump.enc")
        keep = ob.to_keep(held)
        held = [k for k in held if k in keep]
        assert len(held) <= 7 and held[-1] in keep
        if n >= 28:
            assert len(held) == 7 and timedelta(days=18) <= day - ob.stamp(held[0]) <= timedelta(days=24)
    assert ob.to_keep(held[:3]) == set(held[:3])
    assert "db/notes.txt" in ob.to_keep(held + ["db/notes.txt"])
