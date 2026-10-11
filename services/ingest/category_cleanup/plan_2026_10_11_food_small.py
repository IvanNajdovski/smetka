# Small food and baby subcategories, 2026-10-11 (user approved the list).
# Kept on purpose though small: items people compare one by one (Рукола,
# Праз, Цреша, Сајдер, Комбуха, Маѓун, Пивтија, goat milk, grill cheese...).
# Strays and the catch-alls "Коктел додатоци", "Саламурени свежи производи",
# "Сезонско овошје" and "Мелници за кафе" were emptied with
# move_products.py first; the emptied ones merge so chain aliases still land.
MERGE = [
    ("77e68bbb", ["1c365c56", "e43ffd13"], None),            # baby lotion, (crayons+cream) -> Бебешка козметика
    ("0b8529a1", ["09cde44c"], None),                        # pacifier chains -> Цуцли
    ("84945eb9", ["25d6ac5f"], None),                        # nursing -> Бебешки додатоци за хранење
    ("ec43784d", ["7a74af94"], None),                        # rice cakes -> Барови, галети, чипс
    ("0c1a4331", ["2e4ec971", "8a6e3e48"], None),            # falafel, empty craft -> Готови јадења
    ("aee4fbfe", ["b112a769", "35a3f8dd"], None),            # bechamel, BBQ sauce -> Сосови
    ("b3f1cd28", ["8d55540d", "3e537917"], None),            # nigella, roasted soy -> Семки и семиња
    ("d22622f9", ["9092172a"], None),                        # quinoa -> Житни зрна и мешунки
    ("64f9c302", ["097272ef", "be7585fa"], None),            # muffins, empty kuglof -> Пакувани колачи
    ("d91160e3", ["ea9fa685"], None),                        # Maltex -> Напиток во прав
    ("3f4ca56c", ["dbaa072c"], None),                        # skyr -> Овошен јогурт
    ("120ed0c8", ["7c71c681"], None),                        # strained milk w/ pepper -> Сирен намаз
    ("68887483", ["78cbdbf0"], None),                        # empty fondue -> Кашкавал
    ("e80b331a", ["51dc2320", "44cf8209"], None),            # emptied cocktail / brined catch-alls
    ("83520267", ["17ba7e68"], None),                        # emptied seasonal fruit -> Останато овошје
    ("fa9a4900", ["c4bed226"], None),                        # emptied coffee grinders -> Кафе
]
RENAME = {"e9ba86f0": ("Додатоци за суши", "Sushi ingredients")}
