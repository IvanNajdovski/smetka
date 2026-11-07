"""Freshness probes: has a chain published today's prices yet?
(docs/chain-freshness.md)

Each probe makes the cheapest request that carries the chain's own
"prices updated at" time and returns it in Skopje time. Only the chains
with a high-confidence stamp have one so far; the others need the
price-change fallback the doc describes.

    uv run freshness.py                 # probe every chain with a probe
    uv run freshness.py kam spar        # just these

Each run appends one line per chain to data/logs/freshness.jsonl, so a week
of hourly runs shows each chain's usual publish time.
"""
import io, json, re, sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pdfplumber

from adapters import ceni_zur, kam, montenegro, ramstore, spar, vero
from adapters.dim import PAGE_URL as DIM_PAGE
from adapters.zurmarket import PAGE_URL as ZUR_PAGE
from archiver import TIMEOUT, UA

SKOPJE = ZoneInfo("Europe/Skopje")
LOG = Path(__file__).resolve().parents[2] / "data" / "logs" / "freshness.jsonl"

# the stamps as the chains print them (examples from docs/chain-freshness.md)
_KAM = re.compile(r"ажурирање на цените:\s*(\d{2}\.\d{2}\.\d{4})\s+(\d{1,2}:\d{2}:\d{2})\s*([AP]M)")  # 03.11.2026 5:52:24AM
_RAMSTORE = re.compile(r"ажурирање на цените:\s*(\d{2}\.\d{2}\.\d{4})\s+(\d{1,2}:\d{2})\s*([AP]M)")  # 03.11.2026 4:00AM
_VERO = re.compile(r"Последно ажурирање:\s*(\d{1,2}/\d{1,2}/\d{4})\s+(\d{1,2}:\d{2})")  # 3/11/2026 8:02
_ZUR = re.compile(r"ажурирање:\s*(?:<[^>]+>\s*)*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})")  # 2026-11-03 10:00:02


def _local(text: str, fmt: str) -> datetime:
    return datetime.strptime(text, fmt).replace(tzinfo=SKOPJE)


def _utc(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(SKOPJE)


def parse_kam(text: str) -> datetime | None:
    m = _KAM.search(text)
    return _local(f"{m[1]} {m[2]} {m[3]}", "%d.%m.%Y %I:%M:%S %p") if m else None


def parse_ramstore(text: str) -> datetime | None:
    m = _RAMSTORE.search(text)
    return _local(f"{m[1]} {m[2]} {m[3]}", "%d.%m.%Y %I:%M %p") if m else None


def parse_vero(text: str) -> datetime | None:
    m = _VERO.search(text)
    return _local(f"{m[1]} {m[2]}", "%d/%m/%Y %H:%M") if m else None


def parse_zur(text: str) -> datetime | None:
    m = _ZUR.search(text)
    return _local(m[1], "%Y-%m-%d %H:%M:%S") if m else None


# KAM prints the stamp per store, and one store's list can stop updating
# (store 73, first in the roster, stuck at 2026-11-04 while the rest moved on):
# read a few stores spread over the roster and take the middle stamp, so one
# stuck store can't hold the chain back and one early store can't start it
KAM_SAMPLE = 3


def median_stamp(stamps: list[datetime | None]) -> datetime | None:
    found = sorted(s for s in stamps if s)
    return found[(len(found) - 1) // 2] if found else None


def probe_kam(c: httpx.Client) -> datetime | None:
    # the store list names today's files; each first page prints its stamp
    paths = [f["RelativePath"] for s in kam.list_shops(c) for f in (s.get("ShopFiles") or [])]
    step = max(1, len(paths) // KAM_SAMPLE)
    stamps = []
    for path in paths[::step][:KAM_SAMPLE]:
        with pdfplumber.open(io.BytesIO(c.get(f"{kam.BASE}/{path}").content)) as pdf:
            stamps.append(parse_kam(pdf.pages[0].extract_text() or ""))
    return median_stamp(stamps)


def probe_ramstore(c: httpx.Client) -> datetime | None:
    # a store page is ~7 MB; the stamp sits above the table, so read only the start
    slug = ramstore.list_stores(c)[0]["external_id"]
    head = b""
    with c.stream("GET", f"{ramstore.BASE}/marketi/{slug}/") as r:
        for chunk in r.iter_bytes():
            head += chunk
            if (found := parse_ramstore(head.decode("utf-8", "ignore"))) or len(head) > 2_000_000:
                return found
    return None


def probe_vero(c: httpx.Client) -> datetime | None:
    store = vero.list_stores(c)[0]["external_id"]
    return parse_vero(c.get(f"{vero.BASE}/{store}_1.html").text)


def probe_montenegro(c: httpx.Client) -> datetime | None:
    oe = montenegro.list_stores(c)[0]["external_id"]
    r = c.get(f"{montenegro.API}/products", params={"oe": oe, "page": 1, "limit": 1, "search": ""})
    ts = r.json().get("timestamp")
    return _utc(ts) if ts else None


def probe_zurmarket(c: httpx.Client) -> datetime | None:
    return parse_zur(c.get(ZUR_PAGE).text)


def probe_dim(c: httpx.Client) -> datetime | None:
    return parse_zur(c.get(DIM_PAGE).text)


def probe_spar(c: httpx.Client) -> datetime | None:
    # one call lists every store with its updated_at; the latest is the list's time
    stores = c.get(f"{spar.API}/pricelists-web").json()["data"]
    stamps = [s["updated_at"] for s in stores if s.get("active") and s.get("updated_at")]
    return _utc(max(stamps)) if stamps else None


PROBES = {
    "kam": probe_kam, "ramstore": probe_ramstore, "vero": probe_vero, "montenegro": probe_montenegro,
    "zurmarket": probe_zurmarket, "dim": probe_dim, "spar": probe_spar,
}


def probe(chains: list[str] | None = None) -> list[dict]:
    """[{chain, as_of, fresh, error}] for each chain with a probe; `fresh`
    means the chain's stamp is from today (Skopje)."""
    now = datetime.now(SKOPJE)
    out = []
    with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT, follow_redirects=True) as c:
        for slug, fn in PROBES.items():
            if chains and slug not in chains:
                continue
            row = {"at": now.isoformat(timespec="seconds"), "chain": slug, "as_of": None, "fresh": False, "error": None}
            try:
                as_of = fn(c)
                if as_of is None:
                    row["error"] = "stamp not found"
                else:
                    row["as_of"] = as_of.isoformat(timespec="seconds")
                    row["fresh"] = as_of.date() == now.date()
            except Exception as e:  # noqa: BLE001 — one chain's outage mustn't stop the rest
                row["error"] = f"{type(e).__name__}: {e}"[:200]
            out.append(row)
    return out


def main() -> None:
    rows = probe(sys.argv[1:] or None)
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    for r in rows:
        state = "ERROR " + r["error"] if r["error"] else ("fresh" if r["fresh"] else "not yet today")
        print(f"{r['chain']:11} {r['as_of'] or '-':25} {state}")


if __name__ == "__main__":
    main()
