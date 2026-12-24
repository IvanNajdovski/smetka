#!/usr/bin/env python3
"""Pack finished archive days: raw blobs -> one small file per chain and day.

The raw archive grows ~2.9 GB a day; packed it is ~3% of that, since a chain's
stores publish nearly the same list. Days older than KEEP_RAW_DAYS are packed;
newer ones stay raw. Two separate steps:

    uv run python pack_archive.py                    # pack finished days (never deletes)
    uv run python pack_archive.py --minutes 30       # stop starting new packs after 30 min
    uv run python pack_archive.py --unlisted         # also blobs no manifest lists (replaced downloads)
    uv run python pack_archive.py --status           # what is packed, what could be removed
    uv run python pack_archive.py --remove-raw       # delete raw blobs whose pack re-verifies
    uv run python pack_archive.py --reindex          # add packs missing from the index

    archive/packs/2026-11-24/spar.tar.zst   never changed once written
    archive/packs/index.sqlite              blob sha256 -> pack and position

A pack is a plain tar of files named by their sha256, compressed in independent
zstd frames of ~128 MB, so `tar --zstd -xf` opens it and read_blob() reads one
file by decompressing one frame. A blob is packed with the last day that lists
it: one still listed by a recent day stays raw. Every pack is read back from
disk and each file's sha256 checked before it counts. The index can be rebuilt
from the packs (--reindex).

Readers use read_blob(): the raw file if there, else the pack.
"""
from __future__ import annotations

import argparse
import fcntl
import functools
import hashlib
import json
import os
import sqlite3
import sys
import tarfile
import time
from collections.abc import Iterator
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path

import zstandard

ROOT = Path(os.environ.get("ARCHIVE_ROOT", "../../data/archive"))
KEEP_RAW_DAYS = 7
FRAME = 128 * 1024 * 1024  # raw bytes per frame; smaller frames pack Spar 2-3x worse
LEVEL = 9
WINDOW_LOG = 27  # 128 MB, also what plain `zstd -d` accepts without --long
BLOCK = 512
UNLISTED = "unlisted"


class PackError(RuntimeError):
    pass


def raw_path(root: Path, sha: str) -> Path:
    return root / "blobs" / sha[:2] / sha[2:4] / sha


def _index(root: Path) -> sqlite3.Connection:
    (root / "packs").mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(root / "packs" / "index.sqlite", timeout=60)
    con.executescript("""
        create table if not exists packs (id integer primary key, path text not null unique, day text not null,
            files integer not null, raw_bytes integer not null, packed_bytes integer not null);
        create table if not exists blobs (sha blob primary key, pack_id integer not null references packs(id),
            frame_at integer not null, frame_len integer not null, at integer not null, size integer not null) without rowid;
        create index if not exists blobs_pack on blobs(pack_id);""")
    return con


# --- reading -----------------------------------------------------------------

@functools.lru_cache(maxsize=1)
def _frame(path: str, at: int, length: int) -> bytes:
    with open(path, "rb") as f:
        f.seek(at)
        return zstandard.ZstdDecompressor(max_window_size=1 << WINDOW_LOG).decompress(f.read(length))


def _packed(root: Path, sha: str) -> tuple | None:
    index = root / "packs" / "index.sqlite"
    if not index.exists():
        return None
    with closing(sqlite3.connect(index, timeout=60)) as con:
        return con.execute("select p.path, b.frame_at, b.frame_len, b.at, b.size from blobs b "
                           "join packs p on p.id = b.pack_id where b.sha = ?", (bytes.fromhex(sha),)).fetchone()


def has_blob(sha: str, root: Path | None = None) -> bool:
    root = root or ROOT
    return raw_path(root, sha).exists() or _packed(root, sha) is not None


def read_blob(sha: str, root: Path | None = None) -> bytes:
    """An archived file's bytes, raw or from its pack (then checked against sha)."""
    root = root or ROOT
    try:
        return raw_path(root, sha).read_bytes()
    except FileNotFoundError:
        row = _packed(root, sha)
        if row is None:
            raise
    path, frame_at, frame_len, at, size = row
    data = _frame(str(root / "packs" / path), frame_at, frame_len)[at:at + size]
    if hashlib.sha256(data).hexdigest() != sha:
        raise PackError(f"{sha} is damaged in {path}")
    return data


