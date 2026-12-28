#!/usr/bin/env python3
"""
Opening hours per store and weekday, from the chain's own data ('site') and
from Google Places ('google'), side by side in store_opening_hours (migration
0100), with a comparison for a person. On demand only, one chain at a time.

Chain sources (add one per chain as its site is checked):
  - kam: the store roster (POST ShopsWeb/LoadShopList): WorkingHours is
    Monday-Saturday, SundayWorkingHours Sunday ("неработен ден" = closed).
  - ramstore: /marketi/, each store's "Работно време" ("пон-саб 08:00 – 22:00
    недела: 10:00 – 20:00"); a day it doesn't name stays unknown (29 of 36
    stores name no Sunday, 2026-12-11), so Google's word decides it.
  - zegin: the two pharmacy pages, "Понеделник-Петок: 07:00 - 21:00", Сабота,
    Недела ("/" = closed), matched on the price list's number. The same time
    twice ("07:00 - 07:00") is round the clock. Its holiday hours stay in raw.
  - dm_mk: dm's store service, by its store ids; a day it leaves out is closed.
  - spar: none, its site's work_hours are empty (2026-12-28); Google only.

Google: a store with stores.google_place_id gets one Place Details request;
any other is found by google_store_locations.py's search and matching rules
(the place must be unambiguous). Both ask for regularOpeningHours and
businessStatus, a pricier Places field, so responses are cached in
data/cache/google_places_hours/ (a rerun sends nothing new) and the run stops
at the key's daily cap. Apply also stamps stores.business_status (unless a
person set it: business_status_manual) and fills an empty google_place_id; it
never moves a pin.

The report (data/logs/store_hours_<chain>_<ts>.md) lists per store: agree,
differ (which days), only one source, Google closed/unmatched.

Run:
    uv run store_hours.py --chain kam               # dry run: read both, compare
    uv run store_hours.py --chain kam --no-google   # the chain's data only, no requests
    uv run store_hours.py --chain kam --apply
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import time
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import httpx
from dotenv import load_dotenv

import db
from google_store_locations import RADIUS_M, km, pick, query_for

load_dotenv()
ROOT = (Path(__file__).resolve().parent / "../..").resolve()
CACHE_DIR = ROOT / "data/cache/google_places_hours"
LOG_DIR = ROOT / "data/logs"
SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
DETAILS_URL = "https://places.googleapis.com/v1/places/{}"
HOURS_FIELDS = "regularOpeningHours,businessStatus,id,displayName,formattedAddress,location"
SEARCH_FIELDS = ",".join(f"places.{f}" for f in HOURS_FIELDS.split(","))

# words a chain writes for a closed day
CLOSED_RE = re.compile(r"неработ|затворен|не\s*работи|closed|zatvoren", re.I)
# one time: "8", "08:00", "7.30", "17.:00" (a stray dot), "21,30"
_T = r"(\d{1,2})(?:\s*[:.,]\s*\.?\s*(\d{2}))?"
SPAN_RE = re.compile(rf"{_T}\s*(?:-|–|—|до|to|\s)\s*{_T}")


@dataclass(frozen=True)
class Period:
    opens: str  # HH:MM
    closes: str  # HH:MM, 24:00 = until midnight


# a weekday's hours: a tuple of periods, () = closed
TDay = tuple[Period, ...]


def _hhmm(h: str, m: str | None) -> str | None:
    hour, minute = int(h), int(m or 0)
    if hour > 24 or minute > 59 or (hour == 24 and minute):
        return None
    return f"{hour:02d}:{minute:02d}"


def parse_day(text: str | None) -> TDay | None:
    """One day's text from a chain: "08:00 - 21:30" -> (08:00-21:30,),
    "неработен ден" -> () (closed), anything unreadable -> None. A second span
    ("08-14 и 17-21") is a second period."""
    if not text or not text.strip():
        return None
    if CLOSED_RE.search(text):
        return ()
    periods = []
    for m in SPAN_RE.finditer(text):
        o, c = _hhmm(m.group(1), m.group(2)), _hhmm(m.group(3), m.group(4))
        if not o or not c:
            return None
        if c == "00:00":
            c = "24:00"
        if c <= o:
            return None
        periods.append(Period(o, c))
    return tuple(periods) or None


def google_week(hours: dict | None) -> dict[int, TDay] | None:
    """Places regularOpeningHours -> {ISO weekday: periods}; a day Google lists
    no period for is closed. None when Google has no hours. Open around the
    clock is one period 00:00-24:00 every day; a close after midnight is
    kept as 24:00 (no grocery here closes later, and the day is what counts)."""
    if not hours or not hours.get("periods"):
        return None
    week: dict[int, list[Period]] = {d: [] for d in range(1, 8)}
    for p in hours["periods"]:
        o = p.get("open") or {}
        iso = o.get("day", 0) or 7
        if "close" not in p:
            return {d: (Period("00:00", "24:00"),) for d in range(1, 8)}
        c = p["close"]
        opens = f'{o.get("hour", 0):02d}:{o.get("minute", 0):02d}'
        closes = f'{c.get("hour", 0):02d}:{c.get("minute", 0):02d}'
        if c.get("day") != o.get("day") or closes <= opens:
            closes = "24:00"
        week[iso].append(Period(opens, closes))
    return {d: tuple(sorted(ps, key=lambda x: x.opens)) for d, ps in week.items()}


def fmt(day: TDay | None) -> str:
    if day is None:
        return "?"
    return "closed" if not day else ", ".join(f"{p.opens}-{p.closes}" for p in day)


# --- the chains' own data ----------------------------------------------------

# Macedonian day names and their usual shortenings -> ISO weekday
_DAY_WORDS = [
    (r"пон(?:еделник)?", 1), (r"вто(?:рник)?", 2), (r"сре(?:да)?", 3), (r"чет(?:врток)?", 4),
    (r"пет(?:ок)?", 5), (r"саб(?:ота)?", 6), (r"нед(?:ела)?", 7),
]
_DAY_RE = "|".join(f"(?:{w})" for w, _ in _DAY_WORDS)
_DAYS_SPAN_RE = re.compile(rf"({_DAY_RE})\.?(?:\s*[-–]\s*({_DAY_RE})\.?)?\s*:?\s*", re.I)


def _day_no(word: str) -> int:
    for pat, n in _DAY_WORDS:
        if re.fullmatch(pat, word, re.I):
            return n
    raise ValueError(word)


def parse_week_text(text: str) -> dict[int, TDay | None]:
    """'пон-саб 08:00 – 22:00 недела: 10:00 – 20:00' -> {1..6: 08-22, 7: 10-20}.
    A day range ('пон-саб') or a single day, each followed by its hours (or
    a closed word); days the text doesn't name are left out (unknown)."""
    week: dict[int, TDay | None] = {}
    marks = list(_DAYS_SPAN_RE.finditer(text))
    for i, m in enumerate(marks):
        start = _day_no(m.group(1))
        end = _day_no(m.group(2)) if m.group(2) else start
        hours = parse_day(text[m.end(): marks[i + 1].start() if i + 1 < len(marks) else len(text)])
        for d in range(start, end + 1):
            week[d] = hours
    return week


