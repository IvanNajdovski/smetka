#!/usr/bin/env python3
"""
Exact store coordinates from Google Places (New) text search, for the web
chain page's map. LOCAL DEVELOPMENT ONLY (user decision 2026-11-24): Google's
terms allow its coordinates only on a Google map and not stored beyond 30
days, so every row this writes has geocode_source = 'google' and must be
stripped or replaced before a public deploy.

Per store (not the chain's own feed points, not online/company stores) one
search: the chain's name plus its street address, or its cleaned label, and
its town, biased around the store's current pin. Only results named after
the chain count, and a store takes one only when it is unambiguous:
  - street: the store's street word and house number are in the result's
    address (0.95);
  - label: a distinctive word of the store's label ("Карпош", "Којник") is in
    the result's name or address (0.9);
  - sole: the store is the chain's only one in the area and exactly one chain
    result lies there (0.9).
A place claimed by two stores (other than stores at one address) goes to
review. Everything else stays as it is and is listed in
data/logs/google_store_review_<ts>.tsv with its candidates, for a person:
a wrong pairing would put a store's prices on the wrong shop.

Every matched store also gets Google's businessStatus (OPERATIONAL,
CLOSED_TEMPORARILY, CLOSED_PERMANENTLY) in stores.business_status with the
time it was checked, and a town (stores.town) when it has none yet; a
permanently closed place is matched only when no open one is.

Needs GOOGLE_API_KEY (.env) with Places API (New) allowed. Responses are
cached in data/cache/google_places/, so a rerun sends nothing new.

Run:
    uv run google_store_locations.py                  # dry run: what would match
    uv run google_store_locations.py --chain zito --limit 10
    uv run google_store_locations.py --missing        # only stores with no pin yet
    uv run google_store_locations.py --apply
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
from dotenv import load_dotenv

import db
from store_towns import TOWNS, real_city, town_in
from geocode_stores import NO_PLACE, STREET_RE, clean_label, clean_street
from variant_guard import fold

load_dotenv()
ROOT = (Path(__file__).resolve().parent / "../..").resolve()
CACHE_DIR = ROOT / "data/cache/google_places"
LOG_DIR = ROOT / "data/logs"
URL = "https://places.googleapis.com/v1/places:searchText"
FIELDS = "places.id,places.displayName,places.formattedAddress,places.location,places.businessStatus"

# what to search for, and what a result's name must contain (folded to Latin)
CHAINS = {
    "kipper": ("Киппер маркет", r"kip+er"),
    "zito": ("Жито маркет", r"\bzito\b"),
    "stokomak": ("Стокомак", r"stokomak"),
    "zegin": ("Аптека Зегин", r"zegin"),
    "spar": ("SPAR", r"\bspar\b"),
    "ramstore": ("Рамстор", r"ramstor"),
    "dim": ("Дим маркет", r"\bdim\b"),
    "zurmarket": ("Жур маркет", r"\bzur\b"),
    "vero": ("Веро маркет", r"\bvero\b"),
    "viola": ("Аптека Виола", r"viola"),
    "montenegro": ("Монтенегро маркет", r"montenegro"),
    "amaro": ("Амаро маркет", r"amaro"),
    "tinex": ("Тинекс", r"tinex|tineks"),
    # KAM's pins come from its own roster ('feed'), so this script never
    # re-pins it; store_hours.py uses the entry to find its places
    "kam": ("КАМ маркет", r"\bkam\b"),
    # map-only branches of the nationally priced chains; for store_hours.py too
    "dm_mk": ("dm дрогерија", r"\bdm\b"),
    "eurofarm": ("Аптека Еурофарм", r"e[uv]rofarm"),
}
# search radius around the current pin, by how good that pin is
RADIUS_M = {0.9: 2000, 0.6: 4000, 0.3: 12000}
# chains whose store names carry a store number that Google's entries often
# repeat ("Киппер 006, Гостивар" -> "Kipper Market 6", "Маркет Кипер #68")
NUMBERED = {"kipper": r"(?:kip+er|kiper)\s*0*(\d{1,3})\b", "zito": r"^\s*0*(\d{1,3})\b"}
CHAIN_WORDS = {"market", "marketi", "apteka", "super", "maxi", "ekspres", "express", "hiper", "mini"}


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", fold(text or ""))


def street_key(address: str) -> tuple[str | None, str | None]:
    """The street's longest word (folded, first 5 letters) and the house
    number: "Ул. Тошо Арсов бр. 32" -> ("arsov", "32")."""
    s = clean_street(address)
    num = re.search(r"\b(\d+)\b", s)
    ws = [w for w in words(re.sub(r"\d+", " ", s)) if len(w) >= 4]
    return (max(ws, key=len)[:5] if ws else None), (num.group(1) if num else None)


def label_words(label: str, town: str | None, chain: str) -> set[str]:
    """Distinctive words of a store label: not the town, the chain or a shop word."""
    skip = set(words(town or "")) | set(words(CHAINS[chain][0])) | CHAIN_WORDS | {"skopje"}
    return {w[:5] for w in words(clean_label(label)) if len(w) >= 4 and w not in skip and not w.isdigit()}


def town_of(name: str, address: str | None, city: str | None) -> str | None:
    city = (city or "").strip()
    town = city if city and city != (address or name).strip() else None
    return "Скопје" if town and town.lower() == "центар" else town


def query_for(chain: str, name: str, address: str | None, city: str | None) -> str | None:
    addr = (address or "").strip()
    if (addr or name).strip().lower() in NO_PLACE or (city or "").strip().lower() in NO_PLACE:
        return None
    town = town_of(name, address, city)
    if addr and addr != name and STREET_RE.search(addr):
        place = clean_street(addr)
    else:
        place = clean_label(addr or name)
    parts = [CHAINS[chain][0], place]
    if town and fold(town) not in fold(place):
        parts.append(town)
    return " ".join(p for p in parts if p)


def pick(store: dict, results: list[dict], area_stores: int) -> tuple[dict | None, float, str, list[dict]]:
    """(result, confidence, rule, candidates) for one store; result None when
    nothing is unambiguous."""
    pat = re.compile(CHAINS[store["chain"]][1])
    here = (store["lat"], store["lng"]) if store["lat"] is not None else None
    radius_km = RADIUS_M.get(store["conf"], 12000) / 1000 * 2
    cands = []
    for r in results:
        if not pat.search(fold(r.get("displayName", {}).get("text", ""))):
            continue
        loc = (r["location"]["latitude"], r["location"]["longitude"])
        if here and km(here, loc) > radius_km:
            continue
        cands.append(r)
    # a permanently closed place counts only when no open one does: then the
    # store itself has closed, and its status says so
    open_cands = [r for r in cands if r.get("businessStatus") != "CLOSED_PERMANENTLY"]
    cands = open_cands or cands
    if not cands:
        return None, 0, "none", []
    m = re.search(NUMBERED.get(store["chain"], r"$^"), fold(store["name"]))
    if m:
        n = m.group(1).lstrip("0") or "0"
        num_re = re.compile(rf"(?:#\s*|\bmarket\s*|\bmarketi\s*|kip+er\s*|\bzito\s*|\bbr\s*)0*{n}(?!\d)")
        hits = [r for r in cands if num_re.search(fold(r.get("displayName", {}).get("text", "")))]
        if len(hits) == 1:
            return hits[0], 0.95, "number", cands
    addr = (store["address"] or "").strip()
    if addr and addr != store["name"] and STREET_RE.search(addr):
        street, num = street_key(addr)
        hits = [r for r in cands if street and street in fold(r.get("formattedAddress", ""))
                and (not num or re.search(rf"\b{num}\b", r.get("formattedAddress", "")))]
        if len(hits) == 1:
            return hits[0], 0.95, "street", cands
    lw = label_words(addr or store["name"], town_of(store["name"], store["address"], store["city"]), store["chain"])
    if lw:
        def has(text: str) -> bool:
            stems = {w[:5] for w in words(text)}
            return bool(lw & stems)
        # the label in the place's own name ("Рамстор - Капитол") beats one
        # that only turns up in some address
        for hits in ([r for r in cands if has(r.get("displayName", {}).get("text", ""))],
                     [r for r in cands if has(r.get("displayName", {}).get("text", "") + " " + r.get("formattedAddress", ""))]):
            if len(hits) == 1:
                return hits[0], 0.9, "label", cands
    if area_stores == 1 and len(cands) == 1:
        return cands[0], 0.9, "sole", cands
    return None, 0, "ambiguous", cands


class Places:
    def __init__(self) -> None:
        key = os.environ.get("GOOGLE_API_KEY")
        if not key:
            raise SystemExit("GOOGLE_API_KEY is not set in services/ingest/.env")
        self.client = httpx.Client(headers={"X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS}, timeout=30)
        self.sent = 0
        self.out_of_quota = False

    def search(self, text: str, center: tuple[float, float] | None, radius_m: int) -> list[dict] | None:
        body: dict = {"textQuery": text, "regionCode": "MK", "languageCode": "mk", "pageSize": 20}
        if center:
            body["locationBias"] = {"circle": {"center": {"latitude": center[0], "longitude": center[1]},
                                               "radius": float(radius_m)}}
        path = CACHE_DIR / (hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()[:24] + ".json")
        if path.exists():
            return json.loads(path.read_text()).get("places", [])
        if self.out_of_quota:
            return None
        time.sleep(0.2)
        r = self.client.post(URL, json=body)
        self.sent += 1
        if r.status_code == 429:
            # the key's daily cap: keep what is cached, rerun tomorrow
            print(f"Google's quota is spent after {self.sent - 1} new request(s); the rest waits for a rerun")
            self.out_of_quota = True
            return None
        if r.status_code == 403:
            raise SystemExit(f"Google answered 403: {r.text[:200]}")
        r.raise_for_status()
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        path.write_text(r.text)
        return r.json().get("places", [])


def run(apply: bool, chain: str | None, limit: int | None, missing: bool = False) -> None:
    conn = db.connect()
    rows = conn.execute(
        """select s.id, c.slug, s.name, s.address, s.city, s.lat, s.lng, s.geocode_confidence
           from stores s join chains c on c.id = s.chain_id
           where c.enabled and c.slug = any(%(chains)s)
             and coalesce(s.geocode_source, '') not in ('feed', 'google', 'site', 'manual')
             and (not %(missing)s or s.lat is null)
           order by c.slug, s.name""",
        {"chains": [chain] if chain else list(CHAINS), "missing": missing},
    ).fetchall()
    stores = [{"id": str(r[0]), "chain": r[1], "name": r[2], "address": r[3], "city": r[4],
               "lat": float(r[5]) if r[5] is not None else None, "lng": float(r[6]) if r[6] is not None else None,
               "conf": float(r[7]) if r[7] is not None else None} for r in rows]
    if limit:
        stores = stores[:limit]
    print(f"{len(stores)} store(s) to look up")
    places, out, review, counts = Places(), [], [], {}
    for i, s in enumerate(stores, 1):
        q = query_for(s["chain"], s["name"], s["address"], s["city"])
        if not q:
            continue
        center = (s["lat"], s["lng"]) if s["lat"] is not None else None
        radius = RADIUS_M.get(s["conf"], 12000)
        results = places.search(q, center, radius)
        if results is None:
            counts["not_searched"] = counts.get("not_searched", 0) + 1
            continue
        area = sum(1 for o in stores if o["chain"] == s["chain"] and o["lat"] is not None and center
                   and km(center, (o["lat"], o["lng"])) <= radius / 1000) or 1
        hit, conf, rule, cands = pick(s, results, area)
        counts[rule] = counts.get(rule, 0) + 1
        entry = {**s, "query": q, "rule": rule}
        if hit:
            entry |= {"place_id": hit["id"], "g_name": hit["displayName"]["text"], "g_address": hit.get("formattedAddress"),
                      "g_lat": hit["location"]["latitude"], "g_lng": hit["location"]["longitude"], "g_conf": conf,
                      "g_town": town_in(hit.get("formattedAddress")), "g_status": hit.get("businessStatus")}
        else:
            entry["candidates"] = [f'{c["displayName"]["text"]} | {c.get("formattedAddress")}' for c in cands[:5]]
        out.append(entry)
        if i % 50 == 0:
            print(f"  {i}/{len(stores)} ({places.sent} requests) {counts}", flush=True)

    # one Google place, one store (stores sharing an address excepted: Ramstore's pop-ups)
    by_place: dict[str, list[dict]] = {}
    for e in out:
        if e.get("place_id"):
            by_place.setdefault(e["place_id"], []).append(e)
    for pid, es in by_place.items():
        if len(es) > 1 and len({(e["address"] or "").strip().lower() for e in es}) > 1:
            for e in es:
                e["rule"] = "shared_place"
                e["candidates"] = [f'{e.pop("g_name")} | {e.pop("g_address")}']
                for k in ("place_id", "g_lat", "g_lng", "g_conf", "g_town", "g_status"):
                    e.pop(k, None)
    matched = [e for e in out if e.get("place_id")]
    review = [e for e in out if not e.get("place_id")]

    if apply:
        for e in matched:
            conn.execute(
                """update stores set lat = %s, lng = %s, geocode_confidence = %s, geocode_source = 'google',
                          google_place_id = %s where id = %s""",
                (e["g_lat"], e["g_lng"], e["g_conf"], e["place_id"], e["id"]),
            )
            if e.get("g_town") and not real_city(e["city"], e["name"], e["address"]):
                conn.execute("update stores set city = %s where id = %s", (e["g_town"], e["id"]))
            # open/closed as Google has it, and a town only where none is set
            # (set_store_towns.py's rules or a person come first; migration 0079)
            conn.execute(
                "update stores set business_status = %s, business_status_checked_at = now()"
                " where id = %s and not business_status_manual",
                (e.get("g_status"), e["id"]),
            )
            if e.get("g_town") in TOWNS:
                conn.execute("update stores set town = %s where id = %s and town is null", (e["g_town"], e["id"]))
        conn.commit()
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    (LOG_DIR / f"google_store_locations_{ts}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    with open(LOG_DIR / f"google_store_review_{ts}.tsv", "w") as f:
        f.write("chain\tstore\taddress\tcity\trule\tquery\tcandidates\n")
        for e in review:
            f.write("\t".join([e["chain"], e["name"], e["address"] or "", e["city"] or "", e["rule"], e["query"],
                               " || ".join(e.get("candidates", []))]) + "\n")
    rules = {}
    for e in out:
        rules[e["rule"]] = rules.get(e["rule"], 0) + 1
    print(f"{'applied' if apply else 'dry run'}: {len(matched)} matched, {len(review)} to review {rules}; "
          f"{places.sent} requests; logs data/logs/google_store_*_{ts}.*")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--apply", action="store_true", help="write the matched coordinates")
    p.add_argument("--chain", help="one chain slug")
    p.add_argument("--limit", type=int)
    p.add_argument("--missing", action="store_true", help="only stores with no pin yet")
    a = p.parse_args()
    run(a.apply, a.chain, a.limit, a.missing)
