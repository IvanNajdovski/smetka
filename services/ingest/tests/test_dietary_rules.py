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


# real released products (2026-12-17): a plant category's rule said "no dairy"
# for peppers stuffed with cheese, which put them in the Posno collection
@pytest.mark.parametrize('main,sub,name,field,expected', [
    ('Frozen & Canned Food', 'Canned Peppers', 'ГРИН ДЕЛИ Шери Пиперчиња Со Урда 280г', 'contains_dairy', True),
    ('Frozen & Canned Food', 'Canned Peppers', 'ГРИН ДЕЛИ Шери Пиперчиња Со Урда 280г', 'contains_meat', False),
    ('Frozen & Canned Food', 'Canned Peppers', 'МАЕСТРО Пиперка Во Павлака 670гр', 'contains_dairy', True),
    ('Frozen & Canned Food', 'Canned Peppers', 'ГРИН ДЕЛИ Пиперка Во Крема 700гр', 'contains_dairy', True),
    ('Frozen & Canned Food', 'Canned Peppers', 'ГРИН ДЕЛИ Шери Пиперчиња Со Туна 280гр', 'contains_fish', True),
    ('Frozen & Canned Food', 'Canned Peppers', 'ГРИН ДЕЛИ Шери Пиперчиња Со Туна 280гр', 'contains_dairy', False),
    ('Frozen & Canned Food', 'Frozen Vegetables', 'РАНЧО Замрзната Валчеста Грил Смеса 20ком', 'contains_meat', True),
    ('Frozen & Canned Food', 'Frozen Vegetables', 'РАНЧО Замрзната Валчеста Грил Смеса 20ком', 'contains_pork', None),
    ('Frozen & Canned Food', 'Frozen Vegetables', 'Грашок Замрзнат 450г', 'contains_meat', False),
    # plant-based products name what they imitate
    ('Dairy Products', 'Plant-based cheeses', 'ВИОТРОС Растителен Кашкавал Тост Слајс 500г', 'contains_dairy', False),
    ('Other', 'Vegan Food', 'ВЕРДИНО Сендвич Салама Слајс 80г', 'contains_meat', False),
])
def test_plant_names_with_animal_ingredients(main, sub, name, field, expected):
    assert val(rule_facts(main, sub, name), field) == expected


def test_merge_clears_rule_noes_no_rule_gives():
    existing = {'contains_meat': False, 'contains_dairy': False, 'contains_fish': True,
                'sources': {'contains_meat': 'category_rule:fresh_produce', 'contains_dairy': 'gs1_mk',
                            'contains_fish': 'category_rule:fish'}}
    out = merge(existing, {})
    assert out['contains_meat'] is None and 'contains_meat' not in out['sources']
    assert 'contains_dairy' not in out and out['sources']['contains_dairy'] == 'gs1_mk'
    assert 'contains_fish' not in out  # a stale yes stays
