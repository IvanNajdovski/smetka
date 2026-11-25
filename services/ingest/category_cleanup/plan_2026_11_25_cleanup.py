# Category cleanup, 2026-11-25 (user OK "go 1-11"). Product moves, new Grapes/
# Berries subcategories, reparents and renames were applied first by a one-off
# script (gold + its listings + category_aliases moved together); these are
# the merges that remained.
MERGE = [
    ("0522da6d", ["61bb1d55"], None),  # "Цитрон" (also Lemon) -> "Лимон"
    ("70f7a3f7", ["70b86ab5"], None),  # empty Furniture "Осветлување" -> Electronics "Осветлување"
    ("d4250b72", ["83520267"], None),  # "Останато овошје" -> "Свежо овошје"
]
RENAME = {}
DELETE_EMPTY = []
TO_DEPARTMENT = []
STRUCTURE = []
