# Subcategory merges, 2026-10-11 (user approved after seeing which pairs chains
# confuse for the same gold product). The bigger category keeps its id; the
# name is the broader of the two.
MERGE = [
    ("ac1a4b3e", ["81d20330"], None),  # "Освежувачи за простории - рефили" -> "Освежувачи за простории"
    ("2c51ca8a", ["0f286b4c"], None),  # "Чајни колачи" -> "Бисквити"
    ("f1be90c3", ["338b6dd5"], ("Свинско пушено и сувомеснато", "Smoked & cured pork")),
    ("60e35ebb", ["f2dfa583"], ("Говедско пушено и сувомеснато", "Smoked & cured beef")),
    ("1762ea77", ["b37037ee"], ("Нега на тело", "Body care")),
    ("9b86bdb1", ["9b2b1943"], None),  # "Крема за лице" -> "Нега на лице"
    # Pet food is split by animal: dog and cat listings were moved out of the
    # "dry" and "canned" categories with move_products.py first; what was left
    # (bird food, pellets) became the other-pets category.
    ("6e216e25", ["0a437644"], ("Храна за други миленици", "Food for other pets")),
]