def ramstore_site() -> dict[str, tuple[dict[int, TDay | None], str]]:
    """external_id (the store's slug) -> ({weekday: hours}, raw text) from /marketi/."""
    from bs4 import BeautifulSoup
    from adapters import ramstore
    with httpx.Client(timeout=60, headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True) as client:
        resp = client.get(ramstore.STORE_LIST_URL)
        resp.raise_for_status()
    out = {}
    for div in BeautifulSoup(resp.text, "lxml").find_all("div", class_="store"):
        button = div.find("button")
        m = re.search(r"location\.href='([^']+)'", (button.get("onclick") or "") if button else "")
        text = div.get_text(" ", strip=True)
        h = re.search(r"Работно време:?\s*(.*?)(?:Види Цени|$)", text)
        if not m or not h:
            continue
        raw = h.group(1).strip()
        out[m.group(1).rstrip("/").rsplit("/", 1)[-1]] = (parse_week_text(raw), raw)
    return out

def kam_site() -> dict[str, tuple[dict[int, TDay | None], str]]:
    """external_id -> ({weekday: hours}, raw text) from KAM's roster."""
    from adapters import kam
    with httpx.Client(timeout=60, headers={"User-Agent": "Mozilla/5.0"}) as client:
        roster = kam.list_shops(client)
    out = {}
    for shop in roster:
        week_raw, sun_raw = shop.get("WorkingHours"), shop.get("SundayWorkingHours")
        week, sun = parse_day(week_raw), parse_day(sun_raw)
        days = {d: week for d in range(1, 7)} | {7: sun}
        out[str(shop["Id"])] = (days, f"пон-саб {week_raw or '-'}; нед {sun_raw or '-'}")
    return out


