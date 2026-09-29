# Taxonomy cleanup plan, part 2 (2026-09-26): the 7 out-of-scope (non-food)
# departments. Same format as plan_2026_09_26.py. Non-food silver products
# stop at the department (scope rule), but 14k gold products built before the
# scope decision still sit in these subcategories, so names get the same
# treatment: Macedonian `name`, English `name_en`, duplicates merged. Food that
# had landed in "Останато" (olives, canned vegetables, chia...) moves into the
# matching food subcategory; retailer-internal buckets ("В", "Ш", "Пример",
# "Преземени податоци", "Летни на каса"...) collapse into one "Разно".

SILVER_OUT_OF_SCOPE_TO_DEPARTMENT = True

RENAME = {
    # Автомобилски и велосипедски производи
    "58d045cb": ("Кабли за автомобил", "Car cables"),
    "0ea39bb7": ("Додатоци за мотор", "Engine accessories"),
    "47d269a7": ("Звучници за возила", "Car speakers"),
    "673f5c64": ("Заштитна фолија", "Protective film"),
    "94cc236d": ("Ланци за снег", "Snow chains"),
    "5a099420": ("Гуми", "Tyres"),
    "89490a15": ("Инсталација на возила", "Vehicle installation"),
    "804c8a62": ("Патосници за автомобили", "Car floor mats"),
    # Играчки
    "1df5891f": ("Глодалки за бебиња", "Baby teethers"),
    "8e840c76": ("Играчки за бањање", "Bath toys"),
    "dcd5e6c4": ("Играчки за плажа", "Beach toys"),
    "49dbb002": ("Играчки за меурчиња", "Bubble toys"),
    "ecc75359": ("Кечбол игра", "Catch-ball game"),
    "3e010059": ("Докторски сет", "Doctor play set"),
    "9b0260a8": ("Игра за рибарење", "Fishing game"),
    "0cf873d2": ("Маса за игра во песок", "Play sand"),
    "a92f976e": ("Детска нишалка", "Kids' swing"),
    "e3c9292c": ("Џебни играчки", "Pocket toys"),
    "2e9c7895": ("Детски возила на акумулатор", "Ride-on toys"),
    "c243754b": ("Играчки за снег", "Snow toys"),
    "442f7a3e": ("Играчка обрач", "Toy hoop"),
    "a34990da": ("Роботи играчки", "Toy robots"),
    "573eda0f": ("Играчки алати", "Toy tools"),
    # Канцелариски и училишен прибор
    "828c29f2": ("Декоративна хартија", "Decorative paper"),
    "5afcfd79": ("Креди", "Chalk & crayons"),
    # Кујна и двор
    "ba5511d8": ("Тапи и затворачи за шишиња", "Bottle caps & stoppers"),
    "7cdc80f6": ("Здели", "Bowls"),
    "a7f31148": ("Јажиња", "Rope"),
    "9aa41459": ("Ренде", "Grater"),
    "8e77c335": ("Садови за апетисани", "Appetizer dishes"),
    # Мебел и декор за дом
    "a3d61871": ("Есенска декорација", "Autumn decorations"),
    "27cf214b": ("Декоративен камен", "Decorative stone"),
    "e9277510": ("Јоргани", "Duvets"),
    "31a28479": ("Закачалки за облека", "Clothes hangers"),
    "e6f558c1": ("Производи за заштита на домот", "Home protection products"),
    "42edcbd8": ("Железен мебел", "Iron furniture"),
    "b2af18e0": ("Ѕидни ламби", "Wall lamps"),
    "234ae0a6": ("Гардероби и шкафови", "Wardrobes & closets"),
    "24cad731": ("Дрвени палети", "Wooden pallets"),
    # Облека и обувки
    "8143d322": ("Кабаници", "Raincoats"),
    "07c32480": ("Џемпери", "Sweaters"),
    "3f968f2f": ("Јакни", "Jackets"),
    "3b4f11ca": ("Накит", "Jewellery"),
    "c5e108d1": ("Аксесоари за коса", "Hair accessories"),
    "b76a9875": ("Елеци", "Waistcoats"),
    "68203def": ("Хулахопки", "Tights"),
    "a2337fc5": ("Влошки за чевли", "Shoe insoles"),
    # Останато
    "f9dd850d": ("Празни гајби", "Empty crates"),
    "51232b68": ("Подароци", "Gifts"),
    "d3379183": ("Ваучери", "Vouchers"),
    "9e98803a": ("Реквизити за забава", "Party accessories"),
}

