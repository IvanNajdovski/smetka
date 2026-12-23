#!/usr/bin/env python3
"""
Seed the `chains` and `stores` tables from each chain's own store listing.

Not part of the daily archiver — this is the one-time-ish (re-runnable, safe
to repeat) setup step docs/SPEC.md §5 describes: cross-referencing a chain's
own store ids to real physical stores. KAM's API hands over name/address/
coordinates directly; Vero's needs scraping its index page (see
adapters/vero.py::list_stores / adapters/kam.py::list_shops).

Writes directly to Postgres — services/ingest never goes through
services/api (see services/api/CLAUDE.md).

Run:
    uv run seed_stores.py
"""

import httpx

import archiver

import db
from set_store_towns import fill_store_towns
from adapters import amaro, atanasovski, coslovemetics, dim, dm_mk, eurofarm, kam, kipper, montenegro, ramstore, spar, stokomak, tinex, viola, vero, zegin, zito, zurmarket

UA = "smetka-archiver/0.1 (+https://smetka.mk; contact@smetka.mk)"


def upsert_chain(conn, slug: str, name: str) -> str:
    row = conn.execute(
        """
        insert into chains (slug, name)
        values (%s, %s)
        on conflict (slug) do update set name = excluded.name
        returning id
        """,
        (slug, name),
    ).fetchone()
    return row[0]


def upsert_stores(conn, chain_id: str, stores: list[dict]) -> int:
    count = 0
    for s in stores:
        conn.execute(
            """
            insert into stores (chain_id, external_id, name, address, city, lat, lng)
            values (%s, %s, %s, %s, %s, %s, %s)
            on conflict (chain_id, external_id) do update set
                name = excluded.name,
                -- most chains send the label as the address: keep a street
                -- site_store_pins.py or a person filled in (a real feed
                -- address, one that differs from the name, still wins)
                -- a location a person set in the admin (geocode_source
                -- 'manual') keeps its street and pin
                address = case when stores.geocode_source = 'manual' then stores.address
                               when (coalesce(excluded.address, '') = '' or excluded.address = excluded.name)
                                    and coalesce(stores.address, '') <> '' and stores.address <> stores.name
                               then stores.address else excluded.address end,
                -- most chains publish no town (empty, or the label again):
                -- keep a real one geocoding found instead
                city = case when (coalesce(excluded.city, '') = '' or excluded.city = excluded.name
                                  or excluded.city = coalesce(excluded.address, '')
                                  or excluded.city !~ '[А-Яа-яЃЌЉЊЏЅЈѓќљњџѕј]')
                             and coalesce(stores.city, '') <> '' and stores.city <> stores.name
                             and stores.city <> coalesce(stores.address, '')
                        then stores.city else excluded.city end,
                -- a chain's feed rarely has coordinates: keep the ones
                -- geocode_stores.py found instead of wiping them every day
                lat = case when stores.geocode_source = 'manual' then stores.lat
                    else coalesce(excluded.lat, stores.lat) end,
                lng = case when stores.geocode_source = 'manual' then stores.lng
                    else coalesce(excluded.lng, stores.lng) end,
                geocode_confidence = case when excluded.lat is null or stores.geocode_source = 'manual'
                    then stores.geocode_confidence end,
                geocode_source = case when excluded.lat is null or stores.geocode_source = 'manual'
                    then stores.geocode_source else 'feed' end,
                google_place_id = case when excluded.lat is null or stores.geocode_source = 'manual'
                    then stores.google_place_id end
            """,
            (
                chain_id,
                s["external_id"],
                s["name"],
                s["address"],
                s["city"],
                s.get("lat"),
                s.get("lng"),
            ),
        )
        count += 1
    # a new store's town for the chain page; never overwrites one (migration 0079)
    fill_store_towns(conn, chain_id)
    return count


def kam_stores(client: httpx.Client) -> list[dict]:
    out = []
    for shop in kam.list_shops(client):
        lat, lng = None, None
        coords = shop.get("Coordinates")
        if coords:
            try:
                lat_s, lng_s = coords.split(",")
                lat, lng = float(lat_s.strip()), float(lng_s.strip())
            except ValueError:
                pass  # malformed coordinates — leave lat/lng null, don't fail the whole seed
        out.append(
            {
                "external_id": str(shop["Id"]),
                "name": shop["Name"],
                "address": shop.get("Address") or "",
                "city": shop.get("City") or "",
                "lat": lat,
                "lng": lng,
            }
        )
    return out


# slug, display name, store-list function
SOURCES = [
    ("vero", "Vero", vero.list_stores),
    ("kam", "KAM", kam_stores),
    ("ramstore", "Ramstore", ramstore.list_stores),
    ("kipper", "Kipper", kipper.list_stores),
    ("stokomak", "Stokomak", stokomak.list_stores),
    ("zito", "Zito", zito.list_stores),
    ("zurmarket", "Zurmarket", zurmarket.list_stores),
    ("dim", "Dim", dim.list_stores),
    # a real chain of its own, not Dim (see archiver.py's CHAINS note)
    ("spar", "Spar", spar.list_stores),
    ("viola", "Viola", viola.list_stores),
    ("amaro", "Amaro", amaro.list_stores),
    ("tinex", "Tinex", tinex.list_stores),
    ("zegin", "Zegin", zegin.list_stores),
    ("eurofarm", "Eurofarm", eurofarm.list_stores),
    ("coslovemetics", "Coslovemetics", coslovemetics.list_stores),
    ("dm_mk", "dm", dm_mk.list_stores),
    ("atanasovski", "Atanasovski", atanasovski.list_stores),
    ("montenegro", "Montenegro", montenegro.list_stores),
]


def run(chains: list[str] | None = None) -> None:
    """Upserts each chain's stores (only `chains` if given). A chain whose
    store list can't be fetched (site down, timeout) is reported and keeps
    its stores; the rest still seed (it used to stop the whole daily run)."""
    with db.connect() as conn:
        with httpx.Client(headers={"User-Agent": UA}, timeout=60) as client:
            for slug, name, list_stores in SOURCES:
                if chains and slug not in chains:
                    continue
                chain_id = upsert_chain(conn, slug, name)
                try:
                    verify = archiver.tls_verify(slug)
                    if verify is True:
                        stores = list_stores(client)
                    else:  # archiver.EXPIRED_CERT_CHAINS: its own client
                        with httpx.Client(headers={"User-Agent": UA}, timeout=180, verify=verify) as own:
                            stores = list_stores(own)
                except Exception as e:  # noqa: BLE001
                    print(f"{slug}: store list failed, keeping known stores ({type(e).__name__}: {str(e)[:120]})")
                    continue
                print(f"{slug}: {upsert_stores(conn, chain_id, stores)} stores")
        conn.commit()


if __name__ == "__main__":
    run()
