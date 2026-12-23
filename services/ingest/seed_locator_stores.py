#!/usr/bin/env python3
"""
Branches of the chains priced nationally, for the web chain page's map and
receipts' address match (user decision 2026-11-24). dm.mk and Eurofarm
publish one national price list, so their prices sit on one synthetic store
(seed_stores.py); these rows are `locator_only`: never given prices, and the
chain page shows them instead of the synthetic store.

- dm_mk: dm's own store sitemap (https://www.dm.mk/store-sitemap.xml), one
  URL per store: /store/<code>/<town>/<street slug>. No coordinates there;
  run `geocode_stores.py --chain dm_mk --apply` after (and
  `google_store_locations.py` locally).
- eurofarm: its sites list no branches; OpenStreetMap does (pharmacies named
  Еурофарм/Eurofarm, through Overpass), with coordinates (geocode_source
  'osm', ODbL, credited on the map). Run `geocode_stores.py --towns --apply`
  after, for the ones OSM gives no town.
- coslovemetics: the 4 Skopje shops on its contact page (a heading and a
  location line each; two sit inside Bebe Home stores). No coordinates:
  geocode after.

Upserts on (chain_id, external_id) and never deletes; a branch gone from the
source keeps its row. Coordinates already found are kept.

Run:
    uv run seed_locator_stores.py            # dry run: what it found
    uv run seed_locator_stores.py --apply
    uv run seed_locator_stores.py --chain coslovemetics --apply   # one chain only
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import httpx

import db
from geocode_stores import Nominatim
from set_store_towns import fill_store_towns
from store_towns import town_in
from variant_guard import fold

UA = "smetka-store-locator/0.1"
DM_SITEMAP = "https://www.dm.mk/store-sitemap.xml"
COSLOVE_CONTACT = "https://coslovemetics.mk/kontakt/"
# public Overpass mirrors, tried in turn (each has had its bad hours)
OVERPASS = ["https://overpass.private.coffee/api/interpreter", "https://overpass-api.de/api/interpreter"]
# a box around North Macedonia (an area lookup times out on both mirrors);
# the box's corners reach into neighbours, so each hit's country is checked
# with a (cached) Nominatim reverse lookup
EUROFARM_QUERY = """[out:json][timeout:90];
nwr["amenity"="pharmacy"]["name"~"еурофарм|eurofarm|evrofarm",i](40.85,20.45,42.37,23.04);
out center tags;"""


def dm_stores(client: httpx.Client) -> list[dict]:
    xml = client.get(DM_SITEMAP).raise_for_status().text
    out = []
    for code, town, street in re.findall(r"<loc>https://www\.dm\.mk/store/([a-z0-9]+)/([a-z-]+)/([a-z0-9-]+)</loc>", xml):
        city = town_in(town.replace("-", " ")) or town.replace("-", " ").title()
        words = street.split("-")
        prefix = {"ul": "ул.", "bul": "бул."}.get(words[0])
        rest = " ".join(w if w.isdigit() or re.match(r"\d", w) else w.capitalize() for w in words[1 if prefix else 0:])
        rest = re.sub(r"\b(\d+) (Ti|Ri|Vi|Mi)\b", lambda m: f"{m.group(1)}-{m.group(2).lower()}", rest)
        address = f"{prefix} {rest}" if prefix else rest
        out.append({"external_id": code.upper(), "name": f"dm {city}, {rest}", "address": address, "city": city,
                    "lat": None, "lng": None, "source": None})
    return out


def eurofarm_stores(client: httpx.Client, osm_file: str | None) -> list[dict]:
    if osm_file:
        # an Overpass export saved earlier (elements with tags + lat/lon or center)
        elements = json.loads(Path(osm_file).read_text())
        elements = elements.get("elements", elements) if isinstance(elements, dict) else elements
        return from_osm([e for e in elements if re.search(r"еурофарм|eurofarm|evrofarm",
                         e.get("tags", {}).get("name", ""), re.I)
                         and e.get("tags", {}).get("amenity", "pharmacy") == "pharmacy"])
    for url in OVERPASS:
        try:
            r = client.post(url, data={"data": EUROFARM_QUERY}, timeout=120).raise_for_status()
            break
        except httpx.HTTPError as e:
            print(f"   {url}: {type(e).__name__}, trying the next mirror")
    else:
        raise SystemExit("no Overpass mirror answered (try --osm-file with a saved export)")
    return from_osm(r.json()["elements"])


def from_osm(elements: list[dict]) -> list[dict]:
    nom, out = Nominatim(), []
    for e in elements:
        t = e.get("tags", {})
        lat = e.get("lat") or e.get("center", {}).get("lat")
        lng = e.get("lon") or e.get("center", {}).get("lon")
        if lat is None or (nom.reverse(lat, lng).get("address") or {}).get("country_code") != "mk":
            continue
        street = " ".join(x for x in (t.get("addr:street"), t.get("addr:housenumber")) if x)
        name = t.get("name", "Еурофарм").strip()
        if fold(name) in {"eurofarm", "eurofarm apteka", "apteka eurofarm"}:
            name = f"Еурофарм, {street}" if street else "Еурофарм"
        # OSM's addr:city is often mixed-script ("Cкoпje"): only a town we
        # know; geocode_stores.py --towns fills the rest from the pin
        city = town_in(t.get("addr:city")) or ""
        out.append({"external_id": f"osm:{e['type']}/{e['id']}", "name": name, "address": street or name,
                    "city": city, "lat": lat, "lng": lng, "source": "osm"})
    return out


def coslove_stores(client: httpx.Client) -> list[dict]:
    """Each shop on the contact page is an <h4> name followed by <p> lines; the one with the
    location icon holds "street, 1000 Скопје"."""
    resp = client.get(COSLOVE_CONTACT)
    resp.raise_for_status()
    out = []
    for name, block in re.findall(r'<h4[^>]*>([^<]+)</h4>(.*?)(?=<h4|</section|<!-- contact end|$)', resp.text, re.S):
        loc = re.search(r'location-primary\.svg"[^>]*>([^<]+)', block)
        if not loc:
            continue
        address = re.sub(r"\s+", " ", loc.group(1)).strip()
        name = re.sub(r"\s+", " ", name).strip()
        out.append({"external_id": re.sub(r"[^a-z0-9]+", "-", fold(name)).strip("-"), "name": name, "address": address,
                    "city": "Скопје" if "Скопје" in address else "", "lat": None, "lng": None, "source": None})
    if not out:
        raise RuntimeError("no shops found on the Coslovemetics contact page")
    return out


SOURCES = {
    "dm_mk": lambda client, osm_file: dm_stores(client),
    "eurofarm": eurofarm_stores,
    "coslovemetics": lambda client, osm_file: coslove_stores(client),
}


def run(apply: bool, osm_file: str | None, chains: list[str] | None = None) -> None:
    client = httpx.Client(headers={"User-Agent": UA}, timeout=30, follow_redirects=True)
    found = {slug: read(client, osm_file) for slug, read in SOURCES.items() if not chains or slug in chains}
    conn = db.connect()
    for slug, rows in found.items():
        chain_id = conn.execute("select id from chains where slug = %s", (slug,)).fetchone()[0]
        print(f"{slug}: {len(rows)} branch(es)")
        for r in rows[:5]:
            print(f"   {r['external_id']} | {r['name']} | {r['address']} | {r['city']} | {r['lat']}")
        if not apply:
            continue
        for r in rows:
            conn.execute(
                """insert into stores (chain_id, external_id, name, address, city, lat, lng, geocode_confidence,
                                       geocode_source, locator_only)
                   values (%(chain)s, %(external_id)s, %(name)s, %(address)s, %(city)s, %(lat)s, %(lng)s,
                           case when %(lat)s::numeric is not null then 0.95 end, %(source)s, true)
                   on conflict (chain_id, external_id) do update set
                       name = excluded.name, address = excluded.address,
                       city = case when excluded.city = '' then stores.city else excluded.city end,
                       lat = coalesce(stores.lat, excluded.lat), lng = coalesce(stores.lng, excluded.lng),
                       geocode_confidence = coalesce(stores.geocode_confidence, excluded.geocode_confidence),
                       geocode_source = coalesce(stores.geocode_source, excluded.geocode_source),
                       locator_only = true""",
                r | {"chain": chain_id},
            )
        fill_store_towns(conn, chain_id)
        conn.commit()
    print("applied" if apply else "dry run: nothing written")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--apply", action="store_true")
    p.add_argument("--osm-file", help="a saved Overpass export to read Eurofarm from, instead of a live query")
    p.add_argument("--chain", action="append", choices=sorted(SOURCES), help="only these chains (repeatable)")
    a = p.parse_args()
    run(a.apply, a.osm_file, a.chain)