MERGE = [
    # Играчки
    ("2e70c4b6", ["33aab0e4"], None),                          # Toy Gun -> оружје и војници
    ("f6d6e8d8", ["5caa121c", "6f63e293"], None),              # mini figures, hero set -> Фигури
    ("fa52a0da", ["50d026c3"], ("Конструктори и коцки", "Building sets & blocks")),
    ("fcbc0f58", ["af81c146", "863a9799"], None),              # vehicle set, excavator -> Возила
    ("d31d5b01", ["cd309600"], None),                          # Барбика -> Кукли
    ("542ef907", ["6c82aca9"], None),                          # "Пастелин" (typo, office) -> Пластелин
    ("3af23ce7", ["d2e8843f", "30c1b813"], ("Маскенбал и маски", "Costumes & masks")),
    ("bb14d96c", ["80d8856f"], ("Играчки за надвор и лето", "Outdoor & summer toys")),
    # Канцелариски и училишен прибор
    ("81b77132", ["4108d81b"], None),                          # spiral notebooks -> Тетратки
    ("91568dc0", ["52f56c3c"], None),                          # "Мемо и пенкала" (memory pencil case) -> Кутија за моливи
    ("8dd9fdd0", ["6048bdc4"], None),                          # backpack sets -> Ранец
    ("9b998b65", ["3851f6e7"], None),                          # school set -> Училишен прибор
    ("02ac7e4d", ["6159b0a4", "2eebdb0b"], None),              # tempera, paint brushes -> Бои за цртање и боење
    ("6259e1c5", ["5597d4d1"], None),                          # creative drawing -> Сетови за цртање
    ("00bf05a1", ["15189a24"], None),                          # Other > Books -> Книги
    ("d81243f5", ["fbdbddee", "c5a26025"], None),              # storage helper box (typo), Складирање -> Кутии за складирање
    ("95d60703", ["847e781b"], None),                          # "Маталка" is a whisk, not yarn -> кујнски алат
    ("ceee086a", ["3011c104"], None),                          # decorative glues -> Лепак
    # Кујна и двор
    ("f1ba4678", ["52b64c11"], None),                          # baby spoon -> Прибор за јадење
    ("56344440", ["7c9c454f"], None),                          # bee trap -> Градина
    ("f12d12b5", ["0c605a5c", "0c442ecd"], None),              # casserole, specialty cookware -> Садови за готвење
    ("56d79ed7", ["8f009db8"], ("Даски за сечење и послужување", "Chopping & serving boards")),
    ("1b587e97", ["bc64cf42"], None),                          # decanter -> Чаши и бокали
    ("b6d232ae", ["1230f851"], None),                          # dessert plates -> Тањири
    ("d7bd9c2a", ["3e94a5f7", "1d1f441f", "8d72a9a0"], None),  # grill pan, wok, mini pans -> Тави
    ("b90178e1", ["4d13eab2"], None),                          # insulation -> Градежни материјали
    ("a0cdea93", ["c96cf354", "35f4023d", "66d6a6c3"], ("Прибор и садови за еднократна употреба", "Disposable tableware")),
    ("508e2c79", ["5aa3288b"], ("Шрафови и навртки", "Screws & nuts")),
    ("54e00e2b", ["ecbaba0b"], None),                          # single mug -> Шолји
    ("39acface", ["3cf3a976", "0a36f906", "300bf96e", "cf58a822", "5364a3fd", "7ba6a9ef"], None),  # -> Алати
    ("a5756fee", ["5afbb387", "8d958a8d"], ("Бар прибор", "Bar accessories")),
    ("11f07c81", ["c3a25c54", "fb247678"], ("Садови и калапи за мраз", "Ice trays & moulds")),
    ("95d60703", ["34a43a4e", "2d8a7c83", "e8597f63", "3a45b6c7", "949e729a"], None),  # -> Кујнски алат/додатоци
    ("e48d3640", ["8ae120db", "88ed40e2"], ("Мелници", "Grinders & mills")),
    ("3ee8c8a6", ["5cb0d465"], ("Шпатули и мешалки", "Spatulas & stirrers")),
    ("b0824531", ["639945e3"], None),                          # functional knife -> Нож
    ("195b6eb5", ["07ebfd18"], None),                          # Салфети -> Хартиени салфети
    ("2580e844", ["a9223f7e"], ("Чаши за ракија и аперитив", "Rakija & aperitif glasses")),
    ("4079c838", ["2102657f"], None),                          # molds -> Садови за торти и колачи
    ("c0b85b0b", ["442dfa0e"], None),                          # Тепсија -> Сад за печење
    ("1a82d3b3", ["6bceff0c"], None),                          # balcony planters -> Саксии
    ("4c991519", ["93c9a3ec"], None),                          # Опрема за бојадисување -> Опрема за фарбање
    ("cee85bb5", ["a9715db0", "3ec0cb36", "11da5979"], None),  # grill, racks, blower -> Опрема за скара
    ("71231592", ["41e9ed5e"], None),                          # camping table/chair -> Мебел за кампување
    # Мебел и декор за дом
    ("532ec4ac", ["158fccce", "fdcd6bcb"], None),              # ornaments, "Вештачко ќеса" -> Декор
    ("82f4ec6d", ["7824edfb"], ("Столни ламби", "Table lamps")),
    ("c06d3b62", ["5ce0d635"], ("Огледала и слики", "Mirrors & pictures")),
    ("d289e34b", ["839f5afc", "890da55e", "a9a118c0"], None),  # checkout, napkins, seasonal -> Новогодишни украси
    ("cf8e3a30", ["3d6c73ea"], None),                          # bedroom sets -> Постелнина
    ("7c4d34d9", ["7244a0d3"], ("Мебел за двор", "Outdoor furniture")),
    ("52d7de48", ["0f4dcebe", "04e3317c"], ("Цвеќе", "Flowers")),
    ("26b24078", ["82e55245", "c1b7f4ad"], None),              # Easter candles, Easter range -> Велигденска декорација
    ("7d958556", ["4575d4e4"], None),                          # stools -> Мебел за седење
    ("e774c116", ["5b9afe5d"], ("Албуми", "Albums")),
    # Облека и обувки
    ("0a2a609e", ["407363b4", "375de344"], ("Детски обувки", "Kids' shoes")),
    ("39af1794", ["dda11f75", "259db8bb", "d9ae3288"], None),  # -> Детска долна облека
    ("6d66a6a6", ["203c65ae", "31e5eebc", "ef97de31", "230bfc9e"], None),  # -> Детска облека
    ("3ad2a327", ["421d599f", "f6e8be16"], None),              # kids' hats -> Капи
    ("afe056d5", ["86f8f22a", "edd0837a"], None),              # winter set, ear protection -> Зимска облека
    ("4928025d", ["65928433", "ed9ed5b2"], ("Доколенки", "Knee-high socks")),
    ("9b751be0", ["735e0e3f", "d0d35620"], None),              # -> Машко долно рубље
    ("58005eb5", ["0e413177"], None),                          # undershirts -> Долна облека
    ("9b4b354f", ["563ad1a6", "048c7b43", "621ab658", "293981f8"], ("Женска долна облека", "Women's underwear")),
    ("ba76c5d7", ["93dd6371", "ef86d5c9"], None),              # slippers -> Папучи
    ("73adc634", ["d4e56fdb", "79bb4e53"], None),              # sweatpants -> Тренерки
    ("573a9179", ["c08a2b52"], None),                          # travel accessories -> Опрема за патување
    ("46ff4b73", ["250029c8"], None),                          # women's bags -> Ташни
    ("e9118b19", ["44043ce1", "d4189235", "6943303f"], ("Кожна галантерија и паричници", "Leather goods & wallets")),
    ("56d15761", ["535c6a7c", "5a33270f"], ("Ранци", "Backpacks")),
    ("ff6fd6a3", ["1cfcb607", "46985400"], None),              # shawls, kerchief -> Шалови
    ("917bc8b8", ["3ad11eed", "0dcb4a56"], None),              # women's shorts, bermudas -> Шорцеви
    ("ad44bad5", ["a548c29e", "e2cd49eb"], None),              # women's, kids' socks -> Чорапи
    ("3b4f11ca", ["1ed0b755"], None),                          # earring -> Накит
    ("0fbd1332", ["cff2de60", "a0424e18", "e2e94cb6", "72247a71", "028be8ce"], None),  # exercise -> Спортска опрема
    ("52ecf314", ["86d13df5"], None),                          # "Joggers" = ЏОГЕР (a mop) -> Домаќинство > Моп
    ("7cf3c2b6", ["8cb21d2c", "26d2aa68", "c03da4f4"], ("Аксесоари", "Accessories")),
    ("3ab53538", ["57e431aa"], None),                          # kids' summer accessory -> Летни аксесоари
    ("22149093", ["d95e0d25"], None),                          # "Детски Шампањ" (kids' fizzy drink) -> Газирани сокови
    ("a657056f", ["a2580e3e", "e809f773"], None),              # shoe foam, shoe brushes -> нега на обувки
    ("5a02a30d", ["d7525510", "2aff882b"], None),              # nightgowns, women's pyjamas -> Пижами
    ("77ef7ce3", ["6d0ab661"], None),                          # "Нокшир" is a potty -> Бебешки производи за нега
    ("7308e1fc", ["1eb67846"], None),                          # Чевли -> Обувки
    ("419b8c50", ["05230e32", "24373c66"], ("Куфери", "Suitcases")),
    ("1ecd1989", ["f6e0ae03", "cc9b31ee", "10cfc515"], ("Пловки и реквизити за пливање", "Swim floats & aids")),
    # Останато: food that belongs in a food subcategory
    ("063820db", ["11ae5ac6", "54538d86", "f245518c"], None),  # Asian, diet, organic food -> Интегрални и здрави производи
    ("e80b331a", ["dbb2a82a"], None),                          # canned vegetables
    ("917f405e", ["7bf92621"], None),                          # green olives -> Маслинки
    ("9d129a98", ["8ff32e4d"], None),                          # winter preserves -> Туршија
    ("b3f1cd28", ["63f72846"], None),                          # chia -> Семки и семиња
    # Останато: non-food with a proper home
    ("c2edb669", ["01195b21", "ef929dea", "77f5cdf3"], None),  # matches, lighter, fire starters -> Запалки и потпалувачи
    ("e11bcb69", ["c77c6bba"], None),                          # hydrogen -> Ацетон и хидроген
    ("e93d8a38", ["0c156bdb"], None),                          # egg carton -> Амбалажа
    # Останато: retailer-internal buckets -> one "Разно"
    ("bc6b2dd5", ["d903ae61", "8e946358", "485fabb2", "74b23b8f", "ff3de569", "207cbf6f", "31bcc866",
                  "a0d789b7", "b7ef4d59", "9ea4e22d", "8a1273d3", "a27d3e6b", "a39e8f53", "39273e9c",
                  "b6622bfc", "d62db6cf", "5de06b9e", "2ee7dcaf", "e2cd246b", "fd72dc05", "4b219d89",
                  "5d493c51", "0082baab", "a58ee37b", "46ed4553"],
        ("Разно", "Miscellaneous")),
]
