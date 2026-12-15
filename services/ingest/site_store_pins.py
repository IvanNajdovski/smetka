#!/usr/bin/env python3
"""
Exact store pins (and street addresses) from a chain's own website, for the
stores whose pin is only approximate. Run only when asked, never scheduled
(store-location scripts are on demand, like google_store_locations.py).

Kipper: every store page (kipper.mk/mk/<slug>/) has "Град", "Адреса",
"Општина" and a Google Maps directions link to the shop; the link's
`!3d<lat>!4d<lng>` is the shop's own place pin (the `@lat,lng` beside it is
only the map's centre, used when the place pin is missing).

Spar: spar.mk/markets carries every store's pin (store_number, lat, lng,
no street) in its Next.js payload; matched on the "M.<n>" of our names.

A pin is applied (geocode_source = 'site', confidence 0.95) unless:
  - the store's pin comes from the chain's feed or a person (left alone);
  - it lies outside North Macedonia, or more than MAX_TOWN_KM from the other
    exact pins of the store's town;
  - another store of the chain has the same pin (one link copied to two pages).
Those, and Google pins that differ by more than DIFF_KM, go to
data/logs/site_store_review_<ts>.tsv. The street address replaces the
`address` column only where it still repeats the store's name; `town` is
filled only where empty.

Zito: its "Маркети" page embeds a Google My Maps map, whose KML export
(Zito's Google Business list) gives each store's code, street and locality
but no coordinates. Store code = the number our store names start with
("35 Ново Лисиче - Скопје"). It fills only the `address` (where it still
repeats the name) when the locality's town is the store's own; then
google_store_locations.py --chain zito finds the pins by street. A locality
that names another town (the list is partly stale: store 78 "Ла Фамилиа
Велес" lists a Strumica street) or no known town goes to review.

Zegin: zegin.com.mk's two pharmacy pages give each pharmacy's address and a
goo.gl/maps short link; the price-list PDF in the same block ("01_ГРАДСКА.pdf")
is our external_id. The short link redirects to the place's Google Maps URL,
whose `!3d!4d` is the pin (no API call; each redirect is cached as a .url file).

Pages are cached in data/cache/site_stores/<chain>/, so a rerun sends nothing new.

Run:
    uv run site_store_pins.py --chain kipper          # dry run
    uv run site_store_pins.py --chain zito --apply
"""

from __future__ import annotations

import argparse
import html
import json
import math
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
from bs4 import BeautifulSoup

import db
from adapters import kipper
from archiver import UA
from store_towns import store_town

ROOT = (Path(__file__).resolve().parent / "../..").resolve()
CACHE_DIR = ROOT / "data/cache/site_stores"
LOG_DIR = ROOT / "data/logs"
CONFIDENCE = 0.95
# a pin further than this from the town's other exact pins is suspect
MAX_TOWN_KM = 25.0
# a Google pin this far from the chain's own is worth a look
DIFF_KM = 0.3
# seconds between page requests
PAUSE_S = 1.0
# North Macedonia's bounding box, loosely
MK_LAT = (40.8, 42.4)
MK_LNG = (20.4, 23.1)