def zegin_week(text: str) -> dict[int, TDay | None]:
    """'Понеделник-Петок: 07:00 - 21:00 Сабота: 08:00 - 21:00 Недела: / Празници: /'"""
    week: dict[int, TDay | None] = {}
    text = text.split("Празници")[0]
    for m in re.finditer(r"([А-Яа-яЃѓЌќЏџЉљЊњЈјЅѕ]+(?:-[А-Яа-яЈј]+)?):\s*(/|[\d:.\s–-]+)", text):
        hours = m.group(2).strip()
        times = re.findall(r"\d{1,2}:\d{2}", hours)
        if hours == "/":
            day: TDay | None = ()
        elif len(times) == 2 and times[0] == times[1]:
            day = (Period("00:00", "24:00"),)
        else:
            day = parse_day(hours)
        first, _, last = m.group(1).partition("-")
        for d in range(_day_no(first), _day_no(last or first) + 1):
            week[d] = day
    return week


def zegin_site() -> dict[str, tuple[dict[int, TDay | None], str]]:
    """external_id (the price list's number) -> ({weekday: hours}, raw text)."""
    from bs4 import BeautifulSoup
    from site_store_pins import ZEGIN_PAGES, ZEGIN_PDF
    out = {}
    with httpx.Client(timeout=60, headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True) as client:
        for url in ZEGIN_PAGES:
            resp = client.get(url)
            resp.raise_for_status()
            for block in BeautifulSoup(resp.text, "lxml").find_all(attrs={"role": "article"}):
                pdf = block.find("a", href=ZEGIN_PDF)
                text = " ".join(block.get_text(" ").split())
                h = re.search(r"Работно време:\s*(.*?)\s*(?:Договор|Ценовник|Прикажи|$)", text)
                if pdf and h and h.group(1):
                    out[ZEGIN_PDF.search(pdf["href"]).group(1)] = (zegin_week(h.group(1)), h.group(1))
    return out


DM_STORES_URL = "https://store-data-service.services.dmtech.com/stores/bbox/42.4,20.4,40.8,23.1"


def dm_week(hours: list[dict]) -> dict[int, TDay | None]:
    """dm lists the days it opens; one it leaves out is closed."""
    week: dict[int, TDay | None] = {d: () for d in range(1, 8)}
    for h in hours:
        week[h["weekDay"]] = tuple(Period(r["opening"], "24:00" if r["closing"] == "00:00" else r["closing"])
                                   for r in h["timeRanges"])
    return week


def dm_site() -> dict[str, tuple[dict[int, TDay | None], str]]:
    """external_id (dm's store id, "M005") -> ({weekday: hours}, raw text)."""
    resp = httpx.get(DM_STORES_URL, timeout=60, headers={"User-Agent": "Mozilla/5.0"})
    resp.raise_for_status()
    return {s["storeId"]: (dm_week(s["openingHours"]), json.dumps(s["openingHours"]))
            for s in resp.json()["stores"] if s["countryCode"] == "MK" and s.get("openingHours")}


SITE_SOURCES = {"kam": kam_site, "ramstore": ramstore_site, "zegin": zegin_site, "dm_mk": dm_site}


# --- Google -----------------------------------------------------------------

class PlacesHours:
    def __init__(self) -> None:
        key = os.environ.get("GOOGLE_API_KEY")
        if not key:
            raise SystemExit("GOOGLE_API_KEY is not set in services/ingest/.env")
        self.client = httpx.Client(headers={"X-Goog-Api-Key": key}, timeout=30)
        self.sent = 0
        # each method has its own daily quota: a spent search leaves the details
        self.spent: set[str] = set()

    def _cached(self, key: str, send) -> dict | None:
        method = key.partition(":")[0]
        path = CACHE_DIR / (hashlib.sha256(key.encode()).hexdigest()[:24] + ".json")
        if path.exists():
            return json.loads(path.read_text())
        if method in self.spent:
            return None
        time.sleep(0.2)
        r = send()
        self.sent += 1
        if r.status_code == 429:
            print(f"Google's {method} quota is spent after {self.sent - 1} new request(s); the rest waits for a rerun")
            self.spent.add(method)
            return None
        if r.status_code == 403:
            raise SystemExit(f"Google answered 403: {r.text[:200]}")
        if method == "details" and r.status_code in (400, 404):
            print(f"Google knows no place {key} (damaged or retired id)")
            return {}
        r.raise_for_status()
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        path.write_text(r.text)
        return r.json()

    def details(self, place_id: str) -> dict | None:
        return self._cached(f"details:{place_id}", lambda: self.client.get(
            DETAILS_URL.format(place_id), params={"languageCode": "mk"},
            headers={"X-Goog-FieldMask": HOURS_FIELDS}))

    def search(self, text: str, center: tuple[float, float] | None, radius_m: int) -> list[dict] | None:
        body: dict = {"textQuery": text, "regionCode": "MK", "languageCode": "mk", "pageSize": 20}
        if center:
            body["locationBias"] = {"circle": {"center": {"latitude": center[0], "longitude": center[1]},
                                               "radius": float(radius_m)}}
        d = self._cached("search:" + json.dumps(body, sort_keys=True), lambda: self.client.post(
            SEARCH_URL, json=body, headers={"X-Goog-FieldMask": SEARCH_FIELDS}))
        return None if d is None else d.get("places", [])


