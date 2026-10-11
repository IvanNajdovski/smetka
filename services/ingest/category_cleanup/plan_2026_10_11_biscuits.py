# Biscuits and cookies as one category, 2026-10-11 (user approved). Chains
# split "Бисквити", "Пакувани колачи", "Чоко бисквити" and "Путер колачи"
# arbitrarily (31 gold products sat across the first two). Real cakes
# (muffins, brownies, Pop Kek), croissants, wafers and strays (chips,
# cigarettes, salt) were moved out with move_products.py first. Note "кекс"
# means cookie in Macedonian, so Plazma/Petit кекс stay here.
MERGE = [
    ("2c51ca8a", ["64f9c302", "0067f238", "fe15809c"], ("Бисквити и колачи", "Biscuits & cookies")),
]
RENAME = {"b99a7d50": ("Торти и кекови", "Cakes & muffins")}