PLACE_PIN = re.compile(r"!3d(4[0-2]\.\d+)!4d(2[0-3]\.\d+)")
VIEW_PIN = re.compile(r"/@(4[0-2]\.\d+),(2[0-3]\.\d+),")


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    rad = math.pi / 180
    dlat, dlng = (b[0] - a[0]) * rad, (b[1] - a[1]) * rad
    h = math.sin(dlat / 2) ** 2 + math.cos(a[0] * rad) * math.cos(b[0] * rad) * math.sin(dlng / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def fetch(client: httpx.Client, chain: str, key: str, url: str) -> tuple[str, bool]:
    """the page, from the cache when there; (text, was_sent)"""
    path = CACHE_DIR / chain / f"{key}.html"
    if path.exists():
        return path.read_text(encoding="utf-8"), False
    resp = client.get(url)
    resp.raise_for_status()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(resp.text, encoding="utf-8")
    return resp.text, True


def kipper_fields(page: str) -> dict:
    """Град / Адреса / Општина and the shop's pin from a Kipper store page"""
    soup = BeautifulSoup(page, "lxml")
    for tag in soup(["script", "style"]):
        tag.decompose()
    lines = [ln.strip() for ln in soup.get_text("\n").split("\n") if ln.strip()]
    fields: dict[str, str] = {}
    for i, ln in enumerate(lines[:-1]):
        label = ln.rstrip(":").strip()
        if ln.endswith(":") and label in ("Град", "Адреса", "Општина") and label not in fields:
            nxt = lines[i + 1]
            if not nxt.endswith(":"):
                fields[label] = nxt
    pin, how = None, None
    for link in re.findall(r'https://www\.google\.[a-z.]+/maps/[^"\'<> ]+', page):
        link = html.unescape(link)
        if m := PLACE_PIN.search(link):
            pin, how = (float(m.group(1)), float(m.group(2))), "place"
            break
        if not pin and (m := VIEW_PIN.search(link)):
            pin, how = (float(m.group(1)), float(m.group(2))), "view"
    return {"city": fields.get("Град"), "street": fields.get("Адреса"), "municipality": fields.get("Општина"),
            "pin": pin, "pin_from": how}


ZITO_MARKETS_URL = "https://zito.com.mk/marketi/"
MY_MAPS_MID = re.compile(r"google\.com/maps/d/(?:u/\d+/)?embed\?mid=([\w-]+)")


def zito_stores_from_kml(kml: str) -> dict[str, dict]:
    """store code (no leading zeros) -> street and locality"""
    out: dict[str, dict] = {}
    for mark in re.findall(r"<Placemark>(.*?)</Placemark>", kml, re.S):
        data = {k: html.unescape(v or "").strip()
                for k, v in re.findall(r'<Data name="([^"]+)">\s*<value>(.*?)</value>', mark, re.S)}
        code = (data.get("Store code") or "").lstrip("0")
        if code.isdigit():
            out[code] = {"street": data.get("Address line 1") or None, "locality": data.get("Locality") or None}
    return out


def run_zito(apply: bool) -> None:
    conn = db.connect()
    rows = conn.execute(
        """select s.id, s.name, s.address, s.town from stores s join chains c on c.id = s.chain_id
           where c.slug = 'zito'"""
    ).fetchall()
    with httpx.Client(headers={"User-Agent": UA}, timeout=60, follow_redirects=True) as client:
        page, _ = fetch(client, "zito", "marketi", ZITO_MARKETS_URL)
        mid = MY_MAPS_MID.search(page)
        if not mid:
            raise SystemExit("no Google My Maps embed on zito.com.mk/marketi/")
        kml, _ = fetch(client, "zito", f"kml-{mid.group(1)}",
                       f"https://www.google.com/maps/d/kml?mid={mid.group(1)}&forcekml=1")
    listed = zito_stores_from_kml(kml)
    out: list[dict] = []
    for sid, name, address, town in rows:
        m = re.match(r"\s*0*(\d{1,3})\b", name or "")
        e = {"id": str(sid), "name": name, "address": address, "town": town, "code": m.group(1) if m else None}
        hit = listed.get(e["code"] or "")
        if not hit or not hit["street"]:
            e["rule"] = "not_listed"
        else:
            e |= hit
            listed_town = store_town(hit["locality"], None, None) or store_town(None, None, hit["street"])
            own_town = town or store_town(None, name, None)
            if (address or "").strip() != (name or "").strip():
                e["rule"] = "has_address"
            elif not listed_town or not own_town:
                e["rule"] = "town_unknown"
            elif listed_town != own_town:
                e["rule"] = "other_town"
            else:
                e["rule"] = "apply"
        out.append(e)
    counts: dict[str, int] = {}
    for e in out:
        counts[e["rule"]] = counts.get(e["rule"], 0) + 1
    to_apply = [e for e in out if e["rule"] == "apply"]
    if apply:
        for e in to_apply:
            street = e["street"] if e["town"] and e["town"] in e["street"] else f'{e["street"]}, {e["town"]}' if e["town"] else e["street"]
            conn.execute("update stores set address = %s where id = %s", (street[:240], e["id"]))
        conn.commit()
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    (LOG_DIR / f"site_store_pins_zito_{ts}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    with open(LOG_DIR / f"site_store_review_zito_{ts}.tsv", "w") as f:
        f.write("store\trule\tstreet\tlocality\ttown\n")
        for e in out:
            if e["rule"] in ("other_town", "town_unknown"):
                f.write("\t".join([e["name"], e["rule"], e.get("street") or "", e.get("locality") or "", e["town"] or ""]) + "\n")
    verb = "applied" if apply else "dry run"
    print(f"{verb}: {len(to_apply)} address(es) {counts}; logs data/logs/site_store_*_zito_{ts}.*")


SPAR_MARKETS_URL = "https://spar.mk/markets"


def spar_locations(page: str) -> list[dict]:
    """the `locations` list in spar.mk/markets' Next.js payload"""
    payload = "".join(json.loads(f'"{c}"') for c in re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', page, re.S))
    at = payload.find('{"locations":')
    if at < 0:
        raise SystemExit("no locations on spar.mk/markets")
    return json.JSONDecoder().raw_decode(payload[at:])[0]["locations"]


ZEGIN_PAGES = ["https://zegin.com.mk/mk/apteki-vo-skopje", "https://zegin.com.mk/mk/apteki-niz-makedonija"]
ZEGIN_PDF = re.compile(r"/pricelists/(\d+)_")


def resolve_short_link(client: httpx.Client, chain: str, url: str) -> tuple[str, bool]:
    """where a goo.gl/maps link redirects to, from the cache when there"""
    path = CACHE_DIR / chain / "links" / (re.sub(r"\W", "_", url.split("//")[-1]) + ".url")
    if path.exists():
        return path.read_text(encoding="utf-8"), False
    resp = client.get(url, follow_redirects=False)
    target = resp.headers.get("location", "")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(target, encoding="utf-8")
    return target, True


def zegin_entries(client: httpx.Client, stores: list[dict]) -> list[dict]:
    by_ext = {s["external_id"]: s for s in stores}
    site: dict[str, dict] = {}
    for i, url in enumerate(ZEGIN_PAGES):
        page, _ = fetch(client, "zegin", f"page{i}", url)
        soup = BeautifulSoup(page, "lxml")
        for block in soup.find_all(attrs={"role": "article"}):
            pdf = block.find("a", href=ZEGIN_PDF)
            link = block.find("a", class_="pharmacy__map")
            if not pdf:
                continue
            text = " ".join(block.get_text(" ").split())
            m = re.search(r"Адреса:\s*(.+?)\s*Телефон", text)
            street = m.group(1).rstrip(". ") if m else None
            site[ZEGIN_PDF.search(pdf["href"]).group(1)] = {
                "street": street, "city": street.split(",")[-1].strip() if street else None,
                "link": link["href"].strip() if link else None}
    print(f"{len(site)} pharmacies on zegin.com.mk, {len(stores)} Zegin store(s) in the database")
    out, sent = [], 0
    for ext, store in sorted(by_ext.items()):
        entry = site.get(ext)
        if not entry:
            out.append({**store, "rule": "not_listed"})
            continue
        e = {**store, "street": entry["street"], "city": entry["city"], "url": entry["link"]}
        if entry["link"]:
            target, was_sent = resolve_short_link(client, "zegin", entry["link"])
            if was_sent:
                sent += 1
                time.sleep(PAUSE_S)
            place, view = PLACE_PIN.search(target), VIEW_PIN.search(target)
            if place or view:
                hit = place or view
                e["pin"], e["pin_from"] = (float(hit.group(1)), float(hit.group(2))), "place" if place else "view"
        out.append(e)
    print(f"  {sent} link(s) resolved")
    return out


def load_stores(conn, chain: str) -> list[dict]:
    rows = conn.execute(
        """select s.id, s.external_id, s.name, s.address, s.town, s.lat, s.lng, s.geocode_source, s.geocode_confidence
           from stores s join chains c on c.id = s.chain_id where c.slug = %s""",
        (chain,),
    ).fetchall()
    return [{"id": str(r[0]), "external_id": r[1], "name": r[2], "address": r[3], "town": r[4],
             "lat": float(r[5]) if r[5] is not None else None, "lng": float(r[6]) if r[6] is not None else None,
             "source": r[7], "conf": float(r[8]) if r[8] is not None else None} for r in rows]


def kipper_entries(client: httpx.Client, stores: list[dict]) -> list[dict]:
    by_ext = {s["external_id"]: s for s in stores}
    roster = kipper.list_stores(client)
    print(f"{len(roster)} store page(s) on kipper.mk, {len(stores)} Kipper store(s) in the database")
    out, sent = [], 0
    for i, entry in enumerate(roster, 1):
        store = by_ext.get(entry["external_id"])
        if not store:
            out.append({"name": entry["name"], "url": entry["url"], "rule": "not_in_db"})
            continue
        page, was_sent = fetch(client, "kipper", entry["external_id"], entry["url"])
        if was_sent:
            sent += 1
            time.sleep(PAUSE_S)
        out.append({**store, "url": entry["url"], **kipper_fields(page)})
        if i % 25 == 0:
            print(f"  {i}/{len(roster)} ({sent} requests)", flush=True)
    return out


def spar_entries(client: httpx.Client, stores: list[dict]) -> list[dict]:
    """matched on the store number: "SPAR M.11 Гевгелија" is store_number 11"""
    page, _ = fetch(client, "spar", "markets", SPAR_MARKETS_URL)
    site = {str(loc["store_number"]): loc for loc in spar_locations(page)}
    out = []
    for store in stores:
        m = re.search(r"\bM\.?\s*0*(\d+)", store["name"] or "")
        loc = site.get(m.group(1)) if m else None
        if not loc or loc.get("lat") is None:
            out.append({**store, "rule": "not_listed"})
            continue
        out.append({**store, "url": SPAR_MARKETS_URL, "city": loc.get("city"), "street": loc.get("street_address"),
                    "pin": (float(loc["lat"]), float(loc["lng"])), "pin_from": "site"})
    return out


def run(chain: str, apply: bool) -> None:
    conn = db.connect()
    stores = load_stores(conn, chain)
    # exact pins per town, any chain, for the sanity check
    exact = conn.execute(
        """select town, lat, lng from stores where town is not null and lat is not null
             and coalesce(geocode_confidence, 1) >= 0.9 and geocode_source in ('feed', 'google', 'osm', 'site')"""
    ).fetchall()
    town_pins: dict[str, list[tuple[float, float]]] = {}
    for t, la, ln in exact:
        town_pins.setdefault(t, []).append((float(la), float(ln)))

    with httpx.Client(headers={"User-Agent": UA}, timeout=60, follow_redirects=True) as client:
        out = {"spar": spar_entries, "zegin": zegin_entries}.get(chain, kipper_entries)(client, stores)

    by_pin: dict[tuple[float, float], list[dict]] = {}
    for e in out:
        if e.get("pin"):
            by_pin.setdefault(e["pin"], []).append(e)
    counts: dict[str, int] = {}
    for e in out:
        if "rule" in e:
            pass
        elif not e.get("pin"):
            e["rule"] = "no_pin"
        elif not (MK_LAT[0] <= e["pin"][0] <= MK_LAT[1] and MK_LNG[0] <= e["pin"][1] <= MK_LNG[1]):
            e["rule"] = "outside_mk"
        elif len(by_pin[e["pin"]]) > 1:
            e["rule"] = "shared_pin"
        elif e["source"] == "feed":
            e["rule"] = "feed_kept"
        elif e["source"] == "manual":
            # a person's pin from the admin
            e["rule"] = "manual_kept"
        else:
            town = e["town"] or store_town(e.get("city"), e["name"], e.get("street"))
            others = [p for p in town_pins.get(town or "", []) if (p[0], p[1]) != (e["lat"], e["lng"])]
            e["town_km"] = round(min(km(e["pin"], p) for p in others), 1) if others else None
            if e["town_km"] is not None and e["town_km"] > MAX_TOWN_KM:
                e["rule"] = "far_from_town"
            elif e["source"] == "google" and e["lat"] is not None:
                e["diff_km"] = round(km(e["pin"], (e["lat"], e["lng"])), 2)
                e["rule"] = "google_differs" if e["diff_km"] > DIFF_KM else "google_agrees"
            else:
                e["rule"] = "apply"
        counts[e["rule"]] = counts.get(e["rule"], 0) + 1
    to_apply = [e for e in out if e["rule"] in ("apply", "google_agrees")]

    if apply:
        for e in to_apply:
            conn.execute(
                """update stores set lat = %s, lng = %s, geocode_confidence = %s, geocode_source = 'site'
                   where id = %s""",
                (e["pin"][0], e["pin"][1], CONFIDENCE, e["id"]),
            )
            if e.get("street") and (e["address"] or "").strip() == (e["name"] or "").strip():
                conn.execute("update stores set address = %s where id = %s", (e["street"][:240], e["id"]))
            town = store_town(e.get("city"), e["name"], e.get("street"))
            if town:
                conn.execute("update stores set town = %s where id = %s and town is null", (town, e["id"]))
        conn.commit()

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    (LOG_DIR / f"site_store_pins_{chain}_{ts}.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=1, default=list))
    review = [e for e in out if e["rule"] not in ("apply", "google_agrees", "feed_kept")]
    with open(LOG_DIR / f"site_store_review_{chain}_{ts}.tsv", "w") as f:
        f.write("store\trule\tstreet\tcity\tpin\tcurrent\ttown_km\tdiff_km\turl\n")
        for e in review:
            f.write("\t".join(str(x) for x in [
                e["name"], e["rule"], e.get("street") or "", e.get("city") or "",
                e.get("pin") or "", (e.get("lat"), e.get("lng")), e.get("town_km") or "",
                e.get("diff_km") or "", e.get("url") or ""]) + "\n")
    verb = "applied" if apply else "dry run"
    print(f"{verb}: {len(to_apply)} pin(s) {counts}; logs data/logs/site_store_*_{chain}_{ts}.*")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--chain", choices=["kipper", "spar", "zegin", "zito"], required=True)
    ap.add_argument("--apply", action="store_true", help="write the pins (default: dry run)")
    args = ap.parse_args()
    if args.chain == "zito":
        run_zito(args.apply)
    else:
        run(args.chain, args.apply)
