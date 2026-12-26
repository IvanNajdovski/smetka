"""Turn product_label_data (label text from GS1 katalog.mk and later other
sources) into gold_product_dietary facts, matched by barcode or, for a
source with no barcode, by the gold product the row names.

Only positive readings are taken from free text: an ingredient list that
names milk means "contains milk"; one that doesn't name it proves nothing
(lists are abbreviated, "may contain" lines are separate). "No" comes only
from an explicit field: a ticked vegan/vegetarian/posen box, or an alcohol
percentage of 0. Allergen lists are never marked complete from here.

A label value replaces a rule value; it never replaces a person's (manual).

    uv run label_facts.py            # dry run
    uv run label_facts.py --apply
    uv run label_facts.py --source ramstore [--apply]   # one label source only, no Open Food Facts
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter

# GS1 MK allergen names (the food agency's list) -> EU-14 keys
DECLARED = [
    ('глутен', 'gluten'), ('млеко', 'milk'), ('јајца', 'eggs'), ('кикирит', 'peanuts'),
    ('костенливо', 'tree_nuts'), ('соја', 'soy'), ('риба', 'fish'), ('ракообраз', 'crustaceans'),
    ('мекотел', 'molluscs'), ('сусам', 'sesame'), ('целер', 'celery'), ('синап', 'mustard'),
    ('сулф', 'sulphites'), ('лупин', 'lupin'),
]
# words in an ingredient list that mean the allergen is in it
INGREDIENT_ALLERGENS = {
    'gluten': r'пченич|пченица|\bрж|ржан|јачмен|овес|овесн|спелта|глутен|griz|гриз',
    'milk': r'млеко|млечн|сурутк|лактоз|путер|павлак|казеин|кашкавал|сирење|кајмак',
    'eggs': r'јајц|јајчен|жолчк|белтак',
    'peanuts': r'кикирит|кикирики',
    'tree_nuts': r'лешни|бадем|орев|ореви|фстак|кашу|макадам|пекан',
    'soy': r'соја|сојин|сојино|соин',
    'fish': r'\bриба|рибин|рибно|туна|сардин|аншоа',
    'sesame': r'сусам|таан|тахини',
    'celery': r'целер',
    'mustard': r'синап|сенф',
    'sulphites': r'сулфит|сулфур диоксид|\bе ?22[0-8]\b|\be ?22[0-8]\b',
}
PORK_RE = re.compile(r'свин|сланин|бекон|свинска маст', re.I)
# meat words that aren't pork; "месо" alone covers both
MEAT_RE = re.compile(r'свин|говед|јунеш|телеш|пилеш|мисирк|живин|јагнеш|месо|месен|шунк|сланин|бекон', re.I)
GELATIN_RE = re.compile(r'желатин', re.I)
ADDITIVE_RE = re.compile(r'\b[EЕeе]\s?-?(\d{3,4}[a-dA-D]?)\b')
SOURCE = 'gs1_mk'
PROTECTED = ('manual',)


def declared_allergens(text: str | None) -> list[str]:
    if not text:
        return []
    t = text.lower()
    return sorted({key for word, key in DECLARED if word in t})


# phrases that name an allergen word without containing it
NOT_ALLERGEN_RE = re.compile(
    r'какао ?путер|путер од (кикирики|кикиритки|бадем|лешни)\w*|млечн\w* киселин\w*|'
    r'(кокосов|бадемов|овесн|оризов|сојин|сојино|растителн)\w* млеко|(пченкар|пченк|оризов|палент)\w* гриз|без \w+', re.I)


# traces aren't ingredients: "Може да содржи траги од млеко" says nothing about milk in it
MAY_CONTAIN_RE = re.compile(r'мож[еe]\w* д[аa] (?:содрж|има)\w*[^.;]*|(?:содржи )?траг\w* (?:од|на) [^.;]*', re.I)


def ingredient_allergens(text: str | None) -> list[str]:
    if not text:
        return []
    t = NOT_ALLERGEN_RE.sub(' ', MAY_CONTAIN_RE.sub(' ', text.lower()))
    return sorted(k for k, rx in INGREDIENT_ALLERGENS.items() if re.search(rx, t))


def additives(text: str | None) -> list[str]:
    if not text:
        return []
    return sorted({'E' + m.upper() for m in ADDITIVE_RE.findall(text)})


def label_facts(row: dict) -> dict:
    """{field: (value, source)} from one product_label_data row."""
    out: dict = {}
    f = row.get('fields') or {}
    ingr = row.get('ingredients_text')
    src = row.get('source', SOURCE)

    allergens = sorted(set(declared_allergens(row.get('allergens_text'))) | set(ingredient_allergens(ingr)))
    if allergens:
        out['allergens'] = (allergens, src)
    adds = additives(ingr)
    if adds:
        out['additives'] = (adds, src)
    if ingr and PORK_RE.search(ingr):
        out['contains_pork'] = (True, src)
        out['contains_meat'] = (True, src)
    elif ingr and MEAT_RE.search(ingr):
        out['contains_meat'] = (True, src)
    if 'milk' in allergens:
        out['contains_dairy'] = (True, src)
    if 'eggs' in allergens:
        out['contains_egg'] = (True, src)
    if 'fish' in allergens:
        out['contains_fish'] = (True, src)

    alc = f.get('lblPrikazPercentageAlcohol')
    if alc not in (None, ''):
        try:
            out['contains_alcohol'] = (float(str(alc).replace(',', '.')) > 0, src)
        except ValueError:
            pass
    if f.get('chkVegan') is True:
        out.update(is_vegan=(True, src), is_vegetarian=(True, src), contains_meat=(False, src),
                   contains_pork=(False, src), contains_fish=(False, src), contains_dairy=(False, src),
                   contains_egg=(False, src))
    elif f.get('chkVegetarian') is True:
        out.update(is_vegetarian=(True, src), contains_meat=(False, src), contains_pork=(False, src),
                   contains_fish=(False, src))
    if f.get('chkPosen') is True:
        out.update(contains_meat=(False, src), contains_pork=(False, src), contains_dairy=(False, src),
                   contains_egg=(False, src))
    # a tick that contradicts the ingredient list: trust neither
    for k in ('contains_meat', 'contains_dairy', 'contains_egg', 'contains_pork'):
        if out.get(k, (None,))[0] is False and (
                (k == 'contains_dairy' and 'milk' in allergens) or (k == 'contains_egg' and 'eggs' in allergens)
                or (k in ('contains_meat', 'contains_pork') and ingr and MEAT_RE.search(ingr))):
            for drop in (k, 'is_vegan', 'is_vegetarian'):
                out.pop(drop, None)
    # what the ingredients show always stands
    if 'milk' in allergens:
        out['contains_dairy'] = (True, src)
    if 'eggs' in allergens:
        out['contains_egg'] = (True, src)
    if ingr and MEAT_RE.search(ingr):
        out['contains_meat'] = (True, src)
    if out.get('contains_meat', (None,))[0] is True or out.get('contains_fish', (None,))[0] is True:
        out['is_vegan'] = (False, src)
        out['is_vegetarian'] = (False, src)
    elif out.get('contains_dairy', (None,))[0] is True or out.get('contains_egg', (None,))[0] is True:
        out['is_vegan'] = (False, src)
    if ingr and GELATIN_RE.search(ingr) and 'contains_pork' not in out:
        # gelatin is often pork; without the animal named, pork is unknown
        out['is_vegan'] = (False, src)
        out['is_vegetarian'] = (False, src)
    return out


OFF_ALLERGENS = {
    'en:gluten': 'gluten', 'en:milk': 'milk', 'en:eggs': 'eggs', 'en:peanuts': 'peanuts',
    'en:nuts': 'tree_nuts', 'en:soybeans': 'soy', 'en:fish': 'fish', 'en:crustaceans': 'crustaceans',
    'en:molluscs': 'molluscs', 'en:sesame-seeds': 'sesame', 'en:celery': 'celery',
    'en:mustard': 'mustard', 'en:sulphur-dioxide-and-sulphites': 'sulphites', 'en:lupin': 'lupin',
}


def off_facts(row: dict) -> dict:
    """Open Food Facts (crowd data, often another market's pack): positives,
    NOVA and Nutri-Score only."""
    src = 'open_food_facts'
    out: dict = {}
    alg = sorted({OFF_ALLERGENS[a] for a in row.get('allergens') or [] if a in OFF_ALLERGENS})
    if alg:
        out['allergens'] = (alg, src)
        if 'milk' in alg:
            out['contains_dairy'] = (True, src)
        if 'eggs' in alg:
            out['contains_egg'] = (True, src)
        if 'fish' in alg:
            out['contains_fish'] = (True, src)
        if out.keys() & {'contains_dairy', 'contains_egg', 'contains_fish'}:
            out['is_vegan'] = (False, src)
        if 'contains_fish' in out:
            out['is_vegetarian'] = (False, src)
    adds = additives(row.get('ingredients_text'))
    if adds:
        out['additives'] = (adds, src)
    if row.get('nova_group') in (1, 2, 3, 4):
        out['nova_group'] = (row['nova_group'], src)
    g = (row.get('nutriscore_grade') or '').upper()
    if g in ('A', 'B', 'C', 'D', 'E'):
        out['nutri_score'] = (g, src)
    return out


def merge(existing: dict | None, facts: dict) -> dict | None:
    cur = dict(existing or {})
    sources = dict(cur.get('sources') or {})
    changed = {}
    for field, (value, src) in facts.items():
        if (sources.get(field) or '').startswith(PROTECTED):
            continue
        if field in ('allergens', 'additives') and cur.get(field):
            value = sorted(set(cur[field]) | set(value))  # earlier sources' entries stay
        elif src == 'open_food_facts' and (sources.get(field) or '').startswith('gs1'):
            continue  # the MK label beats another market's pack
        if cur.get(field) != value or sources.get(field) != src:
            changed[field] = value
            sources[field] = src
    if not changed:
        return None
    changed['sources'] = sources
    return changed


def main() -> None:
    import db

    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--source')
    args = ap.parse_args()
    cols = ('contains_meat', 'contains_pork', 'contains_fish', 'contains_dairy', 'contains_egg',
            'contains_oil', 'contains_alcohol', 'is_vegan', 'is_vegetarian', 'allergens', 'additives',
            'nova_group', 'nutri_score')
    with db.connect() as conn, conn.cursor() as cur:
        # by barcode, or by gold product for sources with no barcode (0098)
        cur.execute("""select g.gold_product_id::text, d.id::text, d.source, d.ingredients_text, d.allergens_text, d.fields
                       from product_label_data d
                       join lateral (select b.gold_product_id from gold_product_barcodes b where b.barcode = d.barcode
                                     union select d.gold_product_id where d.gold_product_id is not null) g on true
                       where d.found and (%(s)s::text is null or d.source = %(s)s) order by d.fetched_at""", {'s': args.source})
        labels = cur.fetchall()
        cur.execute("""select b.gold_product_id::text, p.allergens, p.ingredients_text, p.nova_group, p.nutriscore_grade
                       from product_data p join gold_product_barcodes b on b.barcode = p.barcode
                       where p.source = 'open_food_facts'""")
        off = [] if args.source else cur.fetchall()
        cur.execute(f"select gold_product_id::text, {', '.join(cols)}, sources from gold_product_dietary")
        existing = {r[0]: dict(zip(cols + ('sources',), r[1:])) for r in cur.fetchall()}
        stats: Counter = Counter()
        writes = 0
        rows = [(gid, None, off_facts({'allergens': a, 'ingredients_text': i, 'nova_group': n, 'nutriscore_grade': g}))
                for gid, a, i, n, g in off]
        rows += [(gid, label_id, label_facts({'source': source, 'ingredients_text': ingr,
                                              'allergens_text': alg, 'fields': fields}))
                 for gid, label_id, source, ingr, alg, fields in labels]
        for gid, label_id, facts in rows:
            for k, (v, _) in facts.items():
                stats[f'{k}={v if not isinstance(v, list) else "list"}'] += 1
            change = merge(existing.get(gid), facts)
            if change is None:
                continue
            existing[gid] = {**(existing.get(gid) or {}), **change}
            writes += 1
            if args.apply:
                if label_id:
                    change['label_data_id'] = label_id
                names = list(change)
                vals = [json.dumps(change[n]) if n == 'sources' else change[n] for n in names]
                cur.execute(
                    f"""insert into gold_product_dietary (gold_product_id, {', '.join(names)})
                        values (%s, {', '.join(['%s'] * len(names))})
                        on conflict (gold_product_id) do update set
                        {', '.join(f'{n} = excluded.{n}' for n in names)}, updated_at = now()""",
                    [gid, *vals])
        for k, n in sorted(stats.items()):
            print(f'{n:6d} {k}')
        print(f"{'applied' if args.apply else 'would write'}: {writes} products from {len(off)} OFF records + {len(labels)} labels")
        if args.apply:
            conn.commit()


if __name__ == '__main__':
    main()
