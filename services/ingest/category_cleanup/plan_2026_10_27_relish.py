# Pepper relishes in one subcategory, 2026-10-27 (user chose option 1): ajvar,
# лутеница, пинџур and закуска were spread over Ајвар (Зачини и додатоци),
# Пинџур, Намази, Готови јадења and "Конзервиран зеленчук - останато"
# (Замрзната и конзервирана храна), so the department-gated merge could never
# compare one chain's лутеница with another's. Пинџур merges into Ајвар, which
# is renamed; the scattered лутеница/закуска listings are moved there first
# with move_products.py.
MERGE = [("643edf27", ["85930529"], None)]  # "Пинџур" -> "Ајвар"
RENAME = {
    "643edf27": ("Ајвар, лутеница и пинџур", "Ajvar, lutenica & pindjur"),
}
