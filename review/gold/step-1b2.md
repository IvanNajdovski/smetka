# Gold review step 1b2: 5–6 chains, second half

Release: `review-gold-1b2` (dump `smetka-20261117T100339Z.dump`), on top of
`review-gold-1b1`. Reviewer `…c1a1`, model `claude-opus-5-5`. List: the README
query with chains 5–6, minus the 1,210 gold reviewed in 1b1: 1,154 gold. The
5–6-chain set is 2,364 gold on this base, not ~2,420. 1b1's renames moved
rows in the name-sorted order, so `offset 1210` would have overlapped 1b1.

## Counts

| | |
|---|---|
| Gold reviewed | 1,154 |
| Verdicts | 1,025 ok, 43 wrong, 73 unsure; 13 more already had an owner `ok`, kept as is (three of these I would have marked differently: `0734b390` Лажици ПВЦ is out of scope; `dcddfa27` LED bulb and `39737cf1` Soleta kulen are unsure, see below) |
| Gold names fixed | 626 (633 gold rows changed, incl. 58 brand fixes) |
| Silver rows fixed | 59 (54 brand, 5 category) |
| Members flagged (`REVIEW: not this gold`) | 51, across 47 gold |
| Same-product pairs | 3 |
| Out of scope | 1 (`9ee140bc` Кеса За Вино, a wine gift bag) |
| Images added | 7 |

The name fixes include the same unit pass as 1a and 1b1: `гр`→`г`,
`100 мл`→`100мл`, comma decimals→dot, `N Парчиња`→`Nком`, English
`N/1`→`N pcs`. Many gold with no brand got the one their raw text names:
Чипси (7), Тиквеш (Aleksandrija, Luda Mara), Др. Еткер (Jam Fix, Pikant Fix),
Фрешматик, Фереро Рошер, Подравка (Talianeta), Бенлиан, Трик, Фарситура,
Чоколино, Стоби, Супримо, Соко Штарк (Ménage). Pack-size names keep the Latin
`x` (`4x330мл`), as in the README's own example.

The 43 `wrong` are 42 gold with flagged members (their notes give the count;
the silver reviews say why) plus the one out of scope.

## Main problems

- Bonus packs sat in with the plain product: Cipiripi +25%, Skopsko Smooth
  5+1, Fino baking paper 8m+2m, Stock 84 without the gift glasses.
- Flavour and line variants were merged: Tic Tac Fruit Mix under Citrus Mix,
  Tipso Hygienic under Extra, Hipp apple-banana-biscuit under
  biscuit-apple, Terea Summer Wave under Yellow, Taze sweet chili under
  extreme hot, Sentela horns under Grklani, Rexona Black&White under Cotton.
- Packaging and state: Skopsko Smooth in returnable glass under the can,
  frozen pork neck and frozen liver under the fresh ones, Vindija chicken
  cubes under Cekin.
- Names that didn't say what the product is (Terea, Rothmans, Sobranie with
  no "cigarettes"), sizes missing from the name, doubled words
  (`ТОНУС Леб Тонус`), Latin left in names (`Klasik … Ribiz-Kali`,
  `Repair & Care`).
- Images: only 17 imageless gold had a silver image URL, all from vero. I
  used 7. The other 10 returned 403, redirects or HTML, or were too small.

## Same product (on the one that should go)

- `b5b642ca` ЛИНО Лада Крем Голд 350г → `ecae8a23`: both are Lino Lada Gold
  350g.
- `5b3b1f4d` МИЛКА Сензација Чоко Колачи 156г → `21bd1e5a`: both are Milka
  Sensations choco cookies 156g; no member names another filling.
- `bf964db4` ПЕРУТНИНА ПТУЈ Пиле Грил Свежо → `1643dc65`: both are Perutnina
  Ptuj fresh grill chicken by the kg.

## Unsure

