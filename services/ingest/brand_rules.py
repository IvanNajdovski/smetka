"""Product-level brand overrides applied after the brand_aliases lookup.

brand_aliases maps a raw brand string to exactly one brand, but a few raw
strings genuinely belong to two brands depending on the product. Found
2026-09-28 during the manual brand clean-up:

- "МАКС" on dry goods at Ramstore (pepper, beans, semolina, gelatine…)
  is a food packing line, not MAX bicycles/small appliances
  (max.com.mk).
- "ГРАНДЕ" is KAM's wine; the pasta at Vero/Ramstore is a different
  Grande (split 2026-09-29).
- "РИО" is KAM's drinks/syrups line; "РИО КУБАНИТА"/coffee is Rio Caffe and
  "РИО ТУНА" is Rio Mare (split 2026-09-29).
- "ТВИНС" is Velmar Foods' frozen pizza/пирошки/sandwich line; plain cheese
  sold as Twins is another maker (Velmar's catalogue has none) — but
  пирошки/pizza *with* cheese stay Twins; fresh pastry sheets, banica and
  the lemon roll are a third Twins (split 2026-09-29).
- "GOLD" is Gold coffee (cappuccino) and a separate frozen-chicken line;
  "LUKS"/"LUKSI" is Unilever Lux shower gel and a separate paper-goods
  brand (split 2026-09-29).
- "ФИГАРО" is a shaving-foam brand, Leona's "Figaro" cookie line, and the
  Macedonian word for a curling iron (appliance rows belong to the maker
  named in the row — Adler, Mesko, Bauer, MAX).
- "GRAND" alone resolves to Grand Kafa (coffee); Grand Pek's frozen burek,
  banička and kolpidi also say just "GRAND" at Spar (2026-09-29).
- "FIT" is Nestlé Fitness cereal, Penti's FIT tights line, and a cigarette
  brand (split 2026-09-29). The "Fit" brand itself holds no rows — it only
  keeps the "FIT" alias so these rules can route each product.

- A maker's named product line is the brand, and the maker is its
  manufacturer: Activia and Actimel (Danone), Belriso and Monte (Zott),
  Bajadera (Kraš), Eurokrem (Swisslion-Takovo). User decision, 2026-09-30.
  The rules below route "DANONE AKTIVIA"-style rows to the line. A generic
  descriptor is not a line: Grand's "ИНСТАНТ" / Insta Grand coffee stays
  under Grand Kafa.

Each rule: (brand the alias resolved to, regex on the raw product string,
brand to use instead) — brands are named by `canonical_name_en`, which is
stable across the Cyrillic `canonical_name` renames. A rule only fires
when the alias lookup already landed on the `from` brand, so it can never
brand an otherwise unbranded row.
"""

import re

