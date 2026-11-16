# Gold review step 1b1: 5–6 chains, first half

Release: `review-gold-1b1` (dump `smetka-20261116T200604Z.dump`), on top of
`review-gold-1a`. Reviewer `…c1a1`, model `claude-opus-5-5`. List: the README
query with chains 5–6, limit 1,210, offset 0.

## Counts

| | |
|---|---|
| Gold reviewed | 1,210 |
| Verdicts | 1,086 ok, 76 wrong, 33 unsure; 15 more already had an owner `ok`, kept as is (two of these I would have marked `wrong`/`unsure`: `7e4a50c4`, `54226c84`) |
| Gold names fixed | 595 (609 gold rows changed, incl. 49 brand fixes) |
| Silver rows fixed | 66 (62 brand, 4 category) |
| Members flagged (`REVIEW: not this gold`) | 97 |
| Same-product pairs | 3 |
| Out of scope | 1 (`18c24426` Несесер За Козметика, a cosmetic bag) |
| Images added | 13 |

The name fixes include the same unit pass as 1a: `гр`→`г`, `100 мл`→`100мл`,
comma decimals→dot, `N Парчиња`→`Nком`, English `N/1`→`N pcs`. Two gold with
no brand got one (`e4f6fca4` Badel, `47dee99d` Чипси). Two had a wrong brand
removed (`34af5df6` toothpicks, `35269804` dried cranberries).

The 76 `wrong` are 75 gold with flagged members (their notes give the count;
the silver reviews say why) plus the one out of scope.

## Main problems

- Bonus and gift packs sat in with the plain product: diapers with free
  wipes, a Jägermeister gift pack, Pelinkovac in a glass set, twin-pack tea.
- Flavour and line variants were merged: TUC flavours, Ariel MS vs Color,
  Alkaloid St John's wort vs cranberry tea, baby spinach under mixed salad,
  Vegeta Natur vs Twist, Fructis Grow Strong vs SOS.
- Different wines from one winery shared a gold (Tikveš, Stobi Allegro,
  Bela Voda).
- Gold and silver missing a brand that the raw text names.
- Images: only 24 imageless gold had a silver image URL, all from vero. I
  used 13. The other 11 showed the wrong pack (a 3-pack for a single), had a
  watermark, showed another product, were too small or foreign packaging, or
  returned 403/404.

## Same product (on the one that should go)

- `aca1ee22` НУТРИНО Лаб Стронг Енерџи Буст 180г → `555e2aad` (the 1a unsure).
- `e48d11cc` РЕКСОНА Део Спреј Кобалт 150мл → `8a662bb1`: both are Rexona
  Cobalt men's spray 150ml.
- `a75966e2` БЕКУТАН Крем За Сончање СПФ 50 75мл → `37d5cfee`: both are
  Bekutan kids' sun cream SPF50 75ml.

## Unsure

- `601f051a` ЈАДРО Оригинал Наполитанки 430г: zurmar reads Kraš choco wafers.
- `3118a336` ЈАУС Бургер Лепчиња Сусам 300г: dim and zurmar read Mega buns.
- `8ad80018` АКВАФРЕШ Клин & Флекс Четка 1+1: vero may be the single brush.
- `292fbc20` АРГЕТА Јуниор Крем Коко 95г: monten may be plain Junior (`e6a76262`).
- `38962b16` АРОМА Крема Арган 75мл: face cream and hand cream members.
- `880c9f5c` АУТАН Јуниор Лосион 100мл: gel, spray and pump members.
- `b844bef7` АФРОДИТА Колаген Лифтинг Крема 50мл: ramsto reads Collagen Infusion.
- `e4f6fca4` БАДЕЛ Домашен Рум 0.5л: Badel domestic rum and Rumba members.
- `4f891680` БАДЕЛ Пелинковац 1л: gold has `set_kind` gift because of the
  flagged monten glass set; every other member is the plain bottle.
- `5eaecb65` БАРОВО Совињон Блан 0.75л: amaro reads only "Барово бело".
- `c22fc7b5` БИК 3 Флекс Комфорт: pack size unclear (1 vs 10).
- `c59c4222` БОВИН Ракија Св. Трифун 0.5л: monten names no rakija.
- `3aa91eb4` ВАНИШ Окси Екшн Вајт 30г: spar names no White.
- `0a2c01e1` ВЕГЕТА Натур За Пилешко 30г: Natur and Twist members.
- `100a2230` ВИТ Крем За Депилација 100мл: blue pack vs floral.
- `6a628bd4` ВИТАМИНКА Весели Јајца 96г: monten reads Hepi eggs.
- `9b4c863f` ВИТАНОВА Житна Плочка Капина 25г: two chains read chocolate.
- `2fb86a11` ГОЛД Пилешки Крилца 1кг: dim and zurmar unbranded Premium wings.
- `8fc92d17` ДИВЕЛА Тестенини бр. 8 Колор 500г: plain and Color members.
- `336a7424` КРИКЕТ Запалка: Fusion, electronic and unnamed lighters.
- `9eec3d2e` МИКСА Хијалурон Најт Крем: night and Hyaluron Rich members.
- `b5aa0752` НАТУРЕЛ Магнезиум +20%: three chains don't say +20%.
- `ab37f705` ПЕРУТНИНА ПТУЈ Црн Дроб, Срце И Слезина: two chains liver only.
- `716227a1` ПЕРФЕКС Котон Комфорт Лајн: Comfort Line vs Cotton Like Premium.
- `fdd1c1cc` ПЛАЗМА Бамби Мини Јагода И Чоколадо 170г: two chains chocolate only.
- `39f97234` СУПРАВИТ А+Ц+Е 20таб: Activ and zinc-selenium members.
- `b83758bd` ТИКВЕШ Александрија Бело 0.75л: Riesling and Cuvée members.
- `4b9cc237` ФРУКТАЛ Сок Морков 0.7л: carrot vs carrot-apple-orange.
- `aac92fb0` ФРУКТИС Млеко За Коса 400мл: Grow Strong and SOS members.
- `47dee99d` ЧИПСИ Чипс Солен 95г: monten and zurmar read ribbed chips.
- Same-product pairs above (3) are also `unsure`.