def google_for(places: PlacesHours, s: dict, stores: list[dict]) -> tuple[dict | None, str]:
    """(place, how) for one store: its saved place id, else an unambiguous search hit."""
    if s["place_id"]:
        d = places.details(s["place_id"])
        if d is None:
            return None, "not_sent"
        if d:
            return d, "place_id"
        # an id Google doesn't know: search as if there were none
    q = query_for(s["chain"], s["name"], s["address"], s["city"])
    if not q:
        return None, "no_query"
    center = (s["lat"], s["lng"]) if s["lat"] is not None else None
    radius = RADIUS_M.get(s["conf"], 12000)
    results = places.search(q, center, radius)
    if results is None:
        return None, "not_sent"
    area = sum(1 for o in stores if o["lat"] is not None and center and km(center, (o["lat"], o["lng"])) <= radius / 1000) or 1
    hit, _conf, rule, _cands = pick(s, results, area)
    return hit, rule


# --- run --------------------------------------------------------------------

def compare(site: dict[int, TDay | None] | None, google: dict[int, TDay] | None) -> tuple[str, list[int]]:
    if not site or all(v is None for v in site.values()):
        return ("google_only" if google else "neither"), []
    if not google:
        return "site_only", []
    diff = [d for d in range(1, 8) if site.get(d) is not None and site[d] != google[d]]
    return ("differ" if diff else "agree"), diff


NOT_A_STORE_RE = re.compile(r"рециклир|recycl|банкомат|\batm\b|паркинг|parking", re.I)


def hold_doubtful(out: list[dict]) -> None:
    """Drops Google's answer, in place, where the place isn't surely that
    store: a machine inside it (Tinex Лиса was linked to a recycling machine),
    or one place claimed by several of our stores (at least one is wrong)."""
    claims = Counter(e["g_place_id"] for e in out if e.get("g_place_id"))
    for e in out:
        if not e.get("g_place_id"):
            continue
        if NOT_A_STORE_RE.search(e.get("g_name") or ""):
            e["g_how"] = "not_a_store"
        elif claims[e["g_place_id"]] > 1:
            e["g_how"] = "shared_place"
        else:
            continue
        e["g_place_id"] = e["g_status"] = e["g_week"] = None