BRAND_RULES: list[tuple[str, str, str | None]] = [
    (
        "Max",
        r"^(?!.*(апарат|aparat)).*(бибер|biber|грав|grav|гриз|griz|пире во|презла|prezla|сода|soda|желатин|"
        r"želatin|лимонтус|limontus|ванилин|vanilin|винобран|vinobran|конзерванс|кокос|kokos|сусам|susam|"
        r"грозје|palent|палента|нишесте|шекер|шеќер|лук во|ловоров|леќа|пипер|seme|семе|"
        # 2026-10-13: Spar's Latin spellings and more of the line (50 rows were left on Max)
        r"afion|афион|цимет|cimet|какао|kakao|ориган|origan|ориз|oriz|пециво|pecivo|магдонос|магданос|magdanos|"
        r"мрвици|mrvici|пуканки|pukanki|pчenk|брашно|braшno|сончоглед|sonчogled|ванила|vanila|брусница|нане|"
        r"чубрика|чubrika|густин|gustin|лимонтоз|ше\]er|le\]a|lovorov|bukovec|konzervans|pire|grozje|piper|"
        r"(?<!\w)ким(?!\w))",
        "Max (food)",
    ),
    # Osogovski is Jogo Merkur's own dairy brand: Spar's "... JOGO MERKUR"
    # rows are Osogovski unless they're an import it distributes (Edamer).
    # "ЈОГО" on cheese is Jogo Merkur too, not Zott's Jogo yoghurt.
    ("Jogo Merkur", r"osog|осог|ekskluziv|ексклузив", "Osogovski"),
    ("Yogo", r"сирењ|sirew|кашкавал|ka[шs]kaval|урда|urda", "Osogovski"),
    # "Медитерано" mixed kashkaval is Osogovski's line (Stokomak drops the maker)
    ("Mediterraneo", r"(кашкавал|ka[шs]kaval).*(мешан|me[шs]an)|(мешан|me[шs]an).*(кашкавал|ka[шs]kaval)", "Osogovski"),
    # Žito Luks' 2 Good cookies (2026-11-25): "ГУД" alone is Marbo's peanuts
    ("Good", r"(?<!\w)(2|ту|tu)\s*(гуд|gud|good)", "2 Good"),
    # Ramstore's "ГУД Н. КОПРИВА ФИЛТЕР": Н. is Good Nature's teas, ГУД alone is Marbo's peanuts
    ("Good", r"(?<!\w)(гуд|gud)\s*н\.|филтер|filter|чај|čaj|чaj", "Good Nature"),
    ("Žito Luks", r"(?<!\w)(2|ту|tu)\s*(гуд|gud|good)", "2 Good"),
    (
        "Grande",
        r"тестенин|testenin|фиде|fide|шпагет|špaget|spaget|макарон|makaron|навиханчки|перешники|дурум|durum",
        "Grande (pasta)",
    ),
    ("Rio", r"кафе|kafe|caffe|кубанита|kubanita", "Rio Caffe"),
    ("Rio", r"туна|tuna", "Rio Mare"),
    (
        "Twins",
        r"^(?!.*(пирошк|piroшk|pirošk|пица|pica|баница|banica|сендвич|пита|pita|лепче|lepče|lepче|lepчe)).*"
        r"(сирење|sirewe|sirenje|едамер|edamer|гауда|gauda|кашкавал|kaшkaval|kaškaval)",
        "Twins (cheese)",
    ),
    ("Twins", r"кори за|kori za|ролат|rolat|баница|banica", "Twins (pastry)"),
    # "ПИЛЕШКО ГОЛД ФИЛЕ" (KAM) is Solis' cured chicken fillet; "Голд" is its product name
    ("Gold", r"пилешко\s*голд\s*филе|pileшko\s*gold\s*file|pileško\s*gold\s*file", "Solis"),
    ("Gold", r"пилеш|pileш|pileš|копан|kopan|крилца|krilca|медаљон|medaqon|medaljon|стек|stek|бургер|ослиќ|oslik|oslić", "Gold (poultry & fish)"),
    ("Gold", r"туна|tuna|сардин|sardin|пченка|pчenka|pčenka", "Gold (canned)"),
    # "Жито" is Zito Market's store brand; the bakeries and millers are their own
    # Zurmarket spells MM Beauty's hair dye "МБЈУТИ", which is also how Tinex
    # writes MBeauty, the face masks (dm: "МБ"). Dye rows name it or a shade.
    ("MBeauty", r"фарба|farba|боја|boja|(?<!\w)(бр|br)\s*\.?\s*\d", "MM Beauty"),
    ("Žito", r"жито\s*леб|жito\s*leb|žito\s*leb", "Žito Leb"),
    ("Žito", r"жито\s*ориз|жito\s*oriz|žito\s*oriz", "Žito Oriz"),
    ("Žito", r"жито\s*полог|жito\s*polog|žito\s*polog", "Zito Polog"),
    ("Žito", r"жито\s*центар|жito\s*centar|žito\s*centar", "Žito Centar"),
    # aroma.bg cosmetics vs an air-freshener line and a spice/vinegar maker (2026-10-13)
    ("Aroma", r"освежув|osveжuv|osvežuv|гардероб|гардраробер", "Aroma Car"),
    ("Aroma", r"оцет|ocet|пипер|piper|буковец|bukovec", "Aroma (food)"),
    ("Fresh", r"фуд|(?<!\w)fud(?!\w)", "Fresh Food"),
    ("Lux", r"luksi|лукси", "Luksi"),
    # "ЛУКС" cigarette filters are not Unilever Lux soap (2026-11-28); no known brand
    ("Lux", r"филт|filt|цигар|cigar", None),
    # (?<!\w): whole-word starts only, so "ПИТА" matches but "КАПИТАЛ" doesn't
    ("Grand Kafa", r"(?<!\w)(бурек|burek|баничк|banič|baniч|колпид|kolpid|пита|pita|урда|urda)", "Grand Pek"),
    ("Figaro", r"колач|kolač|kolaч|леона|leona", "Leona"),
    ("Fit", r"cerali|ceral|житарк|zitark|žitark|fitness|фитнес", "Nestlé"),
    ("Fit", r"хулахоп|hulahop|penti|пенти", "Penti"),
    ("Fit", r"цигар|cigar|регулар|regular|тутун|tutun", "Fit (cigarettes)"),
    # maker named first, product line after ("DANONE AKTIVIA", "ЗОТТ БЕЛРИСО")
    # — the line is the brand, so the same product matches across chains
    ("Danone", r"активиа|aktivia|activia", "Activia"),
    ("Danone", r"актимел|aktimel|actimel", "Actimel"),
    ("Zott", r"белрисо|belriso", "Belriso"),
    ("Zott", r"(?<!\w)(монте|monte)(?!\w)", "Monte"),
    ("Kraš", r"бајадер|bajader", "Bajadera"),
    ("Swisslion", r"еурокрем|eurokrem", "Eurokrem"),
    ("Takovo", r"еурокрем|eurokrem", "Eurokrem"),
    # Roshen's Lovita cookies, and the jelly cakes some chains sell as plain
    # "РОШЕН ЈАФА" / "РОШЕН КАРОЛИНА РЕСАНА" (2026-12-08)
    ("Roshen", r"ловита|lovita|јафа|jafa|ресана|resana", "Lovita"),
    # more maker/line splits found by find_line_splits.py (2026-12-08)
    ("Swisslion", r"ресана|resana", "Resana"),
    ("Podravka", r"долчела|dolcela|dolčela|dolчela", "Dolcela"),
    # Dolcela's baking and dessert line; not Podravka's Lino and Čokolino
    # cereals ("ЛИНО ВАНИЛИНО", "ЧОКОЛИНО ... ПРОТЕИН")
    ("Podravka", r"^(?!.*((?<!\w)(лино|lino)(?!\w)|ванилино|vanilino|чоколино|čokolino|cokolino|[чc]okolino)).*(пудинг|puding|шлаг|šlag|шlag|ванилин|vanila 10gr|прашо?а?к за пе[цч]иво|pra[шs]ok za pecivo|желатин|прелив за торт|preliv za tort|протеин|protein)", "Dolcela"),
    ("Podravka", r"нудли|nudli|фини.?мини|fini.?mini", "Fini-Mini"),
    ("Podravka", r"(?<!\w)(талиан|talian)|(макарони|тестенини)[^0-9]*(болоњ|карбонар)|болоњезе 160|160 ?гр? ?болоњ|резанци|rezanci|сос од печурки 140", "Talianetta"),
    ("Podravka", r"туна|tuna|сардин|sardin", "Eva"),
    ("Nescafé", r"долче|dolce|д\. ?густо|густо|(^|[^а-яa-z])(дг|dg)([^а-яa-z]|$)|капсул|kapsul|[0-9] ?кап\.?( |$)|кортадо|cortado|сет оле", "Dolce Gusto"),
    ("Frikom", r"кватро|kvatro|quattro", "Quattro"),
    ("Dalvina", r"амфора|amfora|amphora", "Amphora"),
    # maker/line pairs from find_line_splits.py, batch 4 (2026-12-08)
    ("Belupo", r"апсориа|apsoria", "Apsoria"),
    ("Marbo", r"чипси|čipsi|cipsi", "Chipsy"),
    ("Nivea", r"^(?!.*(сет|несесер|кутија|пакет|set|neseser|\+)).*(лабело|labell?o)", "Labello"),
    ("Tikveš", r"александри|aleksandri", "Aleksandria"),
    ("Gillette", r"венус|venus", "Venus"),
    ("Gillette", r"фјужн|фузион|фусион|fusion", "Fusion"),
    # "жилет" is also the plain word for a razor blade, so other makers'
    # razors land on Gillette (2026-12-10)
    ("Gillette", r"(?<!\w)(бик|bic|bik)(?!\w)", "Bic"),
    ("Gillette", r"супер ?ма[хк]с?(?!\w)|super ?(max|maks?)(?!\w)", "Super Max"),
    ("Gillette", r"он[еа]? ?блејд|one ?blade", "OneBlade"),  # Philips' line, its own brand
    # "ханзапласт" is the plain word for a plaster: chains put it on other
    # makers' plasters, and alone with a count it names no brand (2026-12-10)
    ("Hansaplast", r"докторс|doctor", "Doctor's"),
    ("Hansaplast", r"(?<!\w)(хепи|hepi)(?!\w)", "Hepi Flast"),
    ("Hansaplast", r"пеликан|pelikan|сантавик", "Doctor's"),  # Zegin: "DOCTOR S PELIKAN hanzaplast"
    # each count needs a separator before it, so the repeat can't split a
    # long number many ways (the nested form took seconds on 20+ digits)
    ("Hansaplast", r"^\W*(детски\s+)?(ханзапласт|hanzaplast)(\W+\d+(\s*/\s*\d+|\s*(пар|ком|к)(?!\w))?)*(\W+((тп|ап)\s*-?\s*110(-\d+)?|бант))?\W*$", None),
    # Blue and Mach3 razors in every chain's spelling (2026-12-10); "Мах"
    # alone is Amaro's dessert brand, so only with the 3 (or "M3 ")
    ("Gillette", r"(?<!\w)(блу|blu|blue)(?!\w)|блу ?[23]|blu ?(ii|[23])|бли 2", "Gillette Blue"),
    ("Gillette", r"(ма[чхкџ]|макс|меч|mach|match|mah|mak|maч) ?3|(?<!\w)m3 ", "Mach3"),
    # P&G's Discreet liners, which some chains file as "ОЛВЕЈС ДИСКРЕТ"; the
    # pack says only Discreet (2026-12-10)
    ("Always", r"дискр|дисктр|diskr|discr", "Discreet"),
    ("Bioderma", r"фотодерм|photoderm|fotoderm", "Photoderm"),
    # Violeta's diapers and baby line are Double Care; chains shorten it to
    # ДК/DK/DC or name only Air Dry or the diaper size (2026-12-10)
    ("Violeta", r"(дабл|dabl|double|дабал) ?(кер|кеар|care)|pants double|(^|[^а-яa-z])(дк|dk|dc)([^а-яa-z]|$)|[0-9]\+? ?ка ?дк|[0-9]\+? ?ka ?dk|(ер|еир|air|ayr) ?\.? ?(драј|dry)|ердрај|airdry|dl air|peleni (xxl|br|maxi)|pants [0-9]|gakicki|пелени (драј|[0-9])|premium (br\.?)?[0-9]", "Double Care"),
    ("Violeta", r"капсули за алишта|kapsuli za ali", "Vesh"),
    ("Aura", r"^(?!.*(пудра|pudra)).*(велвет|velvet)", "Velvet Ton"),
    ("Kri-Kri", r"хартмејд|heartmade|hartmejd", "Heartmade"),
    ("Alva", r"кристал|kristal", "Kristal"),
    ("Lazar", r"еригон|erigon", "Erigon"),
    ("Urban Winery", r"парагон|paragon", "Paragon"),
    ("Swisslion", r"(?<!\w)(хелоу?|hellow?)(?!\w)", "Hello"),
    ("Dr. Theiss", r"мукоплант|mukoplant|mucoplant", "Mucoplant"),
    ("Petit Beurre", r"улкер|ulker|ülker", "Ülker"),
    ("Milibrod", r"(?<!\w)(неда|neda)(?!\w)", "Neda"),
    ("Jaffa", r"о'? ?кејк|o'? ?cake", "O'Cake"),
    ("Bimilk", r"баланс|balans", "Balans"),
    ("Roshen", r"конафето|konafeto|conafetto", "Konafeto"),
    ("Evropa", r"чоколокум|čokolokum", "Čokolokum"),
    ("Koho", r".", "Metro"),
    # Vitaminka's Fruti soft cakes: "Јафа" there is the cake type, not Jaffa Crvenka
    ("Vitaminka", r"(?<!\w)(фрути|fruti)(?!\w)", "Fruti Jafa"),
    ("Jaffa", r"(?<!\w)(фрути|fruti)(?!\w)", "Fruti Jafa"),
    ("Resana", r"(?<!\w)(фрути|fruti)(?!\w)", "Fruti Jafa"),
    ("Bimilk", r"битолск|bitolsk|ајран|ajran", "Bitolsko"),
    ("Tikveš", r"бабуна|babuna", "Babuna"),
    ("Leona", r"сирма|sirma", "Sirma"),
    ("Vitalia", r"(?<!\w)(спорт|sport)(?!\w)", "Sport"),
    ("Plazma", r"сладолед|sladoled", "Frikom"),
    ("Resana", r"јаф?фа|jaf?fa", "Jaffa"),
    # "Алва" is halva, not a brand: send the maker-named rows to the maker
    ("Alva", r"donia|донија", "Donia"),
    ("Alva", r"zlaten vek|златен век|^зв ", "Zlaten Vek"),
    ("Alva", r"gesa|гесаш", "Gesaš"),
    # Bako's lines (2026-12-08)
    ("Bako", r"(?<!\w)(болд|bold)(?!\w)", "Bold"),
    ("Bako", r"(?<!\w)(фрутс|fruts|fruits)(?!\w)", "Fruts"),
    ("Bako", r"тајм ?(аут|оут)|tajm ?(aut|out)", "Time Out"),
    ("Malena", r"колор ?фаст|kolor ?fast|color ?fast", "Colorfast"),
    # Garnier's Color Sensation hair colour, in every chain's spelling
    # ("Сензатион", "Senzacija", Tinex's "Колор Сензитив"); not the
    # Sensitive skin care (2026-12-08)
    ("Garnier", r"сензејш|sensation|сензациј|senzacij|сенз[aа]тион|колор сензитив|коса сензитив|колор сенс(?!\w)", "Color Sensation"),
    # "ЧИПСИ ВЕЈ ЧИПС" is Chips Way (chipsway.rs), not PepsiCo's Čipsi
    ("Chipsy", r"(?<!\w)(веј|vej)(?!\w)", "Chips Way"),
    # Bajadera liqueur is Badel's, the cappuccino Franck's (2026-09-30)
    ("Bajadera", r"ликер|liker", "Badel"),
    ("Bajadera", r"капучино|kapuчino|kapucino", "Frank"),
    # "ВИВА" is Vivaks' juice and iced tea (vivaks.com.mk lists nothing
    # else); Vileda's Viva ironing boards and drying racks, Aqua Viva water,
    # Viva la Cucina ketchup and sauces and KAM's Vivaldi cheese (typed
    # "ВИВАЛАДИ") say just "ВИВА" too (2026-10-10)
    ("Viva", r"даска|daska|подлога за пегл|podloga za pegl|сушар|suшar|sušar", "Vileda"),
    ("Viva", r"аква вива|akva viva", "Aqua Viva"),
    ("Viva", r"^(?!.*(сок|sok|\+)).*(кечап|keчap|kečap|(?<!\w)(сос|sos)(?!\w)|кучина|kuчina|kučina)", "Viva la Cucina"),
    ("Viva", r"вивалад|vivalad", "Vivaldi"),
    # "КЕНДИ" is Kandit's Kandi chocolate; the egg dyes and cake gel are
    # another maker's, KENDI NUT is Candy Nut (2026-10-10)
    ("Candy", r"боја за ја|боја за јаца|boja za ja|гел во туб|gel vo tub", "Kendi (decor)"),
    ("Candy", r"(?<!\w)(нут|nut)(?!\w)", "Candy Nut"),
    ("Stella", r"артоа|artoa|artois", "Stella Artois"),
    ("Link", r"линко|linko", "Linko"),
    # "ХЕПИ" is Happy wet wipes (happy.com.al); Vitaminka's Happy chocolate,
    # Rauch's Happy Day juice, Neho's Happy Family ice cream and Next's
    # lemonade say just "ХЕПИ" too (2026-10-15)
    ("Hepi", r"чоколад|čokolad|чokolad", "Happy (chocolate)"),
    ("Hepi", r"(?<!\w)(деј|dej)(?!\w)", "Happy Day"),
    ("Hepi", r"femili|фемили", "Happy Family"),
    ("Hepi", r"nekst|некст", "Next"),
    # Ülker's Çizi is crackers; the chicken parizer is another Čizi
    ("Çizi", r"паризер|parizer", "Čizi (parizer)"),
    # Fila's Giotto is stationery; Ferrero's Giotto is chocolate (2026-11-01)
    ("Giotto", r"чокол|čokol|чokol|вафел|vafel|wafer|ферер|ferrer|(?<!\w)t5", "Giotto (chocolate)"),
    # Spar's store brand Ekonomik vs the perfume brand Economic
    # (economicparfemi.mk) that dm sells as "ЕКОНОМИК ЕДП ..." (2026-11-02)
    ("Economic", r"(?<!\w)(едп|edp|едт|edt|парфем|parfem|parfum)(?!\w)", "Economic (perfumes)"),
    # Gordon's is gin; Zito's "ВИНО ГОРДОН 2л ... Б&Б" is a Tikveš wine (user, 2026-11-03)
    ("Gordon's", r"(?<!\w)(вино|vino|wine)(?!\w)", "Tikveš"),
    # dm's OCR reads all three dm "…&Sicher" brands as С"С: tissues are
    # Soft&Sicher, toilet paper Sanft&Sicher, kitchen towels Saugstark&Sicher (dm.de)
    ("Soft&Sicher", r"тоалетн|toilet", "Sanft&Sicher"),
    ("Soft&Sicher", r"кујнск|бришач|kitchen", "Saugstark&Sicher"),
    # Natura is mostly oats and seeds; Mlekara Tetovo's vegetable-fat line is
    # also Natura (Fetino, Cream, Delikates; its catalogue, 2026-11-03)
    ("Natura", r"фетин|fetin|тетов|tetov|делика|delika|јогурт|jogurt|крем намаз|krem namaz", "Natura (Mlekara Tetovo)"),
    ("Natura", r"сапун|sapun", "Natura (Papoutsanis)"),
    ("Natura", r"(?<!\w)(млеко|mleko)(?!\w)", "Mig Natura"),
    # Ferrero's Kinder is chocolate; Doppelherz sells "Kinder" supplements (Omega-3 syrup)
    ("Kinder", r"omega|омега|sirup|сируп|vitamin|витамин", "Doppelherz"),
    # "КИНДЕР" on tomatoes is a cherry-tomato variety, not Ferrero
    ("Kinder", r"(?<!\w)(домат|domat)", None),
    # Crunchy (КРАНЧИ) is a muesli line (Bonavita's 375 g, "+ ЦА + МГ" at
    # Ramstore); on anything else the word is a descriptor ("БАКЛАВА КРАНЧИ",
    # "ПАНИРАН КРАНЧИ ПИЛЕШКИ БУРГЕР", "ТО ГО КРАНЧИ ВАФЕР"): no brand (2026-11-12)
    ("Crunchy", r"^(?!.*(мусли|musli|müsli|бонавита|bonavita|\+\s*(ца|ca)\s*\+\s*(мг|mg)))", None),
    # Dijamant (dijamant.rs) is mayonnaise, margarine, oil and dressings; the
    # bowls, food boxes, pans and cleaning goods ("ДИЈАМАНТ 93" at Tinex) are
    # a household line by another maker (2026-11-25). A butter brush
    # ("ДОЗЕР ЗА МАСЛО") is household despite the word МАСЛО.
    (
        "Dijamant",
        r"дозер|dozer|^(?!.*(мајонез|majonez|маргарин|margarin|масло|maslo|зејтин|zejtin|прелив|preliv))",
        "Dijamant 93",
    ),
    # Dobro Utro / Dobro Jutro is Dijamant's margarine; Zito's croissants,
    # Vero's salad cup and Stokomak's Снегулки use the words for other,
    # unnamed makers: no brand (2026-11-25)
    ("Dobro Utro", r"кроасан|kroasan|салата|salata|снегулки|snegulki", None),
    # "ПРИНЦ" is also a cookware model (Dejir pots, pans), a beer mug and a cap
    ("Princ", r"тенџере|тен\.|тава|tava|касерола|kaserola|кригла|капа", None),
    ("Princ", r"принц олива|princ oliva", "Princ Oliva"),
    # "МЕТРО" is Metro AD's fish and seafood; Metro chocolate bars are
    # Ülker's (Spar types "ЧOKOLADO" in mixed scripts) (2026-11-26)
    ("Metro", r"улкер|ulker|ч[oо][kк][oо][lл][aа][dд]", "Metro (Ülker)"),
    # "САНТЕ" is Poland's Santé (granola, Fit biscuits); the 1 l / 2 l juices
    # at Dim and Zurmarket are another, unknown maker (2026-12-01)
    ("Santé", r"(?<!\w)[12]\s*[лl](?!\w)|сок(?!\w)|sok(?!\w)", "Sante Juice"),
    # "ВЕЈ 100% ПРОТЕИН" is whey protein, not Chips Way: no brand (2026-12-01)
    ("Chips Way", r"протеин|protein", None),
    # Air Wick's automatic spray line is its own brand, Freshmatic (2026-12-08): chains
    # write it "ЕРВИК ФРЕШМАТИК", "AIRVIK FREШ MATIK", typo "РЕШМАТИК", or only as a
    # 250 ml refill. The 19 ml plug-in refills and the Mist diffuser stay Air Wick,
    # even where a chain types "ФРЕШМАТИК" on them.
    (
        "Air Wick",
        r"^(?!.*(19\s*(мл|ml)|[2xх*]\s*19|мист(?!ик|ич)|mist(?!ik|ič))).*((ф?решм|фреш\s+мат|fre[шs]h?\s*mat)"
        r"|250\s*(мл|ml).*(реф|риф|резерв|ref|rezer)|(реф|риф|резерв|ref|rezer).*250\s*(мл|ml))",
        "Freshmatic",
    ),
    # "КИМ" is also caraway: spice packets are the spice makers', not Kim's
    # sauces (2026-12-10); a bare "КИМ 10ГР" has no brand
    ("Kim", r"макс|maks", "Max (food)"),
    ("Kim", r"рајска|rajska", "Rajska Gradina"),
    ("Kim", r"котан|kotan", "Kotányi"),
    ("Kim", r"^\W*(ким|kim)\W*\d+\s*(гр?|gr?)\W*$", None),
    # a grower's name on loose produce is no brand (user, 2026-12-25; grower_names.py)
    ("Karapetkovski", r"петковски", None),
    # "ОЛИ" is Vero's, Ramstore's and Spar's short form of Олимпус on dairy and juice
    # (user, 2026-12-25); it is also a children's book
    ("Oli", r"бувот|buvot|(?<!\w)(книг|knig)", None),
    ("Oli", r"јогурт|jogurt|yog|кефир|kefir|млеко|mleko|сирењ|sirew|sirenj|фета(?!\w)|feta(?!\w)|урда|urda|(?<!\w)(сок|sok)(?!\w)", "Olympus"),
]

