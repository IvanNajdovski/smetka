"""pack_archive.py: packs read back identical, raw files go only when a verified pack holds them."""
import hashlib
import json
import shutil
import subprocess
from contextlib import closing
from datetime import date

import pytest

import pack_archive as pa

TODAY = date(2026, 12, 24)


@pytest.fixture(autouse=True)
def small_frames(monkeypatch):
    monkeypatch.setattr(pa, "FRAME", 4000)
    pa._frame.cache_clear()


def put(root, content: bytes) -> str:
    sha = hashlib.sha256(content).hexdigest()
    p = pa.raw_path(root, sha)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(content)
    return sha


def manifest(root, day: str, **chains):
    (root / "manifests").mkdir(parents=True, exist_ok=True)
    (root / "manifests" / f"{day}.json").write_text(json.dumps(
        {"chains": {c: {"files": [{"label": "x", "sha256": s} for s in shas]} for c, shas in chains.items()}}))


def pack_all(root):
    with closing(pa._index(root)) as con:
        todo = pa.plan(con, root, TODAY)
        for item in todo:
            pa.pack(con, root, *item)
    return [(d, c) for d, c, _ in todo]


def remove(root):
    with closing(pa._index(root)) as con:
        return pa.remove_raw(con, root, TODAY)


def test_round_trip_over_many_frames_after_the_raw_files_are_gone(tmp_path):
    contents = [b"", b"x", b"y" * 511, b"z" * 512, b"w" * 513, b"big" * 5000] + [f"store {i} ".encode() * 90 for i in range(40)]
    shas = [put(tmp_path, c) for c in contents]
    manifest(tmp_path, "2026-12-01", vero=shas)
    assert pack_all(tmp_path) == [("2026-12-01", "vero")]
    assert all(pa.raw_path(tmp_path, s).exists() for s in shas)  # packing never deletes
    assert remove(tmp_path) == (len(shas), sum(map(len, contents)))
    assert [pa.read_blob(s, tmp_path) for s in shas] == contents
    assert all(pa.has_blob(s, tmp_path) for s in shas) and not pa.has_blob("0" * 64, tmp_path)
    with pytest.raises(FileNotFoundError):
        pa.read_blob("0" * 64, tmp_path)
    assert pack_all(tmp_path) == []


@pytest.mark.skipif(not (shutil.which("tar") and shutil.which("zstd")), reason="needs tar and zstd")
def test_plain_tar_opens_a_pack(tmp_path):
    shas = [put(tmp_path, f"page {i}".encode() * 300) for i in range(20)]
    manifest(tmp_path, "2026-12-01", vero=shas)
    pack_all(tmp_path)
    out = subprocess.run(["tar", "--zstd", "-tf", tmp_path / "packs/2026-12-01/vero.tar.zst"], capture_output=True, text=True, check=True)
    assert out.stdout.split() == shas


def test_the_last_seven_days_stay_raw(tmp_path):
    old, recent, both = (put(tmp_path, c) for c in (b"old", b"recent", b"same list all month"))
    manifest(tmp_path, "2026-12-16", vero=[old, both])
    manifest(tmp_path, "2026-12-17", vero=[recent, both])
    assert pack_all(tmp_path) == [("2026-12-16", "vero")]
    remove(tmp_path)
    assert not pa.raw_path(tmp_path, old).exists()
    assert pa.raw_path(tmp_path, recent).exists() and pa.raw_path(tmp_path, both).exists()


def test_a_packed_file_published_again_keeps_its_raw_copy(tmp_path):
    sha = put(tmp_path, b"back again")
    manifest(tmp_path, "2026-12-01", vero=[sha])
    pack_all(tmp_path)
    remove(tmp_path)
    put(tmp_path, b"back again")
    manifest(tmp_path, "2026-12-23", vero=[sha])
    assert remove(tmp_path) == (0, 0) and pa.raw_path(tmp_path, sha).exists()


def test_a_damaged_raw_file_is_left_out(tmp_path, capsys):
    good, bad = put(tmp_path, b"good"), put(tmp_path, b"bad")
    pa.raw_path(tmp_path, bad).write_bytes(b"ba")
    manifest(tmp_path, "2026-12-01", vero=[good, bad])
    pack_all(tmp_path)
    assert remove(tmp_path)[0] == 1
    assert pa.raw_path(tmp_path, bad).exists() and "damaged" in capsys.readouterr().out


@pytest.mark.parametrize("damage", [lambda b: b[:-20], lambda b: b[:60] + bytes([b[60] ^ 255]) + b[61:], lambda b: b""])
def test_a_damaged_pack_never_costs_the_raw_files(tmp_path, damage):
    shas = [put(tmp_path, f"page {i} ".encode() * 200) for i in range(20)]
    manifest(tmp_path, "2026-12-01", vero=shas)
    pack_all(tmp_path)
    p = tmp_path / "packs/2026-12-01/vero.tar.zst"
    p.write_bytes(damage(p.read_bytes()))
    assert remove(tmp_path) == (0, 0)
    assert all(pa.raw_path(tmp_path, s).exists() for s in shas)


def test_a_lost_index_is_rebuilt_from_the_packs(tmp_path):
    shas = [put(tmp_path, f"page {i} ".encode() * 200) for i in range(20)]
    manifest(tmp_path, "2026-12-01", vero=shas)
    pack_all(tmp_path)
    remove(tmp_path)
    (tmp_path / "packs/index.sqlite").unlink()
    with closing(pa._index(tmp_path)) as con:
        assert pa.reindex(con, tmp_path) == 1 and pa.reindex(con, tmp_path) == 0
    assert pa.read_blob(shas[-1], tmp_path) == b"page 19 " * 200


def test_a_day_that_gets_more_files_gets_a_second_pack(tmp_path):
    a = put(tmp_path, b"first")
    manifest(tmp_path, "2026-12-01", vero=[a])
    pack_all(tmp_path)
    first = (tmp_path / "packs/2026-12-01/vero.tar.zst").read_bytes()
    b = put(tmp_path, b"second")
    manifest(tmp_path, "2026-12-01", vero=[a, b])
    pack_all(tmp_path)
    assert (tmp_path / "packs/2026-12-01/vero.tar.zst").read_bytes() == first
    remove(tmp_path)
    assert (pa.read_blob(a, tmp_path), pa.read_blob(b, tmp_path)) == (b"first", b"second")
