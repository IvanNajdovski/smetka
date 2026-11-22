"""Offline translation of brand, manufacturer and chain names and descriptions.

    uv run translations_offline.py export OUT_DIR
    uv run translations_offline.py import ANSWERS.jsonl [--apply] [--model M]

export writes brands.jsonl, manufacturers.jsonl, chains.jsonl and
categories.jsonl (the base
text: Macedonian name, English name, English description). A translator
(docs/tasks/translations.md) writes answer lines:

    {"entity": "brand", "id": "<uuid>", "locale": "sq",
     "name": "<only when it differs from the English name>",
     "description": "<translated description>"}

import checks every line (known id and locale, the script fits the locale,
the description keeps the names in it) and upserts brand_translations /
manufacturer_translations / chain_translations / category_translations. A manufacturer answer with
locale "en" and a name fills manufacturers.name_en when it is empty; the
base columns are never overwritten. Dry run unless --apply.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import db

LOCALES = ("mk", "en", "sq")
CYRILLIC = re.compile(r"[Ѐ-ӿ]")
TABLES = {
    "brand": ("brand_translations", "brand_id", "brands"),
    "manufacturer": ("manufacturer_translations", "manufacturer_id", "manufacturers"),
    "chain": ("chain_translations", "chain_id", "chains"),
    "category": ("category_translations", "category_id", "categories"),
}


ENTITY = {"brands": "brand", "manufacturers": "manufacturer", "chains": "chain", "categories": "category"}


def export(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    queries = {
        "brands": """select b.id, b.canonical_name, b.canonical_name_en, b.description,
                            m.name, b.website_url
                     from brands b left join manufacturers m on m.id = b.manufacturer_id
                     where exists (select 1 from gold_products g where g.brand_id = b.id)
                        or b.description is not null
                     order by b.canonical_name_en""",
        "manufacturers": """select id, name, name_en, description, country, website_url
                            from manufacturers order by name""",
        "chains": "select id, name, null, null, null, website_url from chains order by name",
        "categories": """select c.id, c.name, c.name_en, null, p.name_en, null
                         from categories c left join categories p on p.id = c.parent_id
                         order by p.name_en nulls first, c.name_en""",
    }
    keys = {
        "brands": ("id", "name_mk", "name_en", "description_en", "maker", "website"),
        "manufacturers": ("id", "name", "name_en", "description_en", "country", "website"),
        "chains": ("id", "name", "name_en", "description_en", "_", "website"),
        "categories": ("id", "name_mk", "name_en", "_", "department_en", "_"),
    }
    with db.connect() as conn:
        for name, sql in queries.items():
            rows = conn.execute(sql).fetchall()
            done = {
                (str(r[0]), r[1])
                for r in conn.execute(
                    f"select {TABLES[ENTITY[name]][1]}, locale::text from {TABLES[ENTITY[name]][0]}"
                ).fetchall()
            }
            with (out / f"{name}.jsonl").open("w", encoding="utf-8") as f:
                for r in rows:
                    rec = {k: (str(v) if k == "id" else v) for k, v in zip(keys[name], r) if k not in ("_", "description_en") or v is not None}
                    rec["translated"] = sorted(loc for (i, loc) in done if i == rec["id"])
                    f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            print(f"{name}: {len(rows)} rows -> {out / (name + '.jsonl')}")


def _check(ans: dict, base: dict | None) -> str | None:
    if ans.get("entity") not in TABLES:
        return "unknown entity"
    if ans.get("locale") not in LOCALES:
        return "unknown locale"
    if base is None:
        return "unknown id"
    name, desc = ans.get("name"), ans.get("description")
    if not name and not desc:
        return "nothing to write"
    for text in (name, desc):
        if not text:
            continue
        if ans["locale"] == "sq" and CYRILLIC.search(text):
            return "Cyrillic in an Albanian text"
        if ans["locale"] == "en" and CYRILLIC.search(text):
            return "Cyrillic in an English text"
    if desc:
        if ans["locale"] == "mk" and not CYRILLIC.search(desc):
            return "Macedonian description without Cyrillic"
        src = base.get("description") or ""
        if src and not 0.5 <= len(desc) / len(src) <= 2.0:
            return f"length {len(desc)} vs source {len(src)}"
        # the brand's own Latin name must survive in Latin-script translations
        en = base.get("name_en") or ""
        if ans["locale"] == "sq" and en and en.lower() in src.lower() and en.lower() not in desc.lower():
            return f"description dropped the name {en!r}"
    return None


def import_answers(path: Path, apply: bool, model: str) -> None:
    answers = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    with db.connect(provider="claude") as conn:
        conn.execute("select set_config('smetka.actor_model', %s, false)", (model,))
        base = {}
        for entity, (_, _, table) in TABLES.items():
            name_en = {"brand": "canonical_name_en", "manufacturer": "name_en", "chain": "null", "category": "name_en"}[entity]
            desc = "description" if entity in ("brand", "manufacturer") else "null"
            for i, ne, d in conn.execute(f"select id, {name_en}, {desc} from {table}").fetchall():
                base[(entity, str(i))] = {"name_en": ne, "description": d}
        ok, bad = [], []
        for n, ans in enumerate(answers, 1):
            err = _check(ans, base.get((ans.get("entity"), ans.get("id"))))
            (bad if err else ok).append((n, ans, err))
        for n, ans, err in bad[:40]:
            print(f"line {n}: {err}: {ans.get('entity')} {ans.get('id')} {ans.get('locale')}")
        print(f"{len(ok)} ok, {len(bad)} rejected of {len(answers)}")
        if not apply:
            print("dry run; pass --apply to write")
            return
        filled_en = 0
        for _, ans, _ in ok:
            table, col, base_table = TABLES[ans["entity"]]
            if ans["entity"] == "manufacturer" and ans["locale"] == "en" and ans.get("name"):
                filled_en += conn.execute(
                    "update manufacturers set name_en = %s where id = %s and name_en is null",
                    (ans["name"], ans["id"]),
                ).rowcount
                if not ans.get("description"):
                    continue
            conn.execute(
                f"""insert into {table} ({col}, locale, name, description)
                    values (%s, %s, %s, %s)
                    on conflict ({col}, locale) do update
                    set name = coalesce(excluded.name, {table}.name),
                        description = coalesce(excluded.description, {table}.description)""",
                (ans["id"], ans["locale"], ans.get("name") or None, ans.get("description") or None),
            )
        conn.commit()
        print(f"wrote {len(ok)} answers; manufacturers.name_en filled: {filled_en}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export")
    e.add_argument("out", type=Path)
    i = sub.add_parser("import")
    i.add_argument("answers", type=Path)
    i.add_argument("--apply", action="store_true")
    i.add_argument("--model", default="", help="model that wrote the answers, stored as created_by_model")
    args = ap.parse_args()
    if args.cmd == "export":
        export(args.out)
    else:
        import_answers(args.answers, args.apply, args.model)


if __name__ == "__main__":
    main()