_COMPILED = [(frm, re.compile(rx, re.IGNORECASE), to) for frm, rx, to in BRAND_RULES]


def apply_brand_rules(conn, raw_string: str, brand_id: str | None) -> str | None:
    """Return the brand_id to store for this product — `brand_id` unchanged
    unless a rule for that brand matches `raw_string`. A rule whose target is
    None says the alias text is a descriptor there: None comes back, and
    callers store the row as unbranded (`rule_drops_brand()`)."""
    if not brand_id:
        return brand_id
    with conn.cursor() as cur:
        cur.execute("select canonical_name_en from brands where id = %s", (brand_id,))
        row = cur.fetchone()
        if not row:
            return brand_id
        for frm, rx, to in _COMPILED:
            if row[0] == frm and rx.search(raw_string):
                if to is None:
                    return None
                cur.execute("select id from brands where canonical_name_en = %s", (to,))
                target = cur.fetchone()
                if target:
                    return str(target[0])
    return brand_id


def rule_drops_brand(brand_id: str | None, ruled: str | None) -> bool:
    """True when apply_brand_rules() took a resolved brand away (a rule
    with a None target): the row is unbranded, not undetermined, so the
    brand backfill doesn't ask about it again."""
    return bool(brand_id) and not ruled


# --- blocked names for model-proposed NEW brands ---------------------------
# A resolve step that creates a brand from a model answer re-created ~60 junk
# "brands" on 2026-09-28 (Ouzo, Premium, Vkusno, "М", Toscana…) right after a
# manual clean-up had removed them. data/blocked_brand_names.txt holds the
# reviewed junk list + generic words; a proposed name matching it (or a
# 1-character name) is treated as "not a brand" instead of minting a row.
from pathlib import Path

