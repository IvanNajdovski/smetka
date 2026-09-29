# Taxonomy cleanup plan, 2026-09-26 (written by hand after reading every in-scope
# subcategory and its products; applied by apply_category_cleanup.py) — ids are 8-char prefixes of categories.id.
# RENAME: id -> (name_mk, name_en). MERGE: (keep_id, [drop_ids], optional (name_mk, name_en) for the kept one).
# Every merge moves silver/gold products, aliases and review items from drop -> keep, then deletes drop.

RENAME = {
    # Алкохолни пијалоци
    "b5d1754b": ("Аперитиви и горчливи ликери", "Aperitifs & bitters"),
    "df814ba3": ("Џин", "Gin"),
    "720c63f9": ("Жестоки пијалоци", "Spirits"),
    "41102165": ("Вино", "Wine"),
    # Бебешки производи
    "bf0e742a": ("Детски столчиња", "Kids' chairs"),
    "8d757f08": ("Мебел за детска соба", "Kids' room furniture"),
    "e43ffd13": ("Детски течен детергент", "Kids' liquid detergent"),
    "fff85c68": ("Детски гел за туширање", "Kids' shower gel"),
    "c416ca34": ("Детски кутии за складирање", "Kids' storage boxes"),
    "ae6f3476": ("Детска паста за заби", "Kids' toothpaste"),
    "173e8603": ("Лигавче", "Bib"),
    "e4529444": ("Лулашка", "Cradle / baby swing"),
    # Домаќинство и чистење
    "12ab5026": ("Алуминиумска фолија", "Aluminium foil"),
    "5d3105a8": ("Штипки за кеси", "Bag clips"),
    "332d7d06": ("Жица за садови", "Scouring pads (steel wool)"),
    "88bba96d": ("Кеси за храна", "Food bags"),
    "6ada8071": ("Детергент за рачно перење", "Hand-wash detergent"),
    "0fa861a4": ("Сапун за перење", "Laundry soap"),
    "b59ce269": ("Вреќички за перење алишта", "Laundry wash bags"),
    "f1c07ae8": ("Бои и прибор за фарбање", "Paint & painting supplies"),
    "44f33e1f": ("Врвки за обувки", "Shoelaces"),
    "921b27be": ("Торби и ќеси за пазарење", "Shopping bags"),
    "cb18aebc": ("Ќеси за подарок", "Gift bags"),
    "2b20e8dc": ("Бои за цртање", "Art paints & crayons"),
    "9197b4c8": ("Метални корпи и опрема", "Metal baskets"),
    # Електроника и апарати
    "a9a84d07": ("Ладилни елементи", "Cooling elements"),
    "7d4da40d": ("Електрични скари", "Electric grills"),
    "750222a6": ("Електрични бокали", "Electric kettles"),
    "2523b611": ("Електроматеријал", "Electrical supplies"),
    "6dd742a0": ("Кеси за правосмукалки", "Vacuum cleaner bags"),
    "f8040f5a": ("Кабли", "Cables"),
}

