#!/usr/bin/env python3
"""
Geocodes stores that have no coordinates (stores.lat is null) through
OpenStreetMap's Nominatim, for the web chain page's store map. KAM's
coordinates come from its own seed and are never touched.

Most chains publish no street address, only a label ("Киппер 049, Охрид",
Stokomak's "КАРПОШ 2", Zito's "51 КиМ - Велес"), so each store gets the best
of a few queries, tried in order:
  1. a street address (Ramstore, Vero, Tinex, Montenegro) with its town;
  2. the label cleaned of the chain's name and store number, inside Skopje
     first (most labels are Skopje neighbourhoods), then anywhere in MK;
  3. the town alone.
geocode_confidence comes from what the hit is: a street, building or shop
0.9 (only from a street query), a neighbourhood or village 0.6, a town 0.3.
The web shows anything under 0.9 as an approximate location. Stores with
no place at all ("Online", "Company-wide") are skipped.

Nominatim's usage policy: at most 1 request per second, an identifying
User-Agent (a generic app name here, no personal contact), results cached
(data/cache/geocode/, keyed by the query, so a rerun sends nothing new).
Map data © OpenStreetMap contributors (ODbL): the map credits it.

Run:
    uv run geocode_stores.py                    # dry run: the queries for every store
    uv run geocode_stores.py --chain vero --limit 5
    uv run geocode_stores.py --apply
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

import db
from store_towns import real_city, town_in

ROOT = Path(__file__).resolve().parent / "../.."
CACHE_DIR = (ROOT / "data/cache/geocode").resolve()
LOG_DIR = (ROOT / "data/logs").resolve()
NOMINATIM = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE = "https://nominatim.openstreetmap.org/reverse"
USER_AGENT = "smetka-store-geocoder/0.1"
SKOPJE_VIEWBOX = "21.25,42.07,21.62,41.92"  # left,top,right,bottom
NO_PLACE = {"online", "national", "company-wide"}

STREET_RE = re.compile(r"(?i)(^|[\s.,])(ул|бул|улица|булевар)\b\.?|бр\.?\s*\d")
STREET_TYPES = {"road", "house", "building", "shop", "amenity", "house_number", "retail", "commercial"}
AREA_TYPES = {"suburb", "neighbourhood", "quarter", "village", "hamlet", "city_district", "borough",
              "isolated_dwelling", "locality", "square", "residential"}

# chain words and store numbers in front of a label
PREFIX_RES = [
    re.compile(r"^\d+\s+"),  # Zito's "51 КиМ - Велес", Amaro's "01 Продавница"
    re.compile(r"(?i)^(киппер|kipper)\s*\d+\s*[,–-]?\s*"),
    re.compile(r"(?i)^spar\s+m\.?\s*\d+\s*"),
    re.compile(r"(?i)^продавница\s*\d*\s*-?\s*амаро\s*"),
    re.compile(r"(?i)^жито\s+"),
    re.compile(r"(?i)^супер\s+тинекс\s*-\s*"),
    re.compile(r"(?i)^(вера|веро|џамбо|монтенегро|рамстор[eе])\s*\d*\s*"),
    re.compile(r"(?i)^аптека\s+"),
]
ABBREVIATIONS = [
    (re.compile(r"(?i)\bк\.\s*вода\b"), "Кисела Вода"),
    (re.compile(r"(?i)\bѓ\.\s*петров\b"), "Ѓорче Петров"),
    (re.compile(r"(?i)\bкапиштец\b"), "Капиштец"),
]


def clean_label(text: str) -> str:
    """A store label without the chain's name, store number or a trailing
    branch number: "Киппер 049, Охрид" -> "Охрид", "КАРПОШ 2" -> "КАРПОШ"."""
    s = " ".join(text.split())
    for r in PREFIX_RES:
        s = r.sub("", s)
    for r, full in ABBREVIATIONS:
        s = r.sub(full, s)
    s = re.sub(r"\s+\d+$", "", s)  # branch number: "ТЕТОВО 2"
    return s.strip(" ,-")


def clean_street(address: str) -> str:
    """A street address Nominatim can read: "Ул.Ферид Мурати бр.5 Чаир" ->
    "Ферид Мурати 5 Чаир"."""
    s = re.sub(r"(?i)\b(ул|бул|улица|булевар)\b\.?\s*", "", address)
    s = re.sub(r"(?i)\bбр\.?\s*", "", s)
    s = re.sub(r"(?i)/?\s*лок\.?\s*\d+", "", s)
    s = re.sub(r"\([^)]*\)", "", s)  # "(East Gate Mall)"
    s = re.sub(r"(\d+)[A-Za-zА-Яа-я]?(-\d+)?(/\d+)?", r"\1", s)  # 17А, 189-03/1 -> house number
    return " ".join(s.split()).strip(" ,")


def split_place(label: str) -> tuple[str, str | None]:
    """"КиМ - Велес" -> ("КиМ", "Велес"); "Гостивар - Неготино" -> ("Неготино", "Гостивар")
    is not knowable from text alone, so the right side is returned as the town
    only for Zito-style labels whose right side the caller treats as a town."""
    parts = [p.strip() for p in re.split(r"\s+[-–]\s*|\s*[-–]\s+", label) if p.strip()]
    if len(parts) >= 2:
        return parts[0], parts[-1]
    return label, None


def queries(name: str, address: str | None, city: str | None) -> list[dict]:
    """The Nominatim queries to try for one store, best first. Each is
    {q, kind ('street'|'label'|'town'), skopje (bounded to Skopje)}."""
    raw_city = (city or "").strip()
    addr = (address or "").strip()
    if (addr or name).strip().lower() in NO_PLACE or raw_city.lower() in NO_PLACE:
        return []
    out: list[dict] = []
    label_src = addr or name
    # the city column often repeats the label (Stokomak, Zegin, Dim...); then it isn't a town
    town = raw_city if raw_city and raw_city != label_src else None
    if town and town.lower() == "центар":  # Vero's Skopje stores
        town = "Скопје"

    # a street only where the chain gives an address apart from the store's
    # name (Spar's "SPAR M.10 Радовиш Булевар" is a name)
    if addr and addr != name and STREET_RE.search(addr):
        street = clean_street(addr)
        if town:
            out.append({"q": f"{street}, {town}", "kind": "street", "skopje": False, "town": town})
        # a bare street only inside Skopje: elsewhere the same street name in
        # another town wins (Ramstore Тетово's "29и Ноември 1" landed in Skopje)
        if town in (None, "Скопје"):
            out.append({"q": street, "kind": "street", "skopje": True})
        label = None
    else:
        label = clean_label(label_src)

    if label:
        place, right = split_place(label)
        if right:  # "КиМ - Велес", "Гостивар - Неготино"
            out.append({"q": f"{place}, {right}", "kind": "label", "skopje": False})
            out.append({"q": f"{right}, {place}", "kind": "label", "skopje": False})
            # Zito puts the town last ("КиМ - Велес"), Kipper first ("Гостивар - Неготино")
            if not town:
                out.append({"q": right, "kind": "town", "skopje": False})
                town = place
        else:
            if town and town != place:
                out.append({"q": f"{place}, {town}", "kind": "label", "skopje": False, "town": town})
            out.append({"q": place, "kind": "label", "skopje": True})
            out.append({"q": place, "kind": "label", "skopje": False})
    if town:
        out.append({"q": town, "kind": "town", "skopje": False})
    seen, unique = set(), []
    for q in out:
        key = (q["q"].lower(), q["skopje"])
        if q["q"] and key not in seen:
            seen.add(key)
            unique.append(q)
    return unique


def in_town(hit: dict, town: str | None) -> bool:
    """A hit for a query that names a town must lie in that town (Nominatim
    can answer with a same-named street elsewhere: Тошо Арсов in Кочани for
    Ramstore Штип)."""
    return not town or town.lower() in (hit.get("display_name") or "").lower()


def confidence(kind: str, hit: dict) -> float:
    """0.9 a street-level hit from a street query, 0.6 a neighbourhood or
    village, 0.3 a town (or anything coarser)."""
    t = (hit.get("addresstype") or hit.get("type") or "").lower()
    if kind == "street" and (t in STREET_TYPES or hit.get("category") in {"highway", "building", "shop", "amenity"}):
        return 0.9
    if t in AREA_TYPES:
        return 0.6
    return 0.3


class Nominatim:
    def __init__(self) -> None:
        self.client = httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=30)
        self.last = 0.0
        self.sent = 0

    def _get(self, url: str, params: dict):
        key = hashlib.sha256(json.dumps({"url": url} | params if url != NOMINATIM else params,
                                        sort_keys=True).encode()).hexdigest()[:24]
        path = CACHE_DIR / f"{key}.json"
        if path.exists():
            return json.loads(path.read_text())
        wait = 1.1 - (time.monotonic() - self.last)
        if wait > 0:
            time.sleep(wait)
        r = self.client.get(url, params=params)
        self.last = time.monotonic()
        self.sent += 1
        r.raise_for_status()
        data = r.json()
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False))
        return data

    def reverse(self, lat: float, lng: float) -> dict:
        """The town-level place at a point (zoom 10)."""
        return self._get(NOMINATIM_REVERSE, {"lat": f"{lat:.5f}", "lon": f"{lng:.5f}", "format": "jsonv2",
                                             "zoom": "10", "accept-language": "mk"})

    def search(self, q: str, skopje: bool) -> dict | None:
        params = {"q": q, "format": "jsonv2", "countrycodes": "mk", "limit": "1",
                  "addressdetails": "0", "accept-language": "mk"}
        if skopje:
            params |= {"viewbox": SKOPJE_VIEWBOX, "bounded": "1"}
        key = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()[:24]
        path = CACHE_DIR / f"{key}.json"
        if path.exists():
            data = json.loads(path.read_text())
        else:
            wait = 1.1 - (time.monotonic() - self.last)
            if wait > 0:
                time.sleep(wait)
            r = self.client.get(NOMINATIM, params=params)
            self.last = time.monotonic()
            self.sent += 1
            r.raise_for_status()
            data = r.json()
            CACHE_DIR.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(data, ensure_ascii=False))
        return data[0] if data else None


def fill_towns(apply: bool, chain: str | None) -> None:
    """Stores whose chain gives no real town (empty, or the label again) get
    one: from the label itself when it names a town ("95 Кавадарци 2"),
    else from a reverse lookup of the store's pin."""
    conn = db.connect()
    rows = conn.execute(
        """select s.id, c.slug, s.name, s.address, s.city, s.lat, s.lng from stores s
           join chains c on c.id = s.chain_id
           where c.enabled and (%(chain)s::text is null or c.slug = %(chain)s) order by c.slug, s.name""",
        {"chain": chain},
    ).fetchall()
    nom, found, missing, log = Nominatim(), 0, 0, []
    for store_id, slug, name, address, city, lat, lng in rows:
        if real_city(city, name, address):
            continue
        town, how = town_in(address or name), "label"
        if not town and lat is not None:
            hit = nom.reverse(float(lat), float(lng))
            a = hit.get("address") or {}
            town = town_in(hit.get("display_name")) or a.get("city") or a.get("town") or a.get("village")
            how = "reverse"
        if not town:
            missing += 1
            continue
        found += 1
        log.append({"chain": slug, "store": name, "city": city, "town": town, "how": how})
        if apply:
            conn.execute("update stores set city = %s where id = %s", (town, store_id))
    if apply:
        conn.commit()
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    out = LOG_DIR / f"store_towns_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.json"
    out.write_text(json.dumps(log, ensure_ascii=False, indent=1))
    print(f"{'applied' if apply else 'dry run'}: {found} town(s) found, {missing} without; "
          f"{nom.sent} request(s); log data/logs/{out.name}")


