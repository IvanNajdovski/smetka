# Mop categories consolidated to three, 2026-09-28 (user chose the 3-category layout):
# Моп (mops with handle + mop-and-bucket sets), Резерва и додатоци за моп (refill heads,
# wringer buckets, handles), Крпа за под (plain floor cloths/wipes). ~100 scattered mop rows
# were moved into these with move_products.py first; this merges the leftover
# "Систем за чистење" (mop+bucket systems) into Моп and renames the refill category.
MERGE = [("52ecf314", ["9a8e0c8b"], None)]  # "Систем за чистење" -> "Моп"
RENAME = {
    "42e1e073": ("Резерва и додатоци за моп", "Mop refills & accessories"),
    "fda49904": ("Крпа за под", "Floor cloths & wipes"),
}
