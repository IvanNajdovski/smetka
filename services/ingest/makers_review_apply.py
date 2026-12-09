#!/usr/bin/env python3
"""Applies one maker-review batch and writes a revert file next to it.

    PYTHONPATH=. uv run python makers_review_apply.py data/logs/makers_review_NN.json

{"makers": [{"id": ..., "website_url": "https://..." | "" (clears a wrong one),
             "logo": "<image URL found on the maker's own site>",
             "logo_on_dark": true, "country": "MK", "kind": "manufacturer",
             "notes": "...", "en": "...", "mk": "...", "sq": "..."}],
 "brands": [{"id": ..., "manufacturer_id": "<uuid>" | null, "en": ..., "mk": ..., "sq": ...}]}

en/mk/sq are descriptions: en goes to the row, mk/sq to its translations.

Only the keys given change. A logo goes through image_store.store_logo()
(downloaded to R2; the database refuses outside URLs). Brand -> maker links
change brands.manufacturer_id only: names don't follow, so a brand whose
names carry the old maker still needs brand_fix_ops.py.
"""
import json
import sys

import db
from image_store import store_logo

ACTOR = "9df8c26c-fcb8-4988-b061-c797610e0a92"
MAKER_COLS = ("website_url", "logo_url", "logo_on_dark", "country", "kind", "notes")


def describe(c, table: str, tt: str, key: str, x: dict) -> dict | None:
    """Writes x's en/mk/sq description; returns the old values."""
    if "en" not in x:
        return None
    old = c.execute(f"select description from {table} where id=%s", (x["id"],)).fetchone()[0]
    tr = dict(c.execute(f"select locale, description from {tt} where {key}=%s and locale in ('mk','sq')",
                        (x["id"],)).fetchall())
    c.execute(f"update {table} set description=%s where id=%s", (x["en"], x["id"]))
    for loc in ("mk", "sq"):
        c.execute(f"""insert into {tt} ({key}, locale, description, created_by, updated_by) values (%s,%s,%s,%s,%s)
            on conflict ({key}, locale) do update set description=excluded.description,
            updated_by=excluded.updated_by, updated_at=now()""", (x["id"], loc, x[loc], ACTOR, ACTOR))
    return {"en": old, "mk": tr.get("mk"), "sq": tr.get("sq")}


def main() -> None:
    path = sys.argv[1]
    data = json.load(open(path))
    revert = {"makers": [], "brands": []}
    with db.connect() as c:
        c.execute("select set_config('smetka.actor_id', %s, false)", (ACTOR,))
        for m in data.get("makers", []):
            old = c.execute(f"select {', '.join(MAKER_COLS)} from manufacturers where id=%s", (m["id"],)).fetchone()
            if old is None:
                print("MISSING maker", m["id"])
                continue
            new = {k: m[k] for k in MAKER_COLS if k in m}
            if "website_url" in new:
                new["website_url"] = new["website_url"] or None
            if m.get("logo"):
                url = store_logo("manufacturers", m["id"], "logo", m["logo"])
                if url:
                    new["logo_url"] = url
            entry = {"id": m["id"], **{k: v for k, v in zip(MAKER_COLS, old) if k in new}}
            if new:
                c.execute(f"update manufacturers set {', '.join(f'{k}=%s' for k in new)} where id=%s",
                          (*new.values(), m["id"]))
            d = describe(c, "manufacturers", "manufacturer_translations", "manufacturer_id", m)
            if d:
                entry["description"] = d
            if len(entry) > 1:
                revert["makers"].append(entry)
        for b in data.get("brands", []):
            old = c.execute("select manufacturer_id from brands where id=%s", (b["id"],)).fetchone()
            if old is None:
                print("MISSING brand", b["id"])
                continue
            entry = {"id": b["id"]}
            if "manufacturer_id" in b:
                entry["manufacturer_id"] = str(old[0]) if old[0] else None
                c.execute("update brands set manufacturer_id=%s where id=%s", (b["manufacturer_id"], b["id"]))
            d = describe(c, "brands", "brand_translations", "brand_id", b)
            if d:
                entry["description"] = d
            revert["brands"].append(entry)
        c.commit()
    out = path.replace(".json", "_revert.json")
    json.dump(revert, open(out, "w"), ensure_ascii=False, indent=1)
    print(f"makers changed {len(revert['makers'])}, brands changed {len(revert['brands'])}; revert: {out}")


if __name__ == "__main__":
    main()
