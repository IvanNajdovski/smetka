# Sweets and desserts tidied, 2026-10-11 (user approved). Catch-alls
# "Слатки", "Слатки без шеќер" (sugar-free is an attribute) and "Овошен
# десерт" were emptied by type with move_products.py first, along with
# strays (books, ice-cream moulds, tuna salads, dates...). "Слатки пецива"
# held buns and pastries, so it moves to the bakery.
MERGE = [
    ("2c51ca8a", ["529940e4", "28645c19"], None),                   # wholegrain, emptied sugar-free -> Бисквити и колачи
    ("9ac3886c", ["03fb96b3"], None),                               # wholegrain crackers -> Крекери и солени грицки
    ("b99a7d50", ["3e90f624", "5b483a49"], None),                   # eclairs, rolls -> Торти и кекови
    ("fa6bb6d9", ["ea1e0d3f", "9cca6aae"], ("Пудинзи и десерти", "Puddings & desserts")),
    ("c3294f49", ["62360925"], ("Тврди бонбони и карамели", "Hard candies & caramels")),
    ("6556ff49", ["15e27007"], None),                               # Пекмез -> Џем и мармалад
    ("c30198a0", ["a76318b9"], None),                               # gelatine -> Слаткарски додатоци
    ("d3231eb0", ["b74a6d01", "79fb13fd", "ed1d202a"], None),       # baklava, kadaif, chestnut sweets -> Традиционални слатки
    ("6a29a8a1", ["5416e1bc"], None),                               # Слатки пецива -> Пекарски производи (пекара)
]
