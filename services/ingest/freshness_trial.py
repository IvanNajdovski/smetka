"""Trial (Nov 2026): could Viola, Stokomak and Zito start at 10:05 instead of
11:00? Their site (proverkanaceni.mk) prints no real update time (its
"последно ажурирање" stamp is the time the page was rendered), so the only
way to know is to compare: the API scheduler runs `fetch` at 10:05 and
`compare` after run_daily.py ends.

    uv run freshness_trial.py fetch     # 10:05: biggest, median and smallest store per chain, every page
    uv run freshness_trial.py compare [YYYY-MM-DD]

`fetch` takes the biggest, median and smallest store (by pages) in yesterday's manifest and
stores the pages like the archiver does (content-addressed blobs), listed
in data/logs/freshness_trial_<date>.json. `compare` parses them and the same
stores' pages from the 11:00 run and from yesterday, compares the rows
(name, price, regular price, promo), never the bytes (every page carries
the render time), and appends a verdict per store to
data/logs/freshness_trial.md:
  same as 11:00            -> 10:05 already had today's list
  same as yesterday only   -> 10:05 was still yesterday's list
  neither                  -> the list changed after 10:05 too (or is mid-update)
"""

import json
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import httpx

import archiver
import pack_archive
from adapters import stokomak
from parsers import stokomak as parser

CHAINS = {"viola": "https://viola.proverkanaceni.mk", "stokomak": stokomak.BASE, "zito": "https://zito.proverkanaceni.mk"}
LOGS = Path(__file__).resolve().parents[2] / "data" / "logs"
MANIFESTS = archiver.MANIFESTS


def _manifest(day: date) -> dict:
    path = MANIFESTS / f"{day.isoformat()}.json"
    return json.loads(path.read_text())["chains"] if path.exists() else {}


def _pages_by_store(entry: dict) -> dict[str, list[dict]]:
    """manifest files of one chain grouped by store, in page order"""
    out: dict[str, list[dict]] = {}
    for f in entry.get("files", []):
        store = f["label"].split("&")[0].removeprefix("store=")
        out.setdefault(store, []).append(f)
    return out


def sample_stores(chain: str, day: date) -> list[str]:
    """The biggest, the median and the smallest store (by pages in the newest
    earlier manifest): a chain that uploads store by store shows up as one
    store updated at 10:05 and another not. Small stores cost a few pages."""
    for back in range(1, 8):
        stores = _pages_by_store(_manifest(day - timedelta(days=back)).get(chain, {}))
        if stores:
            ranked = sorted(stores, key=lambda s: -len(stores[s]))
            # the smallest store that lists anything (Zito's store 96 lists nothing)
            small = next((st for st in reversed(ranked) if _rows([f["sha256"] for f in stores[st]])), ranked[-1])
            return list(dict.fromkeys([ranked[0], ranked[len(ranked) // 2], small]))
    return []


def fetch(day: date) -> Path:
    out: dict = {"date": day.isoformat(), "chains": {}}
    with httpx.Client(headers={"User-Agent": archiver.UA}, timeout=archiver.TIMEOUT, follow_redirects=True) as client:
        for chain, base in CHAINS.items():
            out["chains"][chain] = {}
            for store in sample_stores(chain, day):
                first = f"{base}/?org={store}&search=&perPage={stokomak.PER_PAGE}&page=1"
                html = archiver.fetch(client, first)
                m = stokomak._TOTAL_ITEMS_RE.search(html.decode("utf-8", "replace"))
                pages = -(-int(m.group(1).replace(",", "")) // stokomak.PER_PAGE) if m else 1
                shas = [archiver.store_blob(html)]
                for page in range(2, pages + 1):
                    time.sleep(archiver.DELAY)
                    shas.append(archiver.store_blob(archiver.fetch(client, first.replace("&page=1", f"&page={page}"))))
                out["chains"][chain][store] = {"fetched_at": datetime.now(timezone.utc).isoformat(), "pages": shas}
                print(f"{chain} store {store}: {len(shas)} page(s)", flush=True)
    path = LOGS / f"freshness_trial_{day:%Y%m%d}.json"
    path.write_text(json.dumps(out, indent=1))
    return path


def _rows(shas: list[str]) -> set[tuple]:
    rows: set[tuple] = set()
    for sha in shas:
        parsed, _ = parser.parse(pack_archive.read_blob(sha, archiver.ROOT))
        rows |= {(r["raw_string"], r["price"], r.get("regular_price"), bool(r.get("is_promo"))) for r in parsed}
    return rows


def compare(day: date) -> str:
    trial = json.loads((LOGS / f"freshness_trial_{day:%Y%m%d}.json").read_text())
    today, before = _manifest(day), _manifest(day - timedelta(days=1))
    lines = [f"\n## {day}"]
    for chain, stores in trial["chains"].items():
        now_pages = _pages_by_store(today.get(chain, {}))
        old_pages = _pages_by_store(before.get(chain, {}))
        for store, got in stores.items():
            early = _rows(got["pages"])
            late = _rows([f["sha256"] for f in now_pages.get(store, [])])
            old = _rows([f["sha256"] for f in old_pages.get(store, [])])
            if not late:
                verdict = "no 11:00 pages to compare"
            elif early == late:
                verdict = "same as 11:00: today's list was out at 10:05" + (" (unchanged from yesterday)" if early == old else "")
            elif early == old:
                verdict = "same as yesterday only: 10:05 was too early"
            else:
                verdict = f"neither: {len(early ^ late)} rows differ from 11:00, {len(early ^ old)} from yesterday"
            fetched = datetime.fromisoformat(got["fetched_at"]).astimezone().strftime("%H:%M")
            lines.append(f"- {chain} store {store} (fetched {fetched}, {len(early)} rows; 11:00 {len(late)}): {verdict}")
    text = "\n".join(lines) + "\n"
    with open(LOGS / "freshness_trial.md", "a") as f:
        f.write(text)
    return text


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    when = datetime.strptime(sys.argv[2], "%Y-%m-%d").date() if len(sys.argv) > 2 else date.today()
    if cmd == "fetch":
        print(fetch(when))
    elif cmd == "compare":
        print(compare(when))
    else:
        raise SystemExit("usage: freshness_trial.py fetch|compare [YYYY-MM-DD]")