_BLOCKED_FILE = Path(__file__).resolve().parent / "data" / "blocked_brand_names.txt"
_blocked: set[str] | None = None


def _norm(name: str) -> str:
    from categorize import _script_normalize
    return " ".join(_script_normalize(name).split())


def is_blocked_brand_name(name: str | None) -> bool:
    global _blocked
    if not name:
        return True
    if _blocked is None:
        lines = _BLOCKED_FILE.read_text().splitlines() if _BLOCKED_FILE.exists() else []
        _blocked = {_norm(l) for l in lines if l.strip() and not l.startswith("#")}
    n = _norm(name)
    return len(n.replace(" ", "")) <= 1 or n in _blocked


# --- what may be cached in brand_aliases -------------------------------------
# A brand_aliases row is a GLOBAL rule: any later listing whose extracted brand
# text matches it gets that brand with no model look. On 2026-10-01 the daily
# quality report found 104 such rules made from answers that were right for
# the one listing they came from but wrong as a rule: "GR" -> Golden Rose (a
# Spar lipstick abbreviation; "GR" is also grams), "ВОДА" -> Водавода,
# "ALOE VERA" -> Garnier, "Bejk" -> 7Days. 85 were removed. Only text that
# spells the brand's own name is cached now; anything else is still matched
# by the model every time, just not remembered.

