# Meat and fish tidied, 2026-10-11 (user approved). Strays moved out first
# with move_products.py (pet food, burger buns, sanitary pads, Easter eggs,
# canned tuna and sardines in fresh fish, grill charcoal and tools...).
MERGE = [
    ("f1be90c3", ["8ca07790"], None),                                    # pork delicacies -> cured pork
    ("5c022e53", ["d23aaf5d"], None),                                    # semi-dry pork salami -> Салами
    ("b183f271", ["4b242c3a"], None),                                    # dry sausage -> Колбаси
    ("5c85c2eb", ["3345ded6"], None),                                    # chicken ham -> poultry salami
    ("05df8fc4", ["439b3023"], None),                                    # chicken meat (legs) -> batak
    ("145cfb9e", ["5d0f68d9"], None),                                    # gyros/marinated -> chicken products
    ("a9f7bebd", ["7176cb61"], ("Говедско, јунешко и телешко месо", "Beef & veal")),
    ("a9f1a2ef", ["3949877a"], None),                                    # salad greens -> Зелени салати
    ("82b9f56d", ["05dc7d79", "8faf07e6", "08332ac0", "b76b0762"], ("Риба", "Fish")),
    ("6bd4028d", ["8312c9e0"], ("Морски плодови", "Seafood")),
]
RENAME = {"9388a77a": ("Јагнешко и друго месо", "Lamb & other meat")}
TO_DEPARTMENT = [("96473f31", "Кујна и двор")]                           # emptied grill tools