- `a3994f36` ГО НУТРИ Овесни Снегулки 500г: kipper and stokom name no brand.
- `55284b65` ДАВ Драј Оил Сапун 90г: dm_mk reads Oil & Care soap, which may be another Dove bar.
- `8c915e2c` ДАК Течност ВЦ Гел Марин 750мл: spar and vero read Ocean (ОКЕАН), the rest Marine; may be two scents.
- `22fa7b7b` ДАНАИ Крем Хидроген 9% 100мл: stokom names no strength (МИКС).
- `6866bf28` ДОБРА ВОДА Медиум Вода 1.5л: vero reads naturally carbonated (ПРИРОДНО ГАЗИРАНА), not Medium.
- `5db88329` ДОМЕСТОС Спреј Средство 750мл: zurmar reads a green (ГРИН) spray, the rest name no variant.
- `77bfd3b9` Детска Четка За Коса: unbranded children's hairbrushes from different chains (ramsto YYGY-001, viola 1308); may be several products.
- `50aae80b` ЕР ВИК Електричен Освежувач Сатен И Љубичица 19мл: spar reads a refill (REZERVA), the rest the electric device.
- `82af7927` ЖИТО ЛУКС Леб 100% Интегрален Пченичен Со Микс Семиња 500г: kipper reads mixed bread with seeds and ramsto 100% whole grain with no seeds; may be other loaves.
- `1f7d05f8` ЗЛАТЕН ДАБ Амбер Пиво 1.5л: zito names no Amber and may be the plain Zlaten Dab 1.5l.
- `4103c297` ЗОГИ Пилешки Крилца 1кг: dim and zurmar read packed wings by the kg (КОПАН КГР), the rest a frozen 1kg bag.
- `3047dd63` ЗОТИС Овошен Јогурт 115г: spar reads strawberry (ЈАГОДА) Kremi; the rest name no flavour.
- `b116d98a` Заштитна Маска За Лице КН95 Бела: monten reads a mask with filter, ramsto without filter.
- `80567cef` КАМЕЛИЈА Тоалетна Хартија Флауер Тач 3 Слоја 10ком: spar reads Medium, zito names no line; may not be Flower Touch.
- `a3e66ead` КАРНЕКС Посна Сарма 400г: zurmar reads plain sarma, not lean.
- `ad13f2fb` КАРОТЕН Сув Кокос Спреј За Сончање СПФ50 200мл: ramsto reads Dry Mist Easy and dm_mk Mist with no Coco; may be another spray.
- `cd7788e1` КОЖУВЧАНКА Велнес Вода 1.5л: spar and zito read orange-ginger; the rest name no flavour.
- `86407d77` КОЛГЕЈТ Конец За Заби 50м: dm_mk reads Pro Gum Health floss; the rest name no line.
- `b94d976f` КОЛГЕЈТ Паста За Заби Адванс Вајт Прпл 75мл: monten reads Max White Purple, the rest Advance White Purple.
- `4db4e238` КОРАБ ТРНИЦА Јогурт 2.8% 1.5кг: monten reads probiotic yogurt (ПРОБИОТСКИ) with no fat %.
- `beb680dd` КОРЛАТ Ракија Дуњовача Барик 0.7л: monten and zito don't say barrique (БАРИК); may be the plain quince.
- `3cbd18f2` КРИ-КРИ Грчки Автентичен Јогурт 0% 150г: ramsto reads Greek sour cream (ГРЧКА ПАВЛАКА), not yogurt.
- `9f104d69` Кеса За Пазар: each chain's own carrier bag, not one product.
- `4daa6bb3` Кромид Тазе: vero reads yellow onion by the kg, kam and stokom plain onion, not fresh (тазе).
- `50f5cc44` ЛД Цигари Клуб Блу: gold said Club Silver but every member reads Club Blue; renamed to Blue.
- `a353f85f` ЛЕД Ламба: different LED lamps at each chain (Rona 0240, 18V 6771, 555, 42785); not one product.
- `e1c5a6ac` ЛИНДОР Млечно Чоколадо 100г: vero names no Lindor and zito reads Lindt Classic milk; may be the plain Lindt bar.
- `076973bb` МАЕСТРО Екстра Крем 670г: spar reads Maestro sour cream 20%, the rest Extra cream.
- `605df97e` МИКСА Анти Дарк Спот Серум За Лице 30мл: dm_mk reads salicylic acid + niacinamide serum, which may be the Anti-Imperfection one.
- `0f29bcdd` МИЛКА Колачиња Чок И Чок 150г: monten and vero read Choco Sandwich, the rest Choc & Choc.
- `bae662b9` МИЛКА Милкинис Стикс 87.5г: monten reads Milkinis choco bar (ЧОКО БАР), not sticks.
- `cbd76a69` МИЛКА Чоколадо Цел Лешник 270г: dim and zurmar read Noisette 270g, the rest whole hazelnut.
- `8566a3ef` МЛЕЧЕН ПАТ Кравји Кашкавал кг: spar and zito read РЕФУС (off-cut/second grade), the rest the vacuum-packed kashkaval.
- `7e6d8fc1` МОНСТЕР Енергетски Пијалок Зеро 500мл: dim and zurmar read Monster Ultra Zero, the rest Zero.
- `07b9325e` МР. ПРОПЕР Средство За Чистење Лимон 1л: monten reads Proper for tiles (ЗА ПЛОЧКИ), the rest universal cleaner.
- `76b6f2c9` Манго: spar sells by the piece (ПАРЧЕ), the rest by the kg.
- `302c53b4` Мандарина Клементина: spar reads РЕФУС (second grade) clementines.
- `2e35f4e0` НАТУР ПРЕМИУМ Пилешки Копан 500г: kipper names no Natur Premium.
- `3b942e92` НЕГРО ПИОНИР Бонбони Микс Со Карамела 250г: spar reads Negro and hazelnut (ЛЕШНИК) mix, not caramel.
- `3e1aa778` НИВЕА Део Спреј Дип Бит 150мл: monten reads plain Deep Men, no Beat.
- `25bfe859` НИВЕА Енерџи Гел За Туширање 500мл: kipper reads Deep/Energy (ДИП/ЕНЕРГИ), may be either.
- `07b2f002` НИВЕА Крем Сапун 100г: dm_mk reads Creme Soft, the rest plain cream; may be the same as Creme Care (47b5a027).
- `e0f2c7ac` НУТИНИ Суво Грозје Црно 100г: kipper and stokom name no brand.
- `3fa0f717` О'КЕЈК Нутри Колачи Чоко Нугат 115г: vero reads Nutri Crunch Choco, not choco nougat.
- `f61d8046` О.Б. Нормал Тампони 16ком: ramsto reads ExtraProtect Normal, spar ProComfort Normal; two lines.
- `3e3f45a2` О.Б. Прокомфорт Супер Тампони 16ком: ramsto reads ExtraProtect Super, not ProComfort.
- `ce38a86e` ОЛВЕЈС Ултра Најт Дуо Влошки 14ком: ramsto reads Ultra Day & Night Duo, the rest Night Duo.
- `04c99c4e` ОРЕО Колачи 264г: spar reads Milka Oreo (KOLAЧI MILKA … OREO BATRAJ), may be another product.
- `10d8aae8` ОСОГОВСКИ Овчи Кашкавал кг: spar and vero read РЕФУС, ramsto pita, zurmar vacuum; grades mixed.
- `60749cfc` ОСОГОВСКИ Овчо Сирење кг: vero and zito read РЕФУС, ramsto and zurmar vacuum; grades mixed.
- `2f087710` ПАЛМОЛИВ Гел За Туширање Велнес Спа 250мл: dm_mk and monten read Wellness Massage, spar and zito Thermal Spa, ramsto Aroma Sensations Massage.
- `d8003527` ПАРОДОНТАКС За Непце И Заби Дуопак Четка За Заби: dm_mk reads Gums & Teeth Extra Soft (maybe single), spar and zegin don't say Duo.
- `82d39523` ПАТОС Ролс Чипс Со Вкус На Пиперка 40г: ramsto reads hot Rolls (ЛУТ), vero paprika; the rest no flavour.
- `05f1770f` ПЕДИГРЕ Влажна Храна За Мали Кучиња Со Говедско, Пилешко И Црн Дроб 4x100г: kam reads Vital sauce and kipper a mix, flavour unclear.
- `278141e2` ПЕРУТНИНА ПТУЈ Пилешки Копан Со Надкопан: monten reads РЕФУС chicken legs.
- `aa3617f6` ПЕРУТНИНА ПТУЈ Пилешки Надкопан 1кг: ramsto reads frozen (ЗАМ) thighs.
- `8a6222f5` ПЕРУТНИНА ПТУЈ Пилешко Филе кг: monten reads frozen fillet in a tray.
- `41db4d81` ПРОНТО За Чистење Дрвени Подови Пулито 750мл: monten and spar read the 5-in-1 wood cleaner, the rest Legno Pulito.
- `187ee60b` Пиперка Блага кг: spar reads РЕФУС (second grade), zito class A.
- `43185da8` Пиперка Лута кг: ramsto reads the embroidered (ВЕЗЕНА) variety, spar РЕФУС.
- `731ab9ef` РЕЈД Спреј За Мравки/Лебарки 300мл: kipper reads Raid Max ants, spar a 3-in-1 ant spray.
- `9faa3840` РЕКСОНА Део Спреј Мен Блек&Вајт 150мл: ramsto reads Advanced Invisible Black&White with no Men.
- `e6e4d989` СВИСЛИОН Портокал Бисквит 115г: monten reads Resana Softi orange, maybe another Swisslion biscuit.
- `61b69c70` ТРИК Банини Микс Крекери 300г: vero reads Trik Pizza Mix.
- `0262f109` Торба За Пазарење: members are different bags (37x35x14.5, 37x36x10, unsized).
- `1e098685` ФАНТАЗИЈА Шарени Трошки За Декорација 100г: monten and zurmar read decorating flakes (ЛУШПИ), the rest sprinkles.
- `a9ec4beb` ФЕРИ Детергент За Садови Таблети 84ком: zito reads ПЛАТ.ЖОЛТИ, maybe Platinum.
- `03549992` ФРУВИТА Сок Круша И Јаболко 330мл: vero and zurmar read pear only.
- `74431237` ФРУКТАЛ Класик Вишна-Јаболко 1л: kam reads only Fructal Koktel 1l.
- `5650099a` ХАРИБО Микс Физ Гумени Бонбони 100г: spar reads Majami Fiz.
- `dcddfa27` Сијалица ЛЕД Е27 and `39737cf1` СОЛЕТА Кулен Домашен (owner `ok`, kept): the first has different bulbs as members, the second mixes РЕФУС, spiced and Domašen kulen.
- Same-product pairs above (3) are also `unsure`.
