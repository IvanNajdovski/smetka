# Dairy tidied, 2026-10-11 (user approved; one white-cheese and one kashkaval
# category, not split by milk). Five cheese categories sorted by packaging
# (вакум, рефус, во фрижидер, мешано, друго) were emptied by cheese type with
# move_products.py first, along with ~150 strays (whisky, olives, ham,
# yoghurt, a novel, a cigarette...).
MERGE = [
    ("2560ad94", ["7dca1de0", "b6845e56", "6fface36", "1c05af02", "05838aea", "8cffbd5b", "9ea6dd08"],
     ("Бело сирење", "White cheese")),
    ("68887483", ["d728a9dc"], None),                                         # sheep kashkaval -> Кашкавал
    ("af0ed635", ["120ed0c8", "bfc5a5a8"], ("Крем сирење и намази", "Cream cheese & spreads")),
    ("b7f46ae3", ["169e303f"], ("Кисело млеко", "Sour milk")),
    ("9f8546ad", ["ba4f151d", "97c9a7ec"], None),                             # probiotic, lactose-free -> Обичен јогурт
    ("5bd9ee2a", ["7ecfe0bf"], ("Млечни напитоци", "Milk drinks")),
    ("6f6a3465", ["44212ea6"], ("Слатка павлака и крем за шлаг", "Whipping cream")),
    ("78cbeaf3", ["3dd751de"], None),                                         # goat milk -> Млеко
    ("fa6bb6d9", ["1cc34d4c"], None),                                         # dairy desserts -> Пудинзи и десерти
]
RENAME = {"8f8b1f35": ("Фета и меки сирења", "Feta & soft cheeses")}