ALIAS_SPELLING_MIN_RATIO = 80
ALIAS_MIN_KEY_LEN = 3


def brand_name_key(text: str) -> str:
    """Script- and spelling-insensitive brand key: transliterate, then c->k,
    w->v, x->ks, so "Кока Кола" and "Coca-Cola" both become "kokakola"."""
    from categorize import _script_normalize
    return _script_normalize(text).replace("c", "k").replace("w", "v").replace("x", "ks").replace(" ", "")


def is_alias_spelling(raw_text: str, brand_names: list[str | None]) -> bool:
    """True when raw_text spells one of the brand's names ("ZOTT DOO" for
    Zott, "Кока Кола" for Coca-Cola). A bare part of the name ("ЕКСКЛУЗИВ"
    for Чоко Ексклузив, "ВОДА" for Водавода) is not a spelling."""
    from rapidfuzz import fuzz
    key = brand_name_key(raw_text)
    names = [brand_name_key(n) for n in brand_names if n]
    return any(n and (n in key or fuzz.ratio(key, n) >= ALIAS_SPELLING_MIN_RATIO) for n in names)


def is_cacheable_alias(conn, raw_text: str, brand_id: str) -> bool:
    """Whether raw_text -> brand_id may be stored as a global brand_aliases
    rule. Codes of 1-2 characters never are, nor is text that doesn't spell
    the brand's own name."""
    if len(brand_name_key(raw_text)) < ALIAS_MIN_KEY_LEN:
        return False
    row = conn.execute("select canonical_name, canonical_name_en from brands where id = %s",
                       (brand_id,)).fetchone()
    return bool(row) and is_alias_spelling(raw_text, list(row))