MERGE = [
    # Алкохолни пијалоци
    ("b5d1754b", ["dfc971d1"], None),            # Бифе (pelinkovac) -> Аперитиви
    ("7d92aa37", ["b1255765"], None),            # Сет - Скопско -> Пиво
    # Бебешки производи
    ("5d588c70", ["267f8586"], ("Бебешка облека", "Baby clothing")),  # + Летна бебешка облека
    # Домаќинство и чистење
    ("061532c0", ["08de226a"], None),            # Carpet Cleaning Gel -> Средства за чистење теписи
    ("cecf3ee3", ["312fe818"], ("Детергенти за машина за садови", "Dishwasher detergents")),
    ("18eb57de", ["d0657748", "3dcb114e"], ("Средства за дезинфекција и заштита", "Disinfectants & protective agents")),
    ("18d6692a", ["091fc9e1"], ("Апарати против комарци", "Mosquito repellent devices")),
    ("1d94582f", ["f626d8bc"], ("Заштитници за мебел и површини", "Furniture & surface protectors")),
    ("5383ebe0", ["b295f975", "48571762"], None),  # General/Cleaning Products -> Универзални средства за чистење
    ("e20e6566", ["f013ede3", "14ad4a65"], ("Опрема за пеглање", "Ironing equipment")),  # board + cover
    ("6ddd72f5", ["4ac0f40a"], None),            # Laundry Discs -> Капсули детергент за перење
    ("b350e793", ["e87e800c"], None),            # Other Detergents -> Останати детергенти за алишта
    ("52ecf314", ["24c6d179"], None),            # Spin Mop -> Моп
    ("59e10bf0", ["76af7eba"], None),            # Sports Shoe Cleaner -> Средства за чистење обувки
    ("09932678", ["cbfafd6a", "0103d8f0", "6daaaba4", "00cf0563"],
        ("Освежувачи за тоалетна школка", "Toilet fresheners")),
    ("99cda743", ["70327059"], ("Кујнски хартиени бришачи", "Kitchen paper towels")),
    ("ac1a4b3e", ["52a1780f"], ("Освежувачи за простории", "Room fresheners")),
    ("0041a6c3", ["89c900dc"], None),            # Хартија за сервирање (салфетки) -> Салвети
    ("17c16b4c", ["fd6e1ef5", "94d4c558"], None),  # Четки / Четки со рачка -> Четки за чистење
    # Електроника и апарати
    ("59e5b5ec", ["9de3e5db", "7f675d26", "b36c2727", "7ec29d0b"], ("Кујнски апарати", "Kitchen appliances")),
    ("8d6f6325", ["3d127771"], ("Греалки", "Heaters")),
    ("ea831204", ["fcfb4b05"], None),            # "Washing Machine Shock Absorber" (junk) -> Останати машини
    ("51817e36", ["e44c3bbd", "5581d58a", "dff74d72"], ("Мали апарати за домаќинство", "Small home appliances")),
    ("417a00a2", ["9d2476a6"], ("Музика и видео", "Music & video")),
    ("4e232e1c", ["379f7dc2"], ("Компјутерска опрема", "Computer accessories")),
]

RENAME.update({
    # Замрзната и конзервирана храна
    "8a0161b9": ("Замрзнато живинско месо", "Frozen poultry"),
    "3c1381e9": ("Останато замрзнато месо", "Other frozen meat"),
    "750f3c42": ("Буковец", "Chili flakes (bukovec)"),
    # Зачини и додатоци
    "643edf27": ("Ајвар", "Ajvar"),
    "2d193849": ("Грав и мешунки", "Beans & legumes"),
    "6aa13f5d": ("Сенф", "Mustard"),
    "ba3428b3": ("Сода бикарбона", "Baking soda"),
    "cd1eb28d": ("Ловоров лист", "Bay leaf"),
    "3dca07a6": ("Доматно пире и пелати", "Passata & peeled tomatoes"),
    # Кафе и чај
    "c4bed226": ("Мелници за кафе", "Coffee grinders"),
    "336d244c": ("Обелувач за кафе", "Coffee whitener"),
    "425969db": ("Филтри за кафе и чај", "Coffee & tea filters"),
    # Леб и пекарски производи
    "063820db": ("Интегрални и здрави производи", "Wholegrain & health products"),
    "d22622f9": ("Житни зрна и мешунки", "Grains & legumes"),
    "95c82bd0": ("Ѓеврек", "Simit / bagel"),
    "1b220192": ("Интегрален леб", "Wholegrain bread"),
    # Лична нега и козметика
    "32b88f2d": ("Антицелулитна крема", "Anti-cellulite cream"),
    "0bfdf33c": ("Останата нега на коса", "Other hair care"),
    "b742954d": ("Креми (разно)", "Creams (misc)"),
    "6ee40b47": ("Вештачки нокти", "Artificial nails"),
    "b6010719": ("Козметички алатки", "Cosmetic tools"),
    # Месо
    "e173866c": ("Внатрешни органи", "Offal"),
    "a9f7bebd": ("Говедско и јунешко месо", "Beef"),
    "96473f31": ("Прибор за скара", "Grill accessories"),
    # Млечни производи
    "18bc3f0a": ("Јајца", "Eggs"),
    "3dd751de": ("Козјо млеко", "Goat milk"),
    "97c9a7ec": ("Јогурт без лактоза", "Lactose-free yogurt"),
    # Овошје и зеленчук
    "215292a8": ("Јаболка", "Apples"),
    # Пијалоци
    "100ba084": ("Енергетски пијалоци", "Energy drinks"),
    "dd5175ee": ("Детски сокови", "Kids' juices"),
    "74b7e6cf": ("Останати пијалоци", "Other beverages"),
    "fa542d03": ("Сокови 100%", "100% juices"),
    "ee59504e": ("Свежи сокови и смути", "Fresh juices & smoothies"),
    "f90519d2": ("Таан", "Tahini"),
    # Слатки и десерти
    "62360925": ("Карамели", "Caramels"),
    "3e90f624": ("Еклер", "Eclair"),
    "a76318b9": ("Желатин", "Gelatin"),
    "03fb96b3": ("Интегрални крекери", "Wholegrain crackers"),
    # Снек производи
    "22ad8f4b": ("Флипс", "Corn puffs (flips)"),
    # Тутун
    "d113aea3": ("Електронски цигари", "E-cigarettes"),
})

