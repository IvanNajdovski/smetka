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

import db
from adapters import kam, kipper, ramstore, stokomak, vero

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
                address = excluded.address,
                city = excluded.city,
                lat = excluded.lat,
                lng = excluded.lng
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


def run() -> None:
    with db.connect() as conn:
        with httpx.Client(headers={"User-Agent": UA}, timeout=60) as client:
            vero_chain_id = upsert_chain(conn, "vero", "Vero")
            n = upsert_stores(conn, vero_chain_id, vero.list_stores(client))
            print(f"vero: {n} stores")

            kam_chain_id = upsert_chain(conn, "kam", "KAM")
            n = upsert_stores(conn, kam_chain_id, kam_stores(client))
            print(f"kam: {n} stores")

            ramstore_chain_id = upsert_chain(conn, "ramstore", "Ramstore")
            n = upsert_stores(conn, ramstore_chain_id, ramstore.list_stores(client))
            print(f"ramstore: {n} stores")

            kipper_chain_id = upsert_chain(conn, "kipper", "Kipper")
            n = upsert_stores(conn, kipper_chain_id, kipper.list_stores(client))
            print(f"kipper: {n} stores")

            stokomak_chain_id = upsert_chain(conn, "stokomak", "Stokomak")
            n = upsert_stores(conn, stokomak_chain_id, stokomak.list_stores(client))
            print(f"stokomak: {n} stores")
        conn.commit()


if __name__ == "__main__":
    run()