def run(apply: bool, chain: str | None, limit: int | None) -> None:
    conn = db.connect()
    with conn.cursor() as cur:
        cur.execute(
            """select s.id, c.slug, s.name, s.address, s.city from stores s join chains c on c.id = s.chain_id
               where s.lat is null and (%(chain)s::text is null or c.slug = %(chain)s)
               order by c.slug, s.name""",
            {"chain": chain},
        )
        stores = cur.fetchall()
    if limit:
        stores = stores[:limit]
    print(f"{len(stores)} store(s) without coordinates")
    if not apply:
        for _, slug, name, address, city in stores:
            print(f"  {slug:11} {name[:40]:40} -> " + " | ".join(
                f"{q['kind']}:{q['q']}{' [Skopje]' if q['skopje'] else ''}" for q in queries(name, address, city)))
        print("dry run — pass --apply to geocode and write")
        return

    nom, log, counts = Nominatim(), [], {}
    for i, (store_id, slug, name, address, city) in enumerate(stores, 1):
        found = None
        for q in queries(name, address, city):
            try:
                hit = nom.search(q["q"], q["skopje"])
            except httpx.HTTPError as e:
                print(f"  ! {slug} {name}: {type(e).__name__}; stopping (rerun resumes from the cache)")
                stores = []
                break
            if hit and in_town(hit, q.get("town")):
                found = (q, hit, confidence(q["kind"], hit))
                break
        if not stores:
            break
        entry = {"store": str(store_id), "chain": slug, "name": name, "address": address, "city": city}
        if found:
            q, hit, conf = found
            entry |= {"query": q["q"], "kind": q["kind"], "skopje": q["skopje"], "lat": hit["lat"], "lng": hit["lon"],
                      "display_name": hit.get("display_name"), "type": hit.get("addresstype"), "confidence": conf}
            with conn.cursor() as cur:
                cur.execute(
                    "update stores set lat = %s, lng = %s, geocode_confidence = %s, geocode_source = 'nominatim' where id = %s and lat is null",
                    (float(hit["lat"]), float(hit["lon"]), conf, store_id),
                )
            # a store without a real town takes the one in the answer
            town = town_in(hit.get("display_name"))
            if town and not real_city(city, name, address):
                with conn.cursor() as cur:
                    cur.execute("update stores set city = %s where id = %s", (town, store_id))
                entry["filled_city"] = town
            conn.commit()
            counts[conf] = counts.get(conf, 0) + 1
        else:
            counts["none"] = counts.get("none", 0) + 1
        log.append(entry)
        if i % 25 == 0:
            print(f"  {i}/{len(stores)} ({nom.sent} requests) {counts}", flush=True)

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    out = LOG_DIR / f"geocode_stores_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.json"
    out.write_text(json.dumps(log, ensure_ascii=False, indent=1))
    print(f"done: {counts}, {nom.sent} requests; log {out}")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--apply", action="store_true", help="query Nominatim and write coordinates")
    p.add_argument("--chain", help="one chain slug")
    p.add_argument("--limit", type=int)
    p.add_argument("--towns", action="store_true",
                   help="instead: fill the town of stores whose chain gives none (label, else reverse lookup)")
    a = p.parse_args()
    if a.towns:
        fill_towns(a.apply, a.chain)
    else:
        run(a.apply, a.chain, a.limit)