MERGE += [
    # Замрзната и конзервирана храна
    ("8a0161b9", ["deb7c15e", "01641baf"], None),              # duck, wings -> frozen poultry
    ("b978244c", ["fa5b9a0a"], None),                          # Frozen Fish -> Замрзната риба
    ("3c1381e9", ["c2dd7c6f", "d31ec5cf", "b008df87"], None),  # game, liver, beef steak -> other frozen meat
    ("3693f71e", ["61cec8ea", "eeaea2ed"], None),              # Frozen Peas, Спанаќ замрзнат -> Замрзнат зеленчук
    ("04a92822", ["e83b0bf2"], None),                          # Лигња -> Замрзнати морски плодови
    ("9badd5bf", ["f734b37f", "ffa08294"], None),              # vegetable pâté, Pâté -> Паштети
    ("0c1a4331", ["d998f626"], None),                          # canned ready meals -> Готови јадења
    ("ee6424a5", ["00d06688"], ("Супи и чорби", "Soups")),
    ("3c0e2c7f", ["45baa2cd", "d8ad0409"], None),              # canned tuna, Конзервирани морски плодови -> Туна
    ("3cf6d33e", ["87891b99"], None),                          # Чили пиперчиња -> феферон
    ("3525a5c1", ["fb49edbe"], ("Полнети и инстант тестенини", "Filled & instant pasta")),
    ("c831a66f", ["ca28274d"], None),                          # Макарони -> Тестенини
    ("7556e7c0", ["ba808364"], None),                          # Chicken Wrap (tortilla) -> Тортиљи
    ("d2c4e8b2", ["3998780c"], None),                          # Frozen Pie -> Смрзнати печива
    ("bd180e69", ["dec219ba"], None),                          # Frozen Pizza -> Пица
    ("32ded7c6", ["19043d3e"], None),                          # Single Ice Cream -> Сладолед
    # Зачини и додатоци
    ("643edf27", ["e65e49d9"], None),                          # canned ajvar -> Ајвар
    ("2d193849", ["3d8f2c3a", "8624445f"], None),              # azuki, chickpeas -> Грав и мешунки
    ("5ce87292", ["98ae8e6a", "2c9dc591"], None),              # Cumin, organic spices -> Зачини
    ("8a640e29", ["f3c43e6c", "673c2e3d", "6946d22f", "ba9951dd", "c848d6d6", "954b17d9"],
        ("Азиски сосови", "Asian sauces")),                    # soy, teriyaki, pad thai, satay, hoisin, wasabi, curry
    ("aee4fbfe", ["5c5ead50"], None),                          # breakfast sauce -> Сосови
    ("1818d049", ["abf9fb76"], None),                          # mayo/mustard/cold sauces -> Мајонез
    ("b25a42aa", ["3471be35"], None),                          # Останати сосови (pasta) -> Сос за тестенини
    ("3dca07a6", ["28450978", "bed3edb1"], None),              # organic passata, pelati -> Доматно пире
    ("7e5e8317", ["9976e2aa", "4822cc4d"], None),              # muscovado, fruit sugar -> Шеќер
    ("fc205fc2", ["8ac4dace"], None),                          # organic sweetener -> Засладувач
    ("57889a4f", ["bbe0007d"], ("Маслиново масло", "Olive oil")),
    ("7044dac1", ["e027001a"], ("Растително масло", "Vegetable oil")),  # + sunflower
    ("49df8a05", ["cb210de0"], ("Специјални масла", "Specialty oils")),  # "уље" was Serbian
    ("a1609432", ["fbf24dad", "fcb45aff"], ("Суперхрана (мака, спирулина, треви)", "Superfoods")),
    ("85e823a5", ["4a003588"], None),                          # Винобран -> Конзерванси
    ("59eb1a9d", ["c13a80c4"], None),                          # Лимонтус (citric acid) -> Оцет и киселини
    ("405e3891", ["e1df22dc", "06784eb7"], None),              # fruit topping, maple -> Сирупи
    # Кафе и чај
    ("8a62bcc8", ["5d9ee9cb", "68e120f6"], None),              # hot chocolate, Cocoa&Choc Drinks -> Капучино/какао
    ("d02ce4c5", ["d616c618", "099ec37c", "ec97d588"], None),  # black, matcha, kids tea -> Чај
    ("fa9a4900", ["dc1be683"], None),                          # Цикорија -> Кафе
    ("b5d1754b", ["e1b3daaf"], None),                          # "Пелин чај" = Zlaten pelin liqueur -> Аперитиви
    # Леб и пекарски производи
    ("ffabfc39", ["2324add4"], None),                          # Baking Desserts -> Мешавини за печење
    ("ab9aa4a8", ["4064285e", "1c7a201e", "6d519620"], ("Житарки за појадок", "Breakfast cereals")),
    ("d05ae6a6", ["b9573fbf"], ("Мусли и гранола", "Muesli & granola")),
    ("c932488c", ["280e0a1c"], ("Овес и овесни оброци", "Oats & oat meals")),
    ("adb74e8a", ["46b6f2ee"], ("Тесто", "Dough")),
    ("65ecbfb3", ["aeb3edc3"], None),                          # Whole Grain Rice -> Ориз
    ("9092172a", ["903c630b"], ("Киноа", "Quinoa")),
    ("c41670ca", ["da137fd4"], None),                          # empty organic buckwheat -> Хељда
    ("6d20362f", ["8cf24597"], None),                          # empty organic millet -> Просо
    ("c5bf2fbe", ["0438d82a"], None),                          # empty organic cornmeal -> Палента
    ("cfdff900", ["f304d0bc", "b06bb64a"], ("Гриз и кускус", "Semolina & couscous")),
    ("0abda7ff", ["a8c014b3"], ("Леб", "Bread")),              # Видови леб + Леб
    ("e66b83af", ["1f39e313"], None),                          # Крофна -> Крофни и кифли
    ("ec8275ee", ["5227542f"], None),                          # Baby > Gluten-Free -> Безглутенски производи
    ("063820db", ["23679398", "f4909c34"], None),              # Baby > (Refrigerated) Healthy Food -> здрави производи
    ("68890a81", ["c2469979"], None),                          # Whole Wheat Pastries (burek) -> Баничка
    # Лична нега и козметика
    ("8a5a90ff", ["60cb42bf", "56bb2f8b", "1109b0bb", "a1f04a29"],
        ("Витамини и додатоци во исхрана", "Vitamins & supplements")),
    ("8d093e58", ["e3902130", "efe4753f", "883844a6", "ebd00e1b", "ce15e18e"],
        ("Заштита од сонце", "Sun protection")),
    ("e89139fa", ["2fe21663", "042a6e45"], ("Нега по сончање", "After-sun care")),
    ("7a1408b5", ["fcccee4b"], ("Ролони и стикови", "Roll-ons & sticks")),
    ("134ce009", ["f33179f3"], None),                          # Baby > Kids Perfume -> Детски парфеми
    ("4045e00e", ["3b9698bd", "430b0682"], ("Парфеми и тоалетни води", "Perfumes & eau de toilette")),
    ("e0d0fcf5", ["091cd1e6"], None),                          # hair milk -> Крем за коса
    ("fbac5ad8", ["f8fdd40e", "fd9173b9", "9cd49270", "2326e540", "d58b4174", "34a5f0cb"],
        ("Производи за стилизирање коса", "Hair styling products")),
    ("f0846d35", ["5bcfe193", "24dc32fd"], ("Фенови и уреди за коса", "Hair dryers & stylers")),
    ("108ea2b3", ["c48a1336", "0e03885f"], None),              # depilation cream/strips -> Отстранување на влакна
    ("9b86bdb1", ["beb2fe17", "c9c5f683", "5b61e364"], ("Нега на лице", "Face care")),
    ("317e6ab4", ["94d53c8d", "f2b677fe", "5a4616c8", "71f8a5ae"], ("Средства за чистење лице", "Face cleansers")),
    ("7212d0bf", ["4e65674a", "e162a2c7"], ("Отстранувачи на шминка", "Makeup removers")),
    ("965aeb4e", ["3cf4559d"], None),                          # gel polish -> Лак за нокти
    ("8e37ed53", ["fb21edf6", "a7b5284f"], None),              # nail drops/strengthener -> маникир
    ("3d3df74a", ["750e4318"], None),                          # empty body oil -> Масло за масажа
    ("52330105", ["bb6916d9", "ad28850c", "e62f9157"], ("Нега на усни", "Lip care")),
    ("0294182a", ["2867304c", "3cadcd18", "d993555e"], ("Производи за веѓи", "Eyebrow products")),
    ("fedaaea1", ["2a280c7c"], ("Молив и туш за очи", "Eyeliner & eye pencil")),
    ("f1816962", ["d61a928c", "15c3040c"], None),              # Waterproof Mascara, holder -> Маскара
    ("e3cea1fa", ["981746e6", "f3b0ff8c"], None),              # Шминка, Палета -> Декоративна козметика
    ("a005ffaf", ["a3b1e630"], ("Ножички и ножици за нокти", "Nail clippers & scissors")),
    ("85c57cfc", ["8cf99085", "59facaee", "fd539a67"], ("Сунѓери, луфи и додатоци за капење", "Bath sponges & accessories")),
    ("860e53d0", ["c04aae9d"], ("Четки и сунѓери за шминка", "Makeup brushes & sponges")),
    ("8c9de473", ["8f7b0990"], None),                          # Чепкалки -> Стапчиња за уши
    ("927dfdba", ["8dbf52ac"], None),                          # Тоалетни сапуни -> Сапун
    ("993cfa82", ["73c8ef84"], None),                          # "Балсам" (Nivea aftershave) -> Балзам после бричење
    ("dd8fba69", ["44e0ad93"], None),                          # Women's Care (tampons) -> Тампони
    ("e0c04732", ["161133b9"], None),                          # Стик масажер -> Масажери
    ("506a2278", ["cd071069"], None),                          # Foot File (3rd level) -> Ренде за пети
    ("841827f8", ["bcae61fd", "0936db6a"], None),              # Beauty Accessories/Tools -> Козметички додатоци
    ("896d68e0", ["f1ce83ad"], None),                          # cosmetic travel -> Несесер
    ("207781b0", ["74ddfb4f"], None),                          # cotton pad holder -> Памук
    ("a4eb6017", ["99866079"], None),                          # Епилатор -> Апарати за лична нега
    ("35217d83", ["3c333cb5"], None),                          # hand paste -> Нега на раце
    ("1762ea77", ["c1bb7a75"], ("Креми и млека за тело", "Body creams & lotions")),
    ("3ef4c4fb", ["d67718da", "a5f796bc"], None),              # Men's/Women's Hair Dye -> Бои за коса
    ("4840f501", ["f4daf50f"], None),                          # foot deodorant -> Нега на стапала
    ("911064f1", ["fc4cc68c"], None),                          # shoe deodorant -> Козметика за обувки
    # Месо
    ("5c022e53", ["7077dc16", "22de6045"], None),              # Alpine sausage, semi-dry beef salami -> Салами
    ("e173866c", ["fcef24e7"], None),                          # chicken offal -> Внатрешни органи
    ("01bc9689", ["f242e669"], None),                          # Prepared Vegetables -> Подготвени салати
    ("5c85c2eb", ["2cc790cd", "5f88bb3f"], ("Живински салами и нарезоци", "Poultry salami & cold cuts")),
    ("a9f7bebd", ["90f0b88f"], None),                          # Говедско -> Говедско и јунешко
    ("7176cb61", ["8f1c8dce", "b647cee6"], None),              # veal cuts, veal bone -> Телешко месо
    ("27e45628", ["a83da9b8", "ccc2bc48", "9133a892"], ("Мелено месо", "Minced meat")),
    ("92cc2d89", ["0ce5e0e3"], None),                          # chicken kulen -> Кулен
    ("b183f271", ["c333dbaf"], None),                          # Свински колбаси -> Колбаси
    ("4b242c3a", ["995976d4"], ("Трајни колбаси", "Dry sausages")),
    ("145cfb9e", ["16dff94e", "6177b3d5"], None),              # roll-ups, roasted parts -> Производи од пилешко
    ("f1be90c3", ["e258f579"], None),                          # Чадени производи -> Пушено месо свинско
    ("8ca07790", ["7a7754ea"], None),                          # "Свитена увијач" -> Свински деликатеси
    ("f6e68ba2", ["e1f86fd2"], None),                          # Пилешко филе -> Пилешки гради
    ("63d732f9", ["481f1418"], None),                          # Месо > Cabbage -> Свеж зеленчук
    # Млечни производи
    ("a88bcc2c", ["700f2b3c"], ("Ајран и ферментирани млека", "Ayran & cultured milks")),
    ("27a08d9b", ["5cce10dd"], ("Едамер, гауда и тврди сирења", "Edam, gouda & hard cheeses")),
    ("7dca1de0", ["6627cee1", "547077a9"], None),              # goat cheese, Овчо сирење -> овчо/козјо
    ("169e303f", ["116ead0d"], ("Овчо и козјо кисело млеко", "Sheep & goat yogurt")),
    ("ee8b6830", ["1d1cd1d9", "c4952e0f"], None),              # Zdenka -> Топено сирење
    ("2560ad94", ["cbde5f37", "16fa4ab9"], ("Кравјо бело сирење", "Cow white cheese")),  # fixes "крајвјо"
    ("6f6a3465", ["e0d34131"], None),                          # Блага павлака -> Павлака слатка
    ("d375dad2", ["df2a57f9"], None),                          # Павлака кисела -> Павлака
    ("1cc34d4c", ["cbbb51e0", "c873c694"], None),              # dessert creams/fruit -> Млечен десерт
    ("120ed0c8", ["fac08410", "2ec7c72a", "00b06c95"], None),  # Лабне, млечен намаз, намази -> Сирен намаз
    ("4cfbd64f", ["b1bde94f", "8415982e"], None),              # processed urda, goat whey -> Урда
    ("989d4af7", ["98a7de14", "0acf02f3", "8a4b73f3", "27f0385e"], ("Растителни сирења", "Plant-based cheeses")),
    ("98e71b5a", ["cb2667ea"], ("Трајно и стерилизирано млеко", "UHT & sterilised milk")),
    ("c2f30db9", ["1f42d2d9"], None),                          # dairy for cooking -> Павлака за готвење
    # Овошје и зеленчук
    ("a9f1a2ef", ["ce630c1c", "ffdcd37a"], ("Зелени салати", "Lettuce & salad greens")),
    ("917f405e", ["251f7902"], None),                          # Црни маслинки -> Маслинки
    # Пијалоци
    ("2d38c3ab", ["54b8d5b2"], ("Какао во прав", "Cocoa powder")),
    ("ca656965", ["1b923305", "d83138be"], ("Ладно кафе и кафе напитоци", "Iced coffee drinks")),
    ("fd535907", ["d328e068"], ("Здрави напитоци", "Health drinks")),
    ("4d157e7e", ["e13c5933", "88d59857", "64c3277c"], None),  # plant/vegan/organic drinks -> Растително млеко
    ("74b7e6cf", ["c68ab8d4", "b364b7a7", "3f3196bf", "cf10dbd3"], None),  # junk drawers -> Останати пијалоци
    ("1f9e98df", ["6569d0e5", "8ef4054b", "8f4896c6"], ("Сокови и нектари", "Juices & nectars")),
    ("e97df5c4", ["98061454"], ("Вода", "Water")),
    # Производи за миленичиња
    ("5ff3ba2d", ["97ccabcc", "c7cc057d"], None),              # Производи за миленици, Животни -> Додатоци
    # Риба и морска храна
    ("e9ba86f0", ["db31028a"], None),                          # empty seaweed -> Алги за суши
    ("05dc7d79", ["ab969ae8"], None),                          # fresh sea fish -> Морска риба
    # Слатки и десерти
    ("c3854d01", ["955a2074", "a97a8e93", "a07528f2"], ("Намази од какао и лешник", "Chocolate & hazelnut spreads")),
    ("2c51ca8a", ["d0049ba6", "a465372f", "21f9cde4", "4d62e509", "e1f6c078"], None),  # -> Бисквити
    ("0f286b4c", ["4b425060"], None),                          # Ситни колачи -> Чајни колачи
    ("7bcf779b", ["0a05d463"], ("Житни и протеински барови", "Cereal & protein bars")),
    ("ff09e0fe", ["e1555632", "90b27c53", "9681ae87"], None),  # Чоколади, табла, Impulse -> Чоколада
    ("043756bf", ["2bca39a6"], None),                          # New Year chocolate -> Сезонски
    ("5e5e1a29", ["d374e29e", "bdcb06e8"], ("Чоколадни барови", "Chocolate bars")),
    ("221ca4f1", ["b6829722"], None),                          # Мали слатки (Bajadera) -> Чоколадни бонбони
    ("d3231eb0", ["84af60f1"], None),                          # Шеќерни слатки -> Традиционални
    ("ed1d202a", ["b881631d", "53b8127d"], None),              # 1-2 item junk -> Слатки
    ("4172fc09", ["6190f551", "2702e475"], None),              # impulse, large lollipop -> Лижавчиња
    ("87608b22", ["cce0134c"], None),                          # checkout confectionery -> Бонбони
    ("a4729790", ["349d2f21"], ("Гумени и меки бонбони", "Gummy & soft candies")),
    ("a76318b9", ["faae3e8e"], None),                          # Jelly -> Желатин
    ("64f9c302", ["39dbf4ba", "5c3ca68a", "48144003"], None),  # Rolls&Mini, Свежи колачи, Тортици -> Пакувани колачи
    ("529940e4", ["53389897"], ("Интегрални бисквити и колачи", "Wholegrain biscuits & cakes")),
    ("6556ff49", ["eb05086f", "d11c965a", "7515d708"], ("Џем и мармалад", "Jam & marmalade")),
    ("c213a715", ["c65bce9b"], None),                          # bakery "Слатко" -> Слатко
    ("b99a7d50", ["781f5fd7"], None),                          # Колачи и торти -> Торти
    ("fa6bb6d9", ["6719f298"], None),                          # Пудинг, шлаг и фил -> Пудинг
    ("9cca6aae", ["60b8dac6"], None),                          # organic dessert -> Овошен десерт
    ("c30198a0", ["e3559acc", "ab9e82a7"], None),              # powders/toppings -> Слаткарски додатоци
    ("eedc4462", ["e202d439"], None),                          # candy cups -> Бонбони со играчка
    ("9133d04b", ["64e1b4d9"], None),                          # organic nut butter -> Путер од јаткасти
    ("94720c4c", ["68885bdc"], None),                          # Мастики -> Гуми за џвакање
    ("b4ce0806", ["91fecd16"], ("Наполитанки и вафли", "Wafers")),
    # Снек производи
    ("706ef2c5", ["da0f8afa", "d15cf2fa"], ("Јаткасти плодови", "Nuts")),
    ("22ad8f4b", ["0aad8f98"], None),                          # organic flips -> Флипс
    # Тутун
    ("54fcf7ea", ["00f7ed62"], None),                          # Трафика (HEETS) -> Цигари
    # empty, but carry aliases: "Лепило за тост" ("toast glue", alias ЛЕПЧЕ ЗА ТОСТ), Jam Additive, "Тан" (alias ТААН)
    ("67523652", ["47120758"], None),                          # -> Лебче за тост
    ("6556ff49", ["7fd0e484"], None),                          # -> Џем и мармалад
    ("f90519d2", ["5e2764ea"], None),                          # -> Таан
]

# delete outright — empty or nonsense, nothing to move
DELETE_EMPTY = []  # the three candidates still had category_aliases — merged below instead

# non-food products misfiled in a food subcategory: move them to that non-food DEPARTMENT, drop the subcategory
TO_DEPARTMENT = [
    ("5a2b2f09", "Канцелариски и училишен прибор"),  # "Колаж" = collage paper
    ("339b118a", "Останато"),                        # "Халовин" = Halloween decorations, not halloumi
    ("266bfc7b", "Кујна и двор"),                    # "Сецко" = vegetable chopper, not a drink
]

# structural fixes
STRUCTURE = [
    # "Trash Can" is its own parent (parent_id = id), so its products sit in no department
    ("merge", "f8e8e2b1", ["d9b10377"]),             # -> Домаќинство > Канти и корпи
    # "Cap" has 3 children under Облека: fold them into Cap, which is a normal subcategory
    ("merge", "3ad2a327", ["42d2c7e3", "433a5c1d", "98a7ffa1"]),
    ("rename", "3ad2a327", ("Капи", "Caps")),
]
