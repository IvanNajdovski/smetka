# Spices and condiments tidied, 2026-10-11 (user approved). "Сет - зачини"
# (a catch-all of teas, sauces, olives, books, a cigarette...) was emptied by
# type with move_products.py first, with other strays (ketchup in ajvar, vine
# leaves in bay leaf, baking powder and gelatine in additives, cosmetic oils
# in special oils). "Специјални масла" stays: it is mostly cooking oils.
MERGE = [
    ("59eb1a9d", ["268c4498"], None),                                  # balsamic -> Оцет и киселини
    ("5ce87292", ["cc2ba95b", "cd1eb28d", "3c178360"], None),          # cinnamon, bay leaf, emptied set -> spices
    ("2d193849", ["982aaccc"], ("Грав, леќа и мешунки", "Beans, lentils & pulses")),
    ("b3f1cd28", ["4aeaec48", "05068576", "a1609432"], None),          # sesame, linseed, superfood -> Семки и семиња
    ("5141905d", ["ba3428b3", "de9286bc"], ("Сода, нишесте и адитиви", "Baking soda, starch & additives")),
    ("c30198a0", ["444743a9", "ba8fccd3"], None),                      # cake decor, vanilla sugar -> Слаткарски додатоци
]
