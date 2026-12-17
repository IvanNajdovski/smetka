"""Category and name rules for gold_product_dietary.

Fills only what a product's category makes certain; everything else stays null
(unknown). A rule never overrides a value from a label, an LLM read of a label
or a person: it writes a field only when that field is empty or was itself
written by a rule. Posno is derived from these fields elsewhere, not stored.

    uv run dietary_rules.py            # dry run: counts per rule
    uv run dietary_rules.py --apply
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter

FIELDS = ('contains_meat', 'contains_pork', 'contains_fish', 'contains_dairy', 'contains_egg',
          'contains_oil', 'contains_alcohol', 'is_vegan', 'is_vegetarian')
RULE_PREFIXES = ('category_rule:', 'name_rule:')

# single-ingredient fresh produce: nothing animal, no oil, no EU-14 allergen
FRESH_PRODUCE = {
    'Apples', 'Apricot', 'Berries', 'Grapes', 'Aromatic Herbs', 'Arugula', 'Bananas', 'Beetroot', 'Carrot', 'Cherry',
    'Cucumber', 'Eggplant', 'Exotic fruit', 'Fresh figs', 'Fresh fruit', 'Fresh pepper',
    'Fresh tomatoes', 'Fresh vegetables', 'Hot Peppers', 'Kiwi', 'Leeks', 'Lemon',
    'Lettuce & salad greens', 'Mandarin', 'Mushrooms', 'Onion', 'Oranges', 'Other fruit',
    'Peaches and nectarines', 'Pears and plums', 'Potatoes', 'Watermelon', 'Zucchini',
}
# plant foods: no meat, fish, dairy or egg; oil and allergens unknown
PLANT = {
    'Cabbage leaf', 'Sauerkraut & cabbage leaves', 'Dried vegetables', 'Canned Beetroot', 'Canned Gherkins', 'Canned Hot Peppers',
    'Canned Mushrooms', 'Canned Peppers', 'Canned Vegetables - Peas', 'Canned fruit & compote',
    'Frozen Fruit', 'Frozen Vegetables', 'Pickles', 'Fruit Puree', 'Juices & nectars',
    'Carbonated Juice', 'Syrups', 'Iced teas', 'Vegan Food', 'Plant-based Milk',
    'Plant-based cheeses', 'Hummus',
}
# no meat or fish, other things possible (chocolate coating, cheese or anchovy filling)
NO_MEAT = {'Dried fruits', 'Olives', 'Canned Vegetables - Other', 'Energy & sports drinks'}
PORK_MEAT = {'Pork Meat', 'Pork Lard & Bacon', 'Pork rinds', 'Smoked & cured pork', 'Kulen'}
# raw cuts of a non-pork animal; pork=no only when the name shows no processing
RAW_NON_PORK = {'Chicken Breast', 'Chicken Legs and Wings', 'Whole chicken',
                'Fresh Poultry - Turkey', 'Beef & veal', 'Lamb & other meat'}
OTHER_MEAT = {'Beef Sudjuk', 'Chicken Meat Products', 'Cold cut sliced meat', 'Frankfurters',
              'Minced meat', 'Mortadella', 'Offal', 'Pivtija (Head Cheese/Aspic)',
              'Pljeskavicas and Kebabs', 'Poultry salami & cold cuts', 'Roasted Meat', 'Salami',
              'Sausages', 'Smoked & cured beef', 'Vacuum-packed ham', 'Canned Meat', 'Pâtés',
              'Frozen meat'}
DAIRY_PLAIN = {'Milk', 'Plain Yogurt', 'Sour milk', 'Kefir', 'Ayran & cultured milks', 'Butter',
               'Sour Cream', 'Cooking Cream', 'Kaymak', 'Canned/preserved milk'}
# hard cheeses may carry egg lysozyme (E1105), so egg stays unknown
CHEESE = {'White cheese', 'Feta & soft cheeses', 'Yellow Cheese', 'Edam, gouda & hard cheeses',
          'Parmesan', 'Mozzarella', 'Grilling cheese', 'Whey Cheese / Urda', 'Sliced cheese',
          'Processed Cheese'}
# dairy, but gelatin or added meat possible
DAIRY_OTHER = {'Fruit Yogurt', 'Milk drinks', 'Whipping cream', 'Cream cheese & spreads'}
FISH = {'Fish', 'Salmon', 'Tuna', 'Canned Fish'}
SEAFOOD = {'Seafood', 'Frozen fish & seafood'}
WINE = {'Red wine', 'Rosé wine', 'Sparkling wine & champagne', 'White Wine', 'Wine'}
SPIRITS = {'Brandy', 'Gin', 'Ouzo', 'Ouzo & Mastika', 'Rakija', 'Rum', 'Tequila', 'Vodka', 'Whisky'}
OTHER_ALCOHOL = {'Aperitifs & bitters', 'Cocktails', 'Liqueur', 'Cider'}

# not пршут: beef пршута exists. Not 'Свинг' (Swing, a brand line)
PORK_RE = re.compile(r'свин(?!г)|сланин|бекон|чварк|панцет|прасеш|\bpork|bacon|pancetta', re.I)
# 'со вкус на сланина' is a flavouring, usually not pork
FLAVOUR_OF_RE = re.compile(r'вкус|flavou?r', re.I)
MEAT_RE = re.compile(r'шунк|салам(?!ур)|сланин|бекон|месо|пилешк|говед|јунешк|телешк|мисирк|\bham\b|meat|chicken', re.I)
PROCESSED_RE = re.compile(r'маринир|маринад|полнет|ролат|панир|ќебап|кебап|колбас|кобас|сувомеснат|'
                          r'пушен|печен|сос|зачин|наполитан|виршл|плескав|marinat|smoked|breaded', re.I)
# a plant category's product whose name says it holds an animal ingredient
# (peppers stuffed with cheese or tuna, "grill mix" patties filed under frozen
# vegetables): that field is yes, not no. Plant-based products name what they
# imitate (растителен кашкавал), so their own categories are left out.
PLANT_BASED = {'Vegan Food', 'Plant-based cheeses', 'Plant-based Milk'}
NAME_DAIRY_RE = re.compile(r'сирењ|урда|кашкавал|павлак|кајмак|во крема|крем сирење|млечн|моцарел|'
                           r'гауда|пармез|фета|јогурт|\bcheese|cream\b', re.I)
NAME_MEAT_RE = re.compile(r'грил смес|ќебап|кебап|плескав|пљеск|шунк|салам(?!ур)|сланин|бекон|месо|'
                          r'пилешк|говед|јунешк|телешк|мисирк|\bham\b|meat|chicken', re.I)
NAME_FISH_RE = re.compile(r'туна|риба|рибн|лосос|сардин|скуш|инќун|аншоа|\btuna|anchov', re.I)
NAME_EGG_RE = re.compile(r'јајц|јајчен|\begg', re.I)
NAME_ANIMAL = (('contains_dairy', NAME_DAIRY_RE), ('contains_meat', NAME_MEAT_RE),
               ('contains_fish', NAME_FISH_RE), ('contains_egg', NAME_EGG_RE))
NO_MEAT_NAME_RE = re.compile(r'туна|риб|tuna|fish|зеленч|vegan|веган|соја|soy|растител|plant', re.I)
NON_ALCOHOLIC_RE = re.compile(r'безалкох|без алкохол|non[- ]?alcoholic|alcohol[- ]free|\b0[.,]0\b', re.I)
GLUTEN_FREE_RE = re.compile(r'без глутен|gluten[- ]free', re.I)
CELERY_RE = re.compile(r'целер|celery', re.I)
FLAVOURED_RE = re.compile(r'вкус|арома|лимон|flavou?r', re.I)


def _set(out: dict, rule: str, **kw) -> None:
    for k, v in kw.items():
        out[k] = (v, rule)


def rule_facts(main: str | None, sub: str | None, name: str, name_en: str = '') -> dict:
    """Facts a category and name make certain: {field: (value, source)}.

    Fields are FIELDS plus 'allergens' (list) and 'allergens_complete' (bool)."""
    text = f'{name} {name_en}'
    out: dict = {}
    no_animal = dict(contains_meat=False, contains_pork=False, contains_fish=False,
                     contains_dairy=False, contains_egg=False)
    if sub in FRESH_PRODUCE and main == 'Fruit & Vegetables':
        r = 'category_rule:fresh_produce'
        _set(out, r, **no_animal, contains_oil=False, contains_alcohol=False, is_vegan=True, is_vegetarian=True)
        _set(out, r, allergens=['celery'] if CELERY_RE.search(text) else [], allergens_complete=True)
    elif sub in PLANT:
        facts = dict(no_animal)
        named = set()
        if sub not in PLANT_BASED:
            for field, rx in NAME_ANIMAL:
                if rx.search(text) and not FLAVOUR_OF_RE.search(text):
                    named.add(field)
                elif rx.search(text):  # 'со вкус на сирење': a flavouring, unknown
                    facts.pop(field)
        _set(out, 'category_rule:plant', **{k: v for k, v in facts.items() if k not in named})
        for field in named:
            _set(out, 'name_rule:animal', **{field: True})
        if 'contains_meat' in named:
            facts.pop('contains_pork', None)
            out.pop('contains_pork', None)
        if sub == 'Hummus':
            _set(out, 'category_rule:plant', allergens=['sesame'])
    elif sub == 'Water':
        r = 'category_rule:water'
        _set(out, r, **no_animal, contains_alcohol=False)
        if not FLAVOURED_RE.search(text):
            _set(out, r, is_vegan=True, is_vegetarian=True)
            _set(out, r, contains_oil=False, allergens=[], allergens_complete=True)
    elif sub in NO_MEAT:
        if not NAME_MEAT_RE.search(text):
            _set(out, 'category_rule:no_meat', contains_meat=False, contains_pork=False)
    elif sub in PORK_MEAT:
        _set(out, 'category_rule:pork_meat', contains_meat=True, contains_pork=True)
    elif sub in RAW_NON_PORK:
        r = 'category_rule:raw_meat'
        _set(out, r, contains_meat=True)
        if not PROCESSED_RE.search(text) and not PORK_RE.search(text):
            _set(out, r, contains_pork=False, contains_fish=False, contains_dairy=False,
                 contains_egg=False, contains_alcohol=False, allergens=[], allergens_complete=True)
    elif sub in OTHER_MEAT:
        if not (sub == 'Pâtés' and NO_MEAT_NAME_RE.search(text)) and \
           not (sub == 'Frozen meat' and NO_MEAT_NAME_RE.search(text)):
            _set(out, 'category_rule:meat', contains_meat=True)
    elif sub in DAIRY_PLAIN:
        r = 'category_rule:dairy_plain'
        _set(out, r, contains_dairy=True, allergens=['milk'])
        if not MEAT_RE.search(text):
            _set(out, r, contains_meat=False, contains_pork=False, contains_fish=False,
                 contains_egg=False, contains_alcohol=False)
        else:
            _set(out, r, contains_meat=True)
    elif sub in CHEESE:
        r = 'category_rule:cheese'
        _set(out, r, contains_dairy=True, allergens=['milk'])
        if not MEAT_RE.search(text):
            _set(out, r, contains_meat=False, contains_pork=False, contains_fish=False)
        else:
            _set(out, r, contains_meat=True)
    elif sub in DAIRY_OTHER:
        _set(out, 'category_rule:dairy', contains_dairy=True, allergens=['milk'])
    elif sub == 'Margarine':
        _set(out, 'category_rule:margarine', contains_oil=True, contains_meat=False, contains_pork=False)
    elif sub == 'Eggs' and main == 'Dairy Products':
        r = 'category_rule:eggs'
        _set(out, r, contains_egg=True, contains_meat=False, contains_pork=False, contains_fish=False,
             contains_dairy=False, contains_oil=False, contains_alcohol=False,
             allergens=['eggs'], allergens_complete=True)
    elif sub in FISH:
        _set(out, 'category_rule:fish', contains_fish=True, contains_meat=False, contains_pork=False,
             allergens=['fish'])
    elif sub in SEAFOOD:
        _set(out, 'category_rule:seafood', contains_fish=True, contains_meat=False, contains_pork=False)
    elif main == 'Alcoholic Beverages':
        r = 'category_rule:alcohol'
        if not NON_ALCOHOLIC_RE.search(text):
            _set(out, r, contains_alcohol=True)
        if sub in WINE:
            _set(out, r, contains_meat=False, contains_pork=False, allergens=['sulphites'])
        elif sub == 'Beer':
            _set(out, r, contains_meat=False, contains_pork=False)
            if not GLUTEN_FREE_RE.search(text):
                _set(out, r, allergens=['gluten'])
        elif sub in SPIRITS:
            _set(out, r, contains_meat=False, contains_pork=False, contains_fish=False,
                 contains_dairy=False, contains_egg=False)
    for k in ('contains_meat', 'contains_fish'):
        if out.get(k, (None,))[0] is True:
            _set(out, out[k][1], is_vegan=False, is_vegetarian=False)
    if out.get('contains_dairy', (None,))[0] is True or out.get('contains_egg', (None,))[0] is True:
        _set(out, (out.get('contains_dairy') or out['contains_egg'])[1], is_vegan=False)
    # the name naming pork beats any category default
    if PORK_RE.search(text) and not FLAVOUR_OF_RE.search(text) and main in ('Meat', 'Dairy Products', 'Frozen & Canned Food', 'Snacks',
                                         'Bread & Bakery', 'Fish & Seafood', 'Spices & Condiments'):
        _set(out, 'name_rule:pork', contains_pork=True, contains_meat=True, is_vegan=False, is_vegetarian=False)
    return out


def merge(existing: dict | None, facts: dict) -> dict | None:
    """Return the column values to write, or None when nothing changes.

    existing: the current row ({col: value, 'sources': {...}}) or None."""
    cur = dict(existing or {})
    sources = dict(cur.get('sources') or {})
    changed = {}
    # a rule's "no" the rules no longer give (the product changed category or
    # name) is unknown again: a Felix pouch once filed as fresh produce kept
    # "no meat". A "yes" stays: it's still the likelier answer
    for field, old_src in list(sources.items()):
        if old_src.startswith(RULE_PREFIXES) and field not in facts and cur.get(field) is False \
                and field in FIELDS:
            changed[field] = None
            del sources[field]
    for field, (value, src) in facts.items():
        old_src = sources.get(field)
        if old_src and not old_src.startswith(RULE_PREFIXES):
            continue  # a label, an LLM read or a person set it
        if cur.get(field) != value or old_src != src:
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
    args = ap.parse_args()
    cols = FIELDS + ('allergens', 'allergens_complete')
    with db.connect() as conn, conn.cursor() as cur:
        cur.execute("""select g.id::text, p.name_en, k.name_en, g.canonical_name, coalesce(g.canonical_name_en, '')
                       from gold_products g join categories k on k.id = g.category_id
                       left join categories p on p.id = k.parent_id""")
        products = cur.fetchall()
        cur.execute(f"select gold_product_id::text, {', '.join(cols)}, sources from gold_product_dietary")
        existing = {r[0]: dict(zip(cols + ('sources',), r[1:])) for r in cur.fetchall()}
        by_rule: Counter = Counter()
        writes = 0
        for gid, main_en, sub_en, name, name_en in products:
            if main_en is None:  # a top-level category: no subcategory rule applies
                main_en, sub_en = sub_en, None
            facts = rule_facts(main_en, sub_en, name, name_en)
            if not facts and gid not in existing:
                continue
            for _, src in facts.values():
                by_rule[src] += 1
            change = merge(existing.get(gid), facts)
            if change is None:
                continue
            writes += 1
            if args.apply:
                names = list(change)
                vals = [json.dumps(change[n]) if n == 'sources' else change[n] for n in names]
                cur.execute(
                    f"""insert into gold_product_dietary (gold_product_id, {', '.join(names)})
                        values (%s, {', '.join(['%s'] * len(names))})
                        on conflict (gold_product_id) do update set
                        {', '.join(f'{n} = excluded.{n}' for n in names)}, updated_at = now()""",
                    [gid, *vals])
        for src, n in sorted(by_rule.items()):
            print(f'{n:7d} field values from {src}')
        print(f"{'applied' if args.apply else 'would write'}: {writes} products")
        if args.apply:
            conn.commit()


if __name__ == '__main__':
    main()