# --- writing -----------------------------------------------------------------

def _scan(path: Path) -> Iterator[tuple[str, int, int, int, int]]:
    """Read a pack from disk, check every file's sha256 against its name and
    yield (sha, frame_at, frame_len, at, size). Raises PackError on any damage."""
    try:
        with open(path, "rb") as f:
            end, ended = path.stat().st_size, False
            while f.tell() < end:
                frame_at = f.tell()
                # the frame's length isn't in its header: let zstd find its end
                d = zstandard.ZstdDecompressor(max_window_size=1 << WINDOW_LOG).decompressobj()
                data = bytearray()
                while not d.eof:
                    chunk = f.read(1 << 20)
                    if not chunk:
                        raise PackError(f"{path}: cut short")
                    data += d.decompress(chunk)
                f.seek(-len(d.unused_data), os.SEEK_CUR)
                frame_len = f.tell() - frame_at
                view, pos = memoryview(data), 0
                while pos < len(data):
                    head = data[pos:pos + BLOCK]
                    if head == b"\0" * BLOCK:
                        ended = True
                        break
                    info = tarfile.TarInfo.frombuf(bytes(head), "ascii", "strict")
                    at = pos + BLOCK
                    if hashlib.sha256(view[at:at + info.size]).hexdigest() != info.name:
                        raise PackError(f"{path}: {info.name} doesn't match its sha256")
                    yield info.name, frame_at, frame_len, at, info.size
                    pos = at + info.size + (-info.size % BLOCK)
            if not ended:
                raise PackError(f"{path}: no end marker, cut short")
    except (zstandard.ZstdError, tarfile.TarError) as e:
        raise PackError(f"{path}: {e}") from e


def _write(path: Path, blobs: list[tuple[str, Path]]) -> tuple[set[str], list[str]]:
    """Write blobs as a pack; returns (packed shas, shas left out as unreadable or damaged)."""
    params = zstandard.ZstdCompressionParameters.from_level(LEVEL, window_log=WINDOW_LOG, enable_ldm=True)
    cctx = zstandard.ZstdCompressor(compression_params=params)
    done, bad, buf = set(), [], bytearray()
    with open(path, "wb") as out:
        for sha, src in blobs:
            try:
                content = src.read_bytes()
            except OSError:
                content = None
            if content is None or hashlib.sha256(content).hexdigest() != sha:
                bad.append(sha)
                continue
            info = tarfile.TarInfo(sha)
            info.size = len(content)
            buf += info.tobuf(tarfile.USTAR_FORMAT) + content + b"\0" * (-len(content) % BLOCK)
            done.add(sha)
            if len(buf) >= FRAME:
                out.write(cctx.compress(buf))
                buf = bytearray()
        out.write(cctx.compress(buf + b"\0" * (2 * BLOCK)))  # the tar end marker
        out.flush()
        os.fsync(out.fileno())
    return done, bad


def _add_to_index(con: sqlite3.Connection, root: Path, path: Path, rows: list[tuple]) -> None:
    rel = path.relative_to(root / "packs").as_posix()
    with con:
        cur = con.execute("insert into packs (path, day, files, raw_bytes, packed_bytes) values (?,?,?,?,?)",
                          (rel, path.parent.name, len(rows), sum(r[4] for r in rows), path.stat().st_size))
        con.executemany("insert or ignore into blobs values (?,?,?,?,?,?)",
                        [(bytes.fromhex(r[0]), cur.lastrowid, *r[1:]) for r in rows])


def reindex(con: sqlite3.Connection, root: Path) -> int:
    """Add packs the index doesn't know (a run cut off, or a lost index)."""
    known = {r[0] for r in con.execute("select path from packs")}
    added = 0
    for path in sorted((root / "packs").glob("*/*.tar.zst")):
        if path.relative_to(root / "packs").as_posix() not in known:
            _add_to_index(con, root, path, list(_scan(path)))
            added += 1
    return added


