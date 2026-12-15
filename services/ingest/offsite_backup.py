"""Off-site copy of the nightly database dump: encrypted, to a private R2 bucket.

The nightly gold run (run_gold_daily.sh) dumps the NAS database to
data/db-snapshots/ on the NAS itself, so a NAS failure would take the dumps
with it. This uploads the newest dump, encrypted with BACKUP_PASSPHRASE, to
BACKUP_R2_BUCKET and prunes old copies (newest 7, one per week for 4 weeks,
one per month for 6 months: ~17 copies).

The dumps hold account data (emails, password hashes, shopping lists), so:
the bucket must be private (never the images bucket, which img.smetka.mk
serves publicly), and nothing leaves the NAS unencrypted. Encryption: a key
from the passphrase (scrypt, random salt per file), then AES-256-GCM in 4 MiB
chunks, each chunk's number and "last" flag authenticated, so a cut-short or
reordered file fails to decrypt. Keep the passphrase outside the NAS and
GitHub too (a password manager): without it the copies can't be read.

    uv run python offsite_backup.py                  # upload the newest dump, prune
    uv run python offsite_backup.py --file X.dump    # upload this dump
    uv run python offsite_backup.py --list           # what the bucket holds
    uv run python offsite_backup.py --fetch KEY --out restore.dump   # download + decrypt
    uv run python offsite_backup.py --decrypt X.dump.enc --out restore.dump

Settings (worker env): BACKUP_R2_BUCKET, BACKUP_PASSPHRASE; optional
BACKUP_R2_ACCESS_KEY_ID / BACKUP_R2_SECRET_ACCESS_KEY for a token that can
reach that bucket (default: the CLOUDFLARE_R2_* ones), CLOUDFLARE_R2_ACCOUNT_ID.
Without the bucket or passphrase it prints a warning and exits 0.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import struct
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt

ROOT = Path(__file__).resolve().parents[2]
SNAPSHOTS = ROOT / "data" / "db-snapshots"
MAGIC = b"SMETKABK1"
CHUNK = 4 * 1024 * 1024
SCRYPT_N, SCRYPT_R, SCRYPT_P = 2**15, 8, 1
PREFIX = "db/"
KEY_RE = re.compile(r"(\d{8})T(\d{6})Z")
KEEP_DAILY, KEEP_WEEKLY, KEEP_MONTHLY = 7, 4, 6


def _key(passphrase: str, salt: bytes) -> bytes:
    return Scrypt(salt=salt, length=32, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P).derive(passphrase.encode())


def _nonce(i: int) -> bytes:
    return struct.pack(">IQ", 0, i)  # the key is new for every file, so a counter is a safe nonce


def _aad(i: int, last: bool) -> bytes:
    return MAGIC + struct.pack(">Q?", i, last)


def encrypt_file(src: Path, dst: Path, passphrase: str) -> str:
    """Encrypt src into dst; returns the plain file's sha256."""
    salt = os.urandom(16)
    aes = AESGCM(_key(passphrase, salt))
    sha = hashlib.sha256()
    with open(src, "rb") as f, open(dst, "wb") as out:
        out.write(MAGIC + salt)
        i, chunk = 0, f.read(CHUNK)
        while True:
            nxt = f.read(CHUNK)
            last = not nxt
            sha.update(chunk)
            ct = aes.encrypt(_nonce(i), chunk, _aad(i, last))
            out.write(struct.pack(">I", len(ct)) + ct)
            if last:
                break
            i, chunk = i + 1, nxt
    return sha.hexdigest()


def decrypt_file(src: Path, dst: Path, passphrase: str) -> str:
    """Decrypt src into dst (raises on a wrong passphrase or a damaged file); returns sha256."""
    sha = hashlib.sha256()
    with open(src, "rb") as f, open(dst, "wb") as out:
        head = f.read(len(MAGIC) + 16)
        if not head.startswith(MAGIC):
            raise ValueError("not an off-site backup file")
        aes = AESGCM(_key(passphrase, head[len(MAGIC):]))
        i = 0
        while True:
            n = f.read(4)
            if len(n) < 4:
                raise ValueError("file ends before its last chunk: cut short")
            ct = f.read(struct.unpack(">I", n)[0])
            last = f.peek(1)[:1] == b""  # nothing after this chunk
            plain = aes.decrypt(_nonce(i), ct, _aad(i, last))
            sha.update(plain)
            out.write(plain)
            if last:
                return sha.hexdigest()
            i += 1


def stamp(key: str) -> datetime | None:
    m = KEY_RE.search(key)
    return datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc) if m else None


