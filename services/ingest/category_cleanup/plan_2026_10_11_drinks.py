# Drinks, coffee and alcohol tidied, 2026-10-11 (user approved). Strays moved
# with move_products.py first: ~100 fizzy drinks and ~50 waters out of juices,
# and the catch-alls (other drinks, spirits, wine, smoothies) sorted by type.
MERGE = [
    ("e937ffba", ["e23c452f"], ("Пенливо вино и шампањ", "Sparkling wine & champagne")),
    ("b5d1754b", ["6b8200ca"], None),                                  # vermouth -> aperitifs & bitters
    ("28d8a25d", ["720c63f9"], None),                                  # emptied spirits -> Ликер
    ("8a62bcc8", ["2d38c3ab"], None),                                  # cocoa powder -> cappuccino, hot choc, cocoa
    ("d91160e3", ["6cada135"], None),                                  # salep -> Напиток во прав
    ("1f9e98df", ["dd5175ee"], None),                                  # kids' juices -> Сокови и нектари
    ("74b7e6cf", ["fd535907"], None),                                  # health drinks -> Останати пијалоци
    ("100ba084", ["0c536e34"], ("Енергетски и спортски пијалоци", "Energy & sports drinks")),
    ("9133d04b", ["f90519d2"], None),                                  # tahini -> Путер од јаткасти плодови
]
