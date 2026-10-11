# Bread and bakery tidied, 2026-10-11 (user approved). Catch-alls
# "Интегрални и здрави производи" and "Полуготови производи - леб", and
# "Безглутенски производи" (gluten-free is an attribute) were emptied by type
# with move_products.py first, along with strays (bowls, baking trays, gift
# bags, white cheeses, soups, teas, whisky, a sofa cover...).
MERGE = [
    ("0abda7ff", ["f04f12b7", "ef3767a7", "c0219b87"], None),             # white, special, organic -> Леб
    ("09485cea", ["43663339"], ("Багет и чијабата", "Baguette & ciabatta")),
    ("6a29a8a1", ["71db3f5f", "95c82bd0", "388eca47", "2c2cdaa8"], None),  # погача, ѓеврек, милиброд, emptied part-baked
    ("6a1815b4", ["e66b83af"], ("Печива, кифли и крофни", "Pastries, rolls & doughnuts")),
    ("82017000", ["68890a81", "b183c430"], ("Пити, бурек и баничка", "Pies, burek & banitsa")),
    ("b5a926f1", ["adb74e8a"], ("Кори и тесто", "Pastry sheets & dough")),
    ("5efa98d9", ["d189be29"], ("Двопек и грисини", "Rusks & breadsticks")),
    ("d22622f9", ["b2b54db9", "18ca94ea", "c41670ca", "6d20362f", "063820db"], None),  # wheat, bulgur, buckwheat, millet, emptied health
    ("3961e286", ["fcc3f9ce"], ("Квасец и прашок за печиво", "Yeast & baking powder")),
    ("c831a66f", ["ec8275ee"], None),                                     # emptied gluten-free -> Тестенини
]