def run(chain: str, apply: bool, use_google: bool, limit: int | None) -> None:
    if chain not in SITE_SOURCES and not use_google:
        raise SystemExit(f"no site source for {chain} yet; run with Google")
    conn = db.connect()
    rows = conn.execute(
        """select s.id, c.slug, s.external_id, s.name, s.address, s.city, s.lat, s.lng, s.geocode_confidence,
                  s.google_place_id
           from stores s join chains c on c.id = s.chain_id
           where c.slug = %s and not s.excluded_from_comparison
             and coalesce(s.business_status, '') <> 'CLOSED_PERMANENTLY'
             -- the stores the site shows: a nationally priced chain's map-only branches
             and (s.locator_only or not exists (
               select 1 from stores l where l.chain_id = s.chain_id and l.locator_only))
           order by s.name""",
        (chain,),
    ).fetchall()
    stores = [{"id": str(r[0]), "chain": r[1], "external_id": r[2], "name": r[3], "address": r[4], "city": r[5],
               "lat": float(r[6]) if r[6] is not None else None, "lng": float(r[7]) if r[7] is not None else None,
               "conf": float(r[8]) if r[8] is not None else None, "place_id": r[9]} for r in rows]
    if limit:
        stores = stores[:limit]
    site = SITE_SOURCES[chain]() if chain in SITE_SOURCES else {}
    places = PlacesHours() if use_google else None
    out = []
    for s in stores:
        site_week, site_raw = site.get(s["external_id"], (None, None))
        e = {**s, "site": site_week, "site_raw": site_raw}
        if places:
            place, how = google_for(places, s, stores)
            e["g_how"] = how
            if place:
                e |= {"g_place_id": place.get("id"), "g_name": (place.get("displayName") or {}).get("text"),
                      "g_address": place.get("formattedAddress"), "g_status": place.get("businessStatus"),
                      "g_week": google_week(place.get("regularOpeningHours")),
                      "g_raw": "; ".join((place.get("regularOpeningHours") or {}).get("weekdayDescriptions", []))}
        out.append(e)
    hold_doubtful(out)
    for e in out:
        e["verdict"], e["diff_days"] = compare(e["site"], e.get("g_week"))

    if apply:
        for e in out:
            for source, week, raw in (("site", e["site"], e["site_raw"]), ("google", e.get("g_week"), e.get("g_raw"))):
                if not week or all(v is None for v in week.values()):
                    continue
                conn.execute("delete from store_opening_hours where store_id = %s and source = %s", (e["id"], source))
                for d, day in week.items():
                    if day is None:
                        continue
                    for i, p in enumerate(day or [None]):
                        conn.execute(
                            """insert into store_opening_hours (store_id, source, weekday, period, opens, closes, raw)
                               values (%s, %s, %s, %s, %s, %s, %s)""",
                            (e["id"], source, d, i, p.opens if p else None, p.closes if p else None, raw),
                        )
            if e.get("g_place_id"):
                # a status a person set on the admin's chain page stays, and a
                # store with a price list this week isn't "closed permanently"
                conn.execute(
                    """update stores set google_place_id = coalesce(google_place_id, %(pid)s),
                              business_status = case when business_status_manual or (%(st)s = 'CLOSED_PERMANENTLY' and exists (
                                  select 1 from store_days d where d.store_no = stores.store_no and d.day > current_date - 7))
                                  then business_status else %(st)s end,
                              business_status_checked_at = case when business_status_manual
                                  then business_status_checked_at else now() end
                       where id = %(id)s""",
                    {"pid": e["g_place_id"], "st": e.get("g_status"), "id": e["id"]},
                )
        conn.commit()

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    counts: dict[str, int] = {}
    for e in out:
        counts[e["verdict"]] = counts.get(e["verdict"], 0) + 1
    names = {1: "пон", 2: "вто", 3: "сре", 4: "чет", 5: "пет", 6: "саб", 7: "нед"}
    lines = [f"# Store hours: {chain} ({'applied' if apply else 'dry run'}, {ts})", "",
             f"{len(out)} stores: " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items()))
             + (f"; {places.sent} Google requests" if places else ""), ""]
    for verdict in ("differ", "site_only", "google_only", "neither", "agree"):
        group = [e for e in out if e["verdict"] == verdict]
        if not group:
            continue
        lines += [f"## {verdict} ({len(group)})", ""]
        for e in group:
            head = f"- **{e['name']}** ({e['external_id']})"
            if e.get("g_status") and e["g_status"] != "OPERATIONAL":
                head += f" — Google: {e['g_status']}"
            if e.get("g_how") and not e.get("g_place_id"):
                head += f" — Google: {e['g_how']}"
            lines.append(head)
            if verdict == "differ":
                for d in e["diff_days"]:
                    lines.append(f"  - {names[d]}: site {fmt(e['site'][d])} / Google {fmt(e['g_week'][d])}")
            elif verdict != "agree":
                lines.append(f"  - site: {e['site_raw'] or '-'}")
                if e.get("g_raw"):
                    lines.append(f"  - Google: {e['g_raw']}")
        lines.append("")
    md = LOG_DIR / f"store_hours_{chain}_{ts}.md"
    md.write_text("\n".join(lines))
    (LOG_DIR / f"store_hours_{chain}_{ts}.json").write_text(json.dumps(
        out, ensure_ascii=False, indent=1, default=lambda o: o.__dict__ if isinstance(o, Period) else str(o)))
    print(f"{'applied' if apply else 'dry run'}: {counts}" + (f"; {places.sent} Google requests" if places else "")
          + f"\nreport {md}")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--chain", required=True)
    p.add_argument("--apply", action="store_true", help="write store_opening_hours and Google's status")
    p.add_argument("--no-google", action="store_true", help="the chain's own data only (no requests)")
    p.add_argument("--limit", type=int)
    a = p.parse_args()
    run(a.chain, a.apply, not a.no_google, a.limit)
