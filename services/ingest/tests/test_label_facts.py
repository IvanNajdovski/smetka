"""Label text -> dietary facts: positives only from free text, "no" only from
an explicit tick, and words that name an allergen without containing it."""
import pytest

from label_facts import additives, declared_allergens, ingredient_allergens, label_facts, merge


@pytest.mark.parametrize('text,expected', [
    ('Таан, шеќер, чуенов екстракт, лимонска киселина (Е330), гликоза, ванила.', ['sesame']),
    ('шеќер, какао путер, какао маса, емулгатор сојин лецитин', ['soy']),
    ('вода, шеќер, млечна киселина', []),
    ('кокосово млеко 60%, вода', []),
    ('Пченично брашно. Полнење од сирење 30%: сирење 46%, млеко, вода', ['gluten', 'milk']),
    ('ориз, без глутен', []),
    ('кикиритки 95%, сол', ['peanuts']),
])
def test_ingredient_allergens(text, expected):
    assert ingredient_allergens(text) == expected


def test_declared_allergens_gs1_names():
    assert declared_allergens('житарици кои содржат глутен (пченица, рж, јачмен, овес); '
                              'костенливо овошје (бадеми,лешници,ореви,костени,фстаци)') == ['gluten', 'tree_nuts']


def test_additives_cyrillic_e():
    assert additives('лимонска киселина (Е330), Е 471, E322') == ['E322', 'E330', 'E471']


def test_unticked_box_is_unknown():
    f = label_facts({'ingredients_text': 'шеќер, вода', 'fields': {'chkVegan': False}})
    assert 'is_vegan' not in f and 'contains_meat' not in f


def test_vegan_tick_contradicted_by_milk_is_dropped():
    f = label_facts({'ingredients_text': 'шеќер, млеко во прав', 'fields': {'chkVegan': True}})
    assert f['is_vegan'][0] is False and 'contains_dairy' in f and f['contains_dairy'][0] is True


def test_pork_fat_in_ingredients():
    f = label_facts({'ingredients_text': 'брашно, свинска маст, сол', 'fields': {}})
    assert f['contains_pork'] == (True, 'gs1_mk') and f['is_vegetarian'][0] is False


def test_gelatin_without_animal_leaves_pork_unknown():
    f = label_facts({'ingredients_text': 'шеќер, желатин, арома', 'fields': {}})
    assert 'contains_pork' not in f and f['is_vegetarian'][0] is False


def test_alcohol_zero_means_no():
    assert label_facts({'fields': {'lblPrikazPercentageAlcohol': '0'}})['contains_alcohol'][0] is False


def test_label_overrides_rule_not_manual():
    existing = {'contains_pork': None, 'allergens': ['milk'],
                'sources': {'contains_pork': 'manual', 'allergens': 'category_rule:cheese'}}
    out = merge(existing, {'contains_pork': (True, 'gs1_mk'), 'allergens': (['soy'], 'gs1_mk')})
    assert 'contains_pork' not in out and out['allergens'] == ['milk', 'soy']


def test_off_scores_and_allergens():
    from label_facts import off_facts
    f = off_facts({'allergens': ['en:milk', 'en:nuts', 'en:unknown'], 'nova_group': 4, 'nutriscore_grade': 'e'})
    assert f['allergens'][0] == ['milk', 'tree_nuts'] and f['nova_group'][0] == 4 and f['nutri_score'][0] == 'E'


def test_mk_label_beats_off():
    out = merge({'contains_dairy': True, 'sources': {'contains_dairy': 'gs1_mk'}},
                {'contains_dairy': (True, 'open_food_facts'), 'nova_group': (3, 'open_food_facts')})
    assert 'contains_dairy' not in out and out['nova_group'] == 3


@pytest.mark.parametrize('text,found', [
    ('Пченкарен гриз (палента). Може да содржи траги на глутен и соја.', []),
    ('ПЧЕНИЧНО БРАШНО, ШЕЌЕР. МОЖЕ ДА СОДРЖИ ТРАГИ ОД МЛЕКО, ЈАЈЦА И ОРЕВИ', ['gluten']),
    ('Какао маса, шеќер, содржи траги од лешници. Млеко во прав', ['milk']),
])
def test_traces_are_not_ingredients(text, found):
    assert ingredient_allergens(text) == found
