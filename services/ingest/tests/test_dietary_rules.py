"""Category rules for gold_product_dietary: a rule may say 'no' only where the
category makes it certain, and never overrides a label or a person."""
import pytest

from dietary_rules import merge, rule_facts


def val(facts, field):
    return facts[field][0] if field in facts else None


@pytest.mark.parametrize('main,sub,name,field,expected', [
    ('Fruit & Vegetables', 'Potatoes', 'Компир Млад', 'contains_meat', False),
    ('Fruit & Vegetables', 'Potatoes', 'Компир Млад', 'allergens_complete', True),
    ('Fruit & Vegetables', 'Fresh vegetables', 'Целер Корен', 'allergens', ['celery']),
    ('Meat', 'Pork Meat', 'Свинско Плешка', 'contains_pork', True),
    ('Meat', 'Chicken Breast', 'Пилешко Филе Свежо', 'contains_pork', False),
    # marinated or stuffed cuts may carry anything: pork stays unknown
    ('Meat', 'Chicken Breast', 'Пилешко Филе Маринирано', 'contains_pork', None),
    ('Meat', 'Chicken Breast', 'Пилешки Ролат Со Сланина', 'contains_pork', True),
    # a chicken sausage can still have a pork casing or fat
    ('Meat', 'Sausages', 'Пилешка Колбаса', 'contains_pork', None),
    ('Meat', 'Sausages', 'Пилешка Колбаса', 'contains_meat', True),
    ('Frozen & Canned Food', 'Pâtés', 'Паштета Од Туна', 'contains_meat', None),
    ('Dairy Products', 'Milk', 'Свежо Млеко 3.2%', 'allergens', ['milk']),
    ('Dairy Products', 'Processed Cheese', 'Топено Сирење Со Шунка', 'contains_meat', True),
    ('Dairy Products', 'Processed Cheese', 'Топено Сирење Со Шунка', 'contains_pork', None),
    # gelatin is possible in fruit yogurt
    ('Dairy Products', 'Fruit Yogurt', 'Јогурт Јагода', 'contains_pork', None),
    ('Dairy Products', 'Edam, gouda & hard cheeses', 'Гауда', 'contains_egg', None),
    ('Dairy Products', 'Eggs', 'Јајца М 10 Парчиња', 'allergens', ['eggs']),
    ('Alcoholic Beverages', 'Beer', 'Скопско Пиво', 'contains_alcohol', True),
    ('Alcoholic Beverages', 'Beer', 'Скопско Пиво Безалкохолно', 'contains_alcohol', None),
    ('Alcoholic Beverages', 'Liqueur', 'Крем Ликер', 'contains_dairy', None),
    ('Beverages', 'Water', 'Вода Лимон', 'allergens_complete', None),
    ('Household & Cleaning Products', 'Napkins', 'Салфети', 'contains_meat', None),
])
def test_rule_facts(main, sub, name, field, expected):
    assert val(rule_facts(main, sub, name), field) == expected


def test_merge_keeps_label_values():
    existing = {'contains_pork': True, 'sources': {'contains_pork': 'gs1_mk'}}
    assert merge(existing, {'contains_pork': (False, 'category_rule:raw_meat')}) is None


def test_merge_updates_rule_values():
    existing = {'contains_pork': None, 'sources': {'contains_pork': 'category_rule:meat'}}
    out = merge(existing, {'contains_pork': (True, 'name_rule:pork')})
    assert out['contains_pork'] is True and out['sources']['contains_pork'] == 'name_rule:pork'


@pytest.mark.parametrize('main,sub,name,field,expected', [
    ('Alcoholic Beverages', 'Beer', 'БЕРНАРД Лагер 12 Свинг', 'contains_pork', False),
    ('Meat', 'Smoked & cured beef', 'ЗЛАТИБОРАЦ Говедска Пршута Слајс', 'contains_pork', None),
    ('Snacks', 'Crackers & salty snacks', 'Крекери Со Вкус На Сланина', 'contains_pork', None),
    ('Dairy Products', 'Whey Cheese / Urda', 'Урда Со Саламурена Пиперка', 'contains_meat', False),
    ('Frozen & Canned Food', 'Frozen meat', 'Прасешки Бут Замрзнат', 'contains_pork', True),
])
def test_pork_name_false_hits(main, sub, name, field, expected):
    assert val(rule_facts(main, sub, name), field) == expected


@pytest.mark.parametrize('main,sub,name,vegan,vegetarian', [
    ('Fruit & Vegetables', 'Apples', 'Јаболка Ајдаред', True, True),
    ('Meat', 'Sausages', 'Колбас', False, False),
    ('Dairy Products', 'Milk', 'Млеко', False, None),
    ('Fish & Seafood', 'Fish', 'Пастрмка', False, False),
    # plant categories stay unknown: sugar glaze, honey or E120 aren't excluded
    ('Frozen & Canned Food', 'Canned fruit & compote', 'Компот Праски', None, None),
])
def test_vegan(main, sub, name, vegan, vegetarian):
    f = rule_facts(main, sub, name)
    assert (val(f, 'is_vegan'), val(f, 'is_vegetarian')) == (vegan, vegetarian)
