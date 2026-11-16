# Gold review step 1a: 7–12 chains

Release: `review-gold-1a` (dump `smetka-20261116T124557Z.dump`), on top of
`review-brands-0l`. Reviewer `…c1a1`, model `claude-opus-5-5`.

## Counts

| | |
|---|---|
| Gold reviewed | 652 (the README query gives 652 on this base, not ~690) |
| Verdicts | 597 ok, 29 wrong, 16 unsure; 10 more already had an owner `ok`, kept as is |
| Gold names fixed | 282 (291 gold rows changed, incl. 15 brand fixes) |
| Silver rows fixed | 22 (20 brand, 2 category) |
| Members flagged (`REVIEW: not this gold`) | 38 |
| Same-product pairs | 2 |
| Images added | 7 |

The name fixes include a unit pass over the 652: `гр`→`г`, `100 мл`→`100мл`,
comma decimals→dot, English `N/1`→`N pcs`.

All 29 `wrong` gold are wrong because of flagged members; their notes say how
many members, and the silver reviews say why.

## Main problems

- Bonus packs and sets sat in with the plain product: `+16% ГРАТИС`, pads with
  free Babycare wipes, Cif with a free sponge, Nescafé in a tin vs a pouch.
- Flavour and scent variants were merged: Toblerone fruit & nut, Bebivita
  flavours, Pulirapid Aceto, Elseve mask lines, dry kadaif vs baklava sheets.
- Images: only 21 imageless 1a gold had a silver image URL. I used 7 of them.
  The other 14 had the wrong variant or size, a watermark, were too small, or
  returned 403. GS1 katalog.mk returned 404 for 481 of 482 barcodes.

## Same product (on the one that should go)

- `39dc7dd2` АРГЕТА Паштета Пикант Екстра Лута 95г → `9eaf53dd`: "ПИКАНТ",
  "ЕКСТРА ХОТ" and "ЕКСТРА ЛУТА" are the same spicy Argeta.
- `988ab4d9` НИВЕА Софт Крема 100мл → `4acf20b6`: one copy sits under face
  care, the other under body care.

## Unsure

- `55c27b8d` БОРДС ЕВЕ Класичен Маргарин 500г: ramsto lists the salted one.
- `e4331e12` БРЕФ Повер Актив Пине 4x50г: monten, ramsto and spar read
  Pine+Lavanda, which may be a mixed pack.
- `b71aad84` ДИСКРЕТ Нормал Плус Влошки 60ком: ramsto and vero may be the
  scented Deo line.
- `19ecf2fa` ДОБРА ВОДА Велнес Портокал 1.5л: flavour unnamed at 3 chains;
  monten says sparkling, spar adds ginger.
- `150f2fc8` КОКТЕЛ МИКС Мохито 0.33л: amaro, monten and ramsto don't name a
  brand.
- `62776eed` МОЈА КРАВИЦА Чоколадно Млеко 250мл: 4 chains read Choco-Coco
  (coconut?), 3 plain.
- `555e2aad` НУТРИНО Лаб Стронг Енерџи Буст 180г: three names (Power Mix,
  Plenty Energy Boost, Strong Energy Boost). It may be one product renamed,
  or two.
- `2bfab9d7` ПАЛМОЛИВ Шампон 2во1 350мл: pink and Hydra Balance members.
- `374e497f` ПУЛИРАПИД Против Бигор 750мл: Ambra and Aceto members; most
  chains don't name a variant.
- `8b2ec7d6` РОСА Вода 0.33л: glass, Kids PET and mini bottles mixed.
- `a2b2c8c4` ТИКВЕШ Александрија Куве Розе 0.75л: monten and zurmar don't say
  Cuvée.
- `767b2dc6` ТИКВЕШ Александрија Розе 0.75л: dim and zurmar read only
  "РОЗЕ ВИНО ТИКВЕШ".
- `b41c62b3` ФУРНА ДИМЕ Интегрален Тост 450г: kipper names neither brand nor
  seeds.
- `aeefd5a2` ХЕНДРИКС Џин 0.7л: dim and zurmar read "АНОТХЕР 41%", which may
  be a different Hendrick's.
