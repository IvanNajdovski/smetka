# Juices and bathroom cleaners, 2026-10-11 (user asked for one juice category).
# "Сокови 100%" was mostly Ramstore's own split and held wine and water too; it
# merges into "Сокови и нектари". "Течни средства за бања и тоалет" was a
# catch-all (soaps, shampoo, detergent, pens): its other rows were moved out
# with move_products.py first, leaving bathroom cleaners, so it is renamed.
# Deodorants are split by who they are for (Машки / Женски / unisex
# Дезодоранси), not by form: "Ролони и стикови" was emptied the same way and
# merges into Дезодоранси so chain aliases still land somewhere.
MERGE = [
    ("1f9e98df", ["fa542d03"], None),  # "Сокови 100%" -> "Сокови и нектари"
    ("bc61755d", ["7a1408b5"], None),  # "Ролони и стикови" -> "Дезодоранси"
]
RENAME = {
    "67ac8525": ("Средства за чистење бања", "Bathroom cleaners"),
}