def pack(con: sqlite3.Connection, root: Path, day: str, chain: str, shas: list[str]) -> tuple[int, int, int]:
    """Pack these raw blobs as <day>/<chain>.tar.zst; returns (files, raw bytes, packed bytes)."""
    folder = root / "packs" / day
    folder.mkdir(parents=True, exist_ok=True)
    final, n = folder / f"{chain}.tar.zst", 2
    while final.exists():  # the day was packed before and got more files since
        final, n = folder / f"{chain}-{n}.tar.zst", n + 1
    tmp = final.with_name(final.name + ".tmp")
    try:
        done, bad = _write(tmp, [(s, raw_path(root, s)) for s in shas])
        if bad:
            print(f"WARNING {day} {chain}: {len(bad)} blobs missing or damaged, left as they are: {bad[:3]}")
        if not done:
            return 0, 0, 0
        rows = list(_scan(tmp))  # read back from disk
        if len(rows) != len(done) or {r[0] for r in rows} != done:
            raise PackError(f"{tmp}: holds {len(rows)} files, expected {len(done)}")
        os.replace(tmp, final)
    finally:
        tmp.unlink(missing_ok=True)
    _add_to_index(con, root, final, rows)
    return len(rows), sum(r[4] for r in rows), final.stat().st_size


# --- what to pack ------------------------------------------------------------

def _manifests(root: Path) -> Iterator[tuple[str, dict[str, list[str]]]]:
    """(day, {chain: [sha, ...] in manifest order}), newest day first."""
    for path in sorted((root / "manifests").glob("*.json"), reverse=True):
        chains = json.loads(path.read_text()).get("chains", {})
        yield path.stem, {c: list(dict.fromkeys(f["sha256"] for f in e.get("files") or [] if f.get("sha256")))
                          for c, e in chains.items()}


def _pack_of(con: sqlite3.Connection, sha: str) -> str | None:
    row = con.execute("select p.path from blobs b join packs p on p.id = b.pack_id where b.sha = ?", (bytes.fromhex(sha),)).fetchone()
    return row and row[0]


def _cutoff(today: date) -> str:
    """Days before this one are finished: the KEEP_RAW_DAYS before today, and today, stay raw."""
    return (today - timedelta(days=KEEP_RAW_DAYS)).isoformat()


def plan(con: sqlite3.Connection, root: Path, today: date) -> list[tuple[str, str, list[str]]]:
    """(day, chain, shas) still to pack, oldest day first; each blob with the last day that lists it."""
    cutoff, taken, out = _cutoff(today), set(), []
    for day, chains in _manifests(root):
        for chain, shas in sorted(chains.items(), reverse=True):
            new = [s for s in shas if s not in taken and not _pack_of(con, s)]
            taken.update(new)
            if day < cutoff:
                new = [s for s in new if raw_path(root, s).exists()]
                if new:
                    out.append((day, chain, new))
    return out[::-1]


def _raw_blobs(root: Path) -> Iterator[Path]:
    for a in sorted((root / "blobs").glob("??")):
        for b in a.glob("??"):
            yield from (p for p in b.iterdir() if len(p.name) == 64)


def plan_unlisted(con: sqlite3.Connection, root: Path, today: date) -> list[tuple[str, str, list[str]]]:
    """Raw blobs no manifest lists, by the day they were written."""
    listed = {s for _, chains in _manifests(root) for shas in chains.values() for s in shas}
    by_day: dict[str, list[str]] = {}
    for p in _raw_blobs(root):
        if p.name not in listed and not _pack_of(con, p.name):
            day = date.fromtimestamp(p.stat().st_mtime).isoformat()
            if day < _cutoff(today):
                by_day.setdefault(day, []).append(p.name)
    return [(d, UNLISTED, sorted(s)) for d, s in sorted(by_day.items())]


