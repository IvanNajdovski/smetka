# Snacks regrouped, 2026-10-11 (user approved). "Барови, галети, чипс" mixed
# chips, crackers and bars: crackers and salty snacks were moved into
# "Останати грицки" (renamed), bars to Житни и протеински барови and strays
# (pasta, olives, books...) out with move_products.py first; what was left
# is chips, which takes "Начо" too. Oats are breakfast, not snacks.
MERGE = [
    ("ec43784d", ["43dd5fd6"], ("Чипс", "Chips")),           # + Начо
    ("ab9aa4a8", ["c932488c"], None),                       # Овес и овесни оброци -> Житарки за појадок
]
RENAME = {"9ac3886c": ("Крекери и солени грицки", "Crackers & salty snacks")}