def to_keep(keys: list[str]) -> set[str]:
    """Newest KEEP_DAILY, then the newest of each of the last KEEP_WEEKLY ISO
    weeks and KEEP_MONTHLY months that hold a copy. Unnamed keys are kept."""
    dated = sorted(((stamp(k), k) for k in keys if stamp(k)), reverse=True)
    keep = {k for k in keys if not stamp(k)}
    keep |= {k for _, k in dated[:KEEP_DAILY]}
    for period, count in ((lambda d: d.isocalendar()[:2], KEEP_WEEKLY), (lambda d: (d.year, d.month), KEEP_MONTHLY)):
        seen: list = []
        for d, k in dated:
            p = period(d)
            if p not in seen:
                if len(seen) == count:
                    break
                seen.append(p)
                keep.add(k)
    return keep


def _client():
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=f"https://{os.environ['CLOUDFLARE_R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ.get("BACKUP_R2_ACCESS_KEY_ID") or os.environ["CLOUDFLARE_R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ.get("BACKUP_R2_SECRET_ACCESS_KEY") or os.environ["CLOUDFLARE_R2_SECRET_ACCESS_KEY"],
        region_name="auto",
        config=Config(retries={"max_attempts": 5, "mode": "standard"}),
    )


def _list(s3, bucket: str) -> list[dict]:
    out = []
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=PREFIX):
        out += page.get("Contents", [])
    return out


def newest_dump() -> Path | None:
    dumps = sorted(SNAPSHOTS.glob("*.dump"), key=lambda p: p.stat().st_mtime)
    return dumps[-1] if dumps else None


def upload(src: Path, bucket: str, passphrase: str) -> None:
    from boto3.s3.transfer import TransferConfig

    s3 = _client()
    ts = stamp(src.name) or datetime.fromtimestamp(src.stat().st_mtime, timezone.utc)
    key = f"{PREFIX}{ts:%Y/%m}/smetka-{ts:%Y%m%dT%H%M%SZ}.dump.enc"
    with tempfile.TemporaryDirectory(dir=SNAPSHOTS) as tmp:
        enc = Path(tmp) / "backup.enc"
        sha = encrypt_file(src, enc, passphrase)
        size = enc.stat().st_size
        s3.upload_file(str(enc), bucket, key, ExtraArgs={"Metadata": {"sha256": sha, "source": src.name}},
                       Config=TransferConfig(multipart_chunksize=64 * 1024 * 1024))
    got = s3.head_object(Bucket=bucket, Key=key)["ContentLength"]
    if got != size:
        raise RuntimeError(f"uploaded {key} is {got} bytes, expected {size}")
    print(f"uploaded {src.name} -> {bucket}/{key} ({size / 1e6:.0f} MB, sha256 {sha[:12]})")

    objs = _list(s3, bucket)
    keep = to_keep([o["Key"] for o in objs])
    gone = [o["Key"] for o in objs if o["Key"] not in keep]
    for k in gone:
        s3.delete_object(Bucket=bucket, Key=k)
    print(f"bucket holds {len(keep)} copies ({sum(o['Size'] for o in objs if o['Key'] in keep) / 1e9:.1f} GB); pruned {len(gone)}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--file", type=Path, help="dump to upload (default: the newest in data/db-snapshots)")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--fetch", metavar="KEY", help="download this key and decrypt it to --out")
    ap.add_argument("--decrypt", type=Path, metavar="FILE", help="decrypt a downloaded .enc file to --out")
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()

    bucket, passphrase = os.environ.get("BACKUP_R2_BUCKET"), os.environ.get("BACKUP_PASSPHRASE")
    if a.decrypt:
        if not (passphrase and a.out):
            sys.exit("--decrypt needs --out and BACKUP_PASSPHRASE")
        print("sha256", decrypt_file(a.decrypt, a.out, passphrase))
        return 0
    if not (bucket and passphrase):
        print("WARNING: off-site backup not configured (BACKUP_R2_BUCKET, BACKUP_PASSPHRASE): nothing uploaded")
        return 0
    if a.list:
        for o in _list(_client(), bucket):
            print(o["Key"], f"{o['Size'] / 1e6:.0f} MB", o["LastModified"].date())
        return 0
    if a.fetch:
        if not a.out:
            sys.exit("--fetch needs --out")
        s3 = _client()
        enc = a.out.with_suffix(a.out.suffix + ".enc")
        s3.download_file(bucket, a.fetch, str(enc))
        sha = decrypt_file(enc, a.out, passphrase)
        want = s3.head_object(Bucket=bucket, Key=a.fetch)["Metadata"].get("sha256")
        enc.unlink()
        print("sha256", sha, "matches" if sha == want else f"DIFFERS from the upload's {want}")
        return 0 if sha == want else 1
    src = a.file or newest_dump()
    if not src:
        sys.exit(f"no dump in {SNAPSHOTS}")
    upload(src, bucket, passphrase)
    return 0


if __name__ == "__main__":
    sys.exit(main())