def removable(con: sqlite3.Connection, root: Path, today: date) -> dict[str, list[str]]:
    """{pack path: shas} with a raw copy still there, none listed by a recent day."""
    recent: set[str] = set()
    for day, chains in _manifests(root):
        if day < _cutoff(today):
            break
        recent.update(s for shas in chains.values() for s in shas)
    out: dict[str, list[str]] = {}
    for p in _raw_blobs(root):  # not the index: it keeps growing, the raw files don't
        if p.name not in recent and (path := _pack_of(con, p.name)):
            out.setdefault(path, []).append(p.name)
    return dict(sorted(out.items()))


def remove_raw(con: sqlite3.Connection, root: Path, today: date, deadline: float = float("inf")) -> tuple[int, int]:
    """Delete raw blobs that a pack holds, after reading that whole pack again."""
    files = freed = 0
    for rel, shas in removable(con, root, today).items():
        if time.monotonic() > deadline:
            break
        try:
            held = {r[0]: r[1:] for r in _scan(root / "packs" / rel)}
        except (PackError, OSError) as e:
            print(f"WARNING {rel}: not removing its raw files: {e}")
            continue
        where = {r[0].hex(): r[1:] for r in con.execute(
            "select b.sha, b.frame_at, b.frame_len, b.at, b.size from blobs b "
            "join packs p on p.id = b.pack_id where p.path = ?", (rel,))}
        for sha in shas:
            if held.get(sha) != where[sha]:
                print(f"WARNING {rel}: index and pack disagree on {sha}, raw file kept")
                continue
            raw = raw_path(root, sha)
            size = raw.stat().st_size
            raw.unlink()
            files, freed = files + 1, freed + size
    return files, freed


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--status", action="store_true")
    ap.add_argument("--reindex", action="store_true")
    ap.add_argument("--remove-raw", action="store_true", help="delete raw blobs whose pack re-verifies")
    ap.add_argument("--unlisted", action="store_true", help="also pack blobs no manifest lists")
    ap.add_argument("--minutes", type=float, help="start no new pack after this long")
    a = ap.parse_args()
    if not (ROOT / "blobs").is_dir():
        sys.exit(f"no archive at {ROOT}")
    today = date.today()
    deadline = time.monotonic() + a.minutes * 60 if a.minutes else float("inf")

    with closing(_index(ROOT)) as con, open(ROOT / "packs" / ".lock", "w") as lock:
        if a.status:
            n, files, raw, packed = con.execute(
                "select count(*), coalesce(sum(files),0), coalesce(sum(raw_bytes),0), coalesce(sum(packed_bytes),0) from packs").fetchone()
            print(f"packed: {n} packs, {files} files, {raw / 1e9:.1f} GB -> {packed / 1e9:.2f} GB")
            todo = plan(con, ROOT, today)
            print(f"to pack: {len(todo)} chain-days, {sum(len(s) for *_, s in todo)} files")
            gone = [raw_path(ROOT, s).stat().st_size for shas in removable(con, ROOT, today).values() for s in shas]
            print(f"raw files already packed, removable with --remove-raw: {len(gone)}, {sum(gone) / 1e9:.1f} GB")
            return 0
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("another pack_archive.py is running")
            return 0
        if added := reindex(con, ROOT):
            print(f"added {added} packs to the index")
        if a.reindex:
            return 0
        if a.remove_raw:
            files, freed = remove_raw(con, ROOT, today, deadline)
            print(f"removed {files} raw files, {freed / 1e9:.1f} GB")
            return 0
        todo = plan(con, ROOT, today) + (plan_unlisted(con, ROOT, today) if a.unlisted else [])
        total_raw = total_packed = done = 0
        for day, chain, shas in todo:
            if time.monotonic() > deadline:
                print(f"time is up, {len(todo) - done} chain-days left for the next run")
                break
            files, raw, packed = pack(con, ROOT, day, chain, shas)
            done, total_raw, total_packed = done + 1, total_raw + raw, total_packed + packed
            print(f"{day} {chain}: {files} files, {raw / 1e6:.1f} -> {packed / 1e6:.2f} MB", flush=True)
        print(f"packed {done} chain-days, {total_raw / 1e9:.2f} GB -> {total_packed / 1e9:.2f} GB; raw files kept")
    return 0


if __name__ == "__main__":
    sys.exit(main())
