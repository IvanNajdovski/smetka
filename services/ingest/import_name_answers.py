"""Import Macedonian + English names written by a Claude session from
`silver-input` (task format: zegin-names/TASK.md): names_NN.jsonl carries
the silver id ("sid"), answers_NN.jsonl the names. Dry run unless --apply.

  uv run import_name_answers.py --dir <worktree>/zegin-names [--apply]

Writes canonical_name, canonical_name_en and its confidence; a row the
session marked unclear or rated below 0.6 goes to review. A size the
session found is written only where the row had none. The log keeps the
old names so a bad batch can be reverted."""
import argparse, json
from datetime import datetime, timezone
from pathlib import Path
import db

REVIEW_BELOW = 0.6


def load(d: Path) -> list[dict]:
    rows = []
    for names in sorted(d.glob("names_*.jsonl")):
        answers = d / names.name.replace("names_", "answers_")
        if not answers.exists():
            print(f"skip {names.name}: no {answers.name}")
            continue
        sid = {r["id"]: r["sid"] for r in map(json.loads, names.read_text().splitlines()) if r}
        for a in map(json.loads, filter(None, answers.read_text().splitlines())):
            rows.append({**a, "sid": sid[a["id"]]})
    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True, type=Path)
    ap.add_argument("--model", default="claude-sonnet-5-5")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    rows = load(args.dir)
    with db.connect("anthropic") as conn:
        conn.execute("select set_config('smetka.actor_model', %s, false)", (args.model,))
        old = {r[0]: r[1:] for r in conn.execute(
            "select id::text, canonical_name, canonical_name_en, size_value, size_unit from silver_products where id::text = any(%s)",
            ([r["sid"] for r in rows],)).fetchall()}
        missing = [r["id"] for r in rows if r["sid"] not in old]
        sized = [r for r in rows if r.get("size") and r["sid"] in old and old[r["sid"]][2] is None]
        review = [r for r in rows if r.get("unclear") or r["confidence"] < REVIEW_BELOW]
        changed = [r for r in rows if r["sid"] in old and (old[r["sid"]][0], old[r["sid"]][1]) != (r["name_mk"], r["name_en"])]
        print(f"{len(rows)} answer(s); {len(missing)} silver row(s) gone; {len(changed)} name(s) change; "
              f"{len(sized)} size(s) added; {len(review)} to review")
        for r in changed[:8]:
            print(f"  {old[r['sid']][0][:45]:45} -> {r['name_mk'][:45]}\n  {str(old[r['sid']][1])[:45]:45} -> {r['name_en'][:45]}")
        if not args.apply:
            return
        with conn.cursor() as cur:
            cur.executemany("""update silver_products set canonical_name = %s, canonical_name_en = %s,
                               canonical_name_en_confidence = %s, canonical_name_en_review = %s where id = %s""",
                            [(r["name_mk"], r["name_en"], r["confidence"],
                              (r.get("unclear") or f"claude confidence {r['confidence']}") if r in review else None, r["sid"])
                             for r in rows if r["sid"] in old])
            cur.executemany("update silver_products set size_value = %s, size_unit = %s where id = %s and size_value is null",
                            [(r["size"]["value"], r["size"]["unit"], r["sid"]) for r in sized])
        conn.commit()
    log = [{"sid": r["sid"], "id": r["id"], "old": old[r["sid"]][:2], "new": [r["name_mk"], r["name_en"]]}
           for r in rows if r["sid"] in old]
    out = Path(__file__).resolve().parents[2] / "data" / "logs" / \
        f"name_answers_import_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.json"
    out.write_text(json.dumps(log, ensure_ascii=False, indent=1, default=str))
    print(f"wrote {len(log)} row(s); log {out}")


if __name__ == "__main__":
    main()
