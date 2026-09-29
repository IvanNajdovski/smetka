"""Flag silver_products filed in the wrong DEPARTMENT, judged by their own
product word — no model calls.

Most raw strings start with the product noun ("ПЕШКИР …", "ЧАША …",
"TRENERKI …"). Across the whole corpus most such words live almost
entirely in one department (main category): towels in household, glasses
in kitchen, tracksuits in clothing. A row whose head word is decisive for
department X but which is filed under department Y is almost always a
misfile (found by hand 2026-09-29: tracksuits under cappuccino, a duvet
under rosé wine, hole punches under kitchen appliances).

For each such row this proposes the word's most common subcategory inside
department X and, with --apply, queues it in category_review_candidates
for /admin/category-review. A (row, suggestion) pair that was already
reviewed — or is pending — is never queued again.

    uv run python audit_category_words.py            # dry run: counts + samples
    uv run python audit_category_words.py --apply
"""

import argparse
import collections
import re

import db
from categorize import _script_normalize as norm

MIN_ROWS = 12      # a word must appear on at least this many categorised rows
MIN_SHARE = 0.9    # ... and at least this share of them in one department


# skipped when first: fillers and adjectives ("ЖЕНСКИ АПАРАТ ЗА БРИЧЕЊЕ" is a
# shaver, "МЛЕЧЕН ДЕСЕРТ" a dessert — the noun comes second)
FILLER = {norm(w) for w in (
    "СЕТ", "SET", "НОВО", "NOVO", "МИНИ", "MINI", "МАКСИ", "MAKSI", "ПРОМО", "АКЦИЈА", "ПАКЕТ",
    "ЖЕНСКИ", "ЖЕНСКА", "ЖЕНСКО", "МАШКИ", "МАШКА", "МАШКО", "ДЕТСКИ", "ДЕТСКА", "ДЕТСКО",
    "МЛЕЧЕН", "МЛЕЧНА", "МЛЕЧНО", "МЛЕЧНИ", "ГОЛЕМ", "ГОЛЕМА", "МАЛ", "МАЛА", "ЕКСТРА", "EKSTRA",
    "ОРГАНСКИ", "ОРГАНСКА", "БИО", "BIO", "ВОДООТПОРЕН", "ВОДООТПОРНА", "ПЛАСТИЧНА", "ПЛАСТИЧЕН", "СВЕЖ", "СВЕЖА", "СВЕЖО", "ЗАМРЗНАТ", "ЗАМРЗНАТА")}
# departments that hold every product type for their audience (pet
# sweaters, baby pajamas) — a clothing word there is not a misfile
MIXED_DEPARTMENTS = ("Производи за миленичиња", "Бебешки производи", "Автомобилски и велосипедски производи")
NEVER_SUGGEST = ("Останато",)  # the catch-all department is never a better home


def head_word(raw: str, brand_words: set[str]) -> str | None:
    """The product noun: the first token, or the second when the first is
    the row's own brand or a filler like СЕТ. Letters only, 3+ chars. Never
    looks further — a later token is usually a flavour or material
    ("ЛЕБ СО МАСЛИНКИ" is bread, not olives)."""
    toks = [norm(t.strip(".,;:()/-*")) for t in raw.split()[:2]]
    for i, t in enumerate(toks):
        if i == 0 and (t in brand_words or t in FILLER):
            continue
        return t if len(t) >= 3 and not re.search(r"\d", t) and t not in brand_words else None
    return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="queue the suggestions for review")
    args = ap.parse_args()

    with db.connect() as conn:
        cats = {str(i): (name, str(parent) if parent else None)
                for i, name, parent in conn.execute("select id, name, parent_id from categories")}
        main_of = lambda cid: cid if cats[cid][1] is None else cats[cid][1]
        rows = conn.execute(
            """select s.id, s.raw_string, s.category_id, b.canonical_name, b.canonical_name_en
               from silver_products s left join brands b on b.id = s.brand_id
               where s.category_id is not null"""
        ).fetchall()
        done = {(str(p), str(c)) for p, c in conn.execute(
            "select product_id, suggested_category_id from category_review_candidates")}

        heads = {}
        by_word_main = collections.defaultdict(collections.Counter)
        by_word_sub = collections.defaultdict(collections.Counter)
        for sid, raw, cat, bcn, ben in rows:
            bw = {norm(w) for n in (bcn, ben) if n for w in n.split()}
            w = head_word(raw, bw)
            if not w:
                continue
            cat = str(cat)
            heads[str(sid)] = (w, cat, raw)
            by_word_main[w][main_of(cat)] += 1
            by_word_sub[w][cat] += 1

        decisive = {}
        for w, cnt in by_word_main.items():
            total = sum(cnt.values())
            top_main, n = cnt.most_common(1)[0]
            if total >= MIN_ROWS and n / total >= MIN_SHARE:
                # suggest the word's commonest subcategory inside that department
                subs = [(c, k) for c, k in by_word_sub[w].most_common() if main_of(c) == top_main and c != top_main]
                decisive[w] = subs[0][0] if subs else top_main

        flagged = []
        for sid, (w, cat, raw) in heads.items():
            sugg = decisive.get(w)
            if cats[main_of(cat)][0] in MIXED_DEPARTMENTS:
                continue
            if sugg and cats[main_of(sugg)][0] in NEVER_SUGGEST:
                continue
            if sugg and main_of(cat) != main_of(sugg) and (sid, sugg) not in done:
                flagged.append((sid, raw, cat, sugg, w))

        print(f"{len(rows)} categorised rows, {len(decisive)} decisive head words, {len(flagged)} misfiled rows")
        per_word = collections.Counter(f[4] for f in flagged)
        print("most common words among flagged rows:", ", ".join(f"{w}={k}" for w, k in per_word.most_common(15)))
        import random; random.seed(11)
        for sid, raw, cat, sugg, w in random.sample(flagged, min(60, len(flagged))):
            print(f"  {raw[:55]:55} | {cats[cat][0]} -> {cats[sugg][0]}")

        if not args.apply or not flagged:
            return
        with conn.cursor() as cur:
            cur.executemany(
                """insert into category_review_candidates
                     (product_table, product_id, raw_text, current_category_id, suggested_category_id)
                   values ('silver_products', %s, %s, %s, %s)""",
                [(sid, raw[:400], cat, sugg) for sid, raw, cat, sugg, _ in flagged],
            )
        conn.commit()
        print(f"queued {len(flagged)} row(s) in /admin/category-review")


if __name__ == "__main__":
    main()
