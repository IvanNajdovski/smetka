# How each chain writes its listings

What a chain puts in a product's text besides the product: stock near its
date, lower class, promotions, weight, supplier codes, old fonts, cut-offs.
Read it before writing a matching, naming or price rule, and add to it when
a new habit turns up.

Measured 2026-12-24 on every listing in `raw_products` (about 257,000, all
days so far; counts are listings, not today's offers). **Seen** = read from
the texts or prices. **Guess** = our reading of a code; no chain has
confirmed any of them.

## Same product, different condition

These listings are the normal product at another price. They belong in the
normal gold product, with a label, and must never set the chain's price.

| Chain | Short-dated | Second class (Fruit & Vegetables) | Reduced | Handled today |
|---|---|---|---|---|
| Vero | `(КРАТОК РОК)`, at the end or the start, sometimes with no space before it (839) | `2 КЛАСА` (5) | none | yes |
| Zegin | leading `ROK`, often with the month: `ROK 02.2027 …` (919) | none | none | yes |
| Zito | none | trailing ` Б`; ` А` is first class (56 / 53) | trailing `-50%` (98), once `-5%` | yes |
| Tinex | trailing `РОК` (10, Milka and Koukakis) | none | `50% НАМАЛУВАЊЕ` (3, all Milka) | yes |
| Dim, Zur | none | `2КЛАСА`, `НАМАЛЕН/А/О/И`, often both (81 / 73) | same words | yes |
| Spar | none | `NAMALENA/-I/-O` (21) | same words; on chicken, trailing `-30%` (6), `30% POPUST` (4) and once `SVEЖO30%` | yes |
| Montenegro | none | `2 КЛАСА` (4) | none | yes |
| KAM | none | `2 / 3 КЛАСА` (7) | none | yes |
| Kipper | none | `2 КЛАСА` (3); `ПРВА КЛАСА` | none | yes |
| Ramstore | none | `2 КЛАСА` (1) | none | yes |
| Stokomak | none | none | leading `акција` (35), see below | yes |
| Viola, Eurofarm, Amaro, dm, Coslovemetics, Atanasovski | none found | none found | none found | - |

"Handled" = the triggers from migrations 0072, 0082 and 0117 to 0120
(`produce_grade()`, `is_short_dated_listing()`, `is_reduced_listing()`): the
listing gets its own labelled price row ("2nd class", "Краток рок",
"Намалено"). `НАМАЛЕН…` on produce counts as second class, not as reduced.

How much cheaper, against the chain's own listing with the same text minus
the marker (median; few pairs except Zito):

| Marker | Pairs | Price against normal |
|---|---|---|
| Zito `-50%` | 78 | 0.50 |
| Tinex `50% НАМАЛУВАЊЕ` | 1 | 0.47 |
| Tinex trailing `РОК` | 7 | 0.47 |
| Spar `NAMALEN…` | 7 | 0.68 |
| Dim `НАМАЛЕН…` | 8 | 0.70 |
| Stokomak `акција` | 13 | 0.70 |
| KAM `АКЦИЈА` | 18 | 1.00 |

### Open gaps and notes

- **A trailing percentage counts as reduced only at Zito and Spar**, never on
  a drink: elsewhere it is a spirit's strength ("ВИСКИ ГЛЕНЛИВЕТ 18 ЈО 0.7Л -
  40%": Vero 11, Ramstore 2, Tinex 1) or a pack's offer (Ramstore's soup
  "3Х49ГР -33%"). A chain that starts writing it needs a new migration.
- **Tinex's trailing `РОК`** is our reading ("краток рок" shortened): 1 to 4
  stores each, about half price. Not on a juice: Montenegro ends "СОК ЈАБОЛКО
  И КИВИ 0.5Л РОК" with the brand.
- **8 Zito `-50%` listings have no normal listing** to join ("БАНИЧКА СО
  СИРЕЊЕ 160гр -50%"), so their product has only the reduced price.
- **Zito's `-50%`** is mostly bread and bakery, frozen and prepared food, and
  roasted meat. Guess: end-of-day stock. The text is the normal listing's
  plus the marker, sometimes shortened to fit 40 characters (`ЕК.` for
  `ЕКОНОМИК`), so an exact match misses about one in eight.
- **Stokomak `акција`** at the start is reduced stock, not a promotion:
  each such listing is at 1 or 2 of its 81 stores on its latest day,
  usually beside the same store's normal price, about 30% below it. The
  word means something else at KAM (at the end), Ramstore and Eurofarm.
- **`КЛАСА` is not always a grade**: `ЕКСТРА КЛАСА` rice, `1 КЛАСА` pickles,
  egg sizes (`М-КЛАСА`), sausage `2KLASA` and pellets `А КЛАСА` are part of
  the product. That is why grades count only on Fruit & Vegetables.
- **Zito's grade letter** also stands before the grower's name ("БАНАНА Б
  КАРАПЕТКОВСКИ", "КАРФИОЛ А К.ПЕТКОВСКИ") or as "Б КЛАСА" (0125). The grower
  (Карапетковски, once a brand here) is dropped from the product's name.
- **Zito's trailing ` Б`** also catches "ПАРКИНГ БИЛЕТ ЗОНА Б" and "ПИЛЕ
  ПЕЧЕНО ЦЕКИН Б".

### Words that look like a marker and aren't

- `РОК` / `ROK` alone: the juice, biscuit and croissant brand; "Нивеа Рок
  Солт", Essence "Рок Н Руж", KAM's "САПУН РОК/РУБ". Only Zegin's leading
  `ROK` means short-dated.
- `КРАТОК` alone: short sleeve, short drumstick.
- `НАМАЛ` in "НАМАЛДИ" (a clothing maker), "за намалување пори".
- `ОШТЕТЕНА`: shampoo for damaged hair. No chain marks damaged goods.
- `СТАР`: "Ред Стар", "Стар Глос". `МАНА`: "Семана".
- `КАТ 3`, `1 КЛАСИК`: "Кит Кат 3x41.5", "3во1 Класик".

## Packs, promotions and things not for sale

| Text | Chains | Meaning |
|---|---|---|
| `1+1 ГРАТИС`, `3+1`, `5+1` | Vero most (263 `1+1`), all large chains | a multipack at one price: its own product, or the unit price is wrong |
| `ПОДАРОК` | Ramstore 105, Vero 252 | a pack with a gift, but also gift bags ("КЕСА ЗА ПОДАРОК") |
| `(50% ПОПУСТ НА ВТОРИОТ ПРОИЗВОД)` | Vero | two pieces, the second at half price |
| `акција …` at the start | Stokomak 35 | reduced stock at one or two stores, see above |
| `… АКЦИЈА` at the end | KAM 28; a few at Ramstore (notebooks) and Montenegro (textiles) | at KAM a promotion duplicate, usually at the same price |
| `(СЕЗОНСКИ)` | Vero 23 | a seasonal listing, priced as the normal one where both exist |
| `(ПРОИЗВОДСТВО)`, `(ЗА ПРОИЗВОДСТВО)` | Vero 47 | guess: made in store, or supplies for its bakery |
| `GRATIS …` at the start | Zegin 173 | a giveaway, not sold |
| `TESTER …` at the start | Zegin 118 | a tester, not sold |
| `ГРАТИС …` at the start | Zur 13, Dim 7 | a giveaway tied to a purchase |
| `ВАУЧЕР …` | Zito 44 | union and company vouchers |
| `NOV !`, `nova !` | Viola | new packaging or price, not part of the name |
| `НОВО` at the end | Vero | "new", not part of the name |
| `ПОВРАТНА АМБ.` | Vero, Ramstore, Tinex | returnable bottle |

## Weight and size

- `РЕФУС` / `REFUS` = sold loose, by weight: Vero, Spar, Zito, Zur, Tinex,
  Montenegro, Dim. For pharmacies (Zegin, Viola, Eurofarm) `refus` is a loose
  tea in a bag with a size.
- `КГР` = kg (Dim, Zur, Stokomak). `/ КГ` after `РЕФУС` = price per kg (Vero).
- Kipper writes pieces as `16к`; elsewhere `БР.`, `/1`, `20/1`, `ком`.
- Ramstore `(Р)`: 116 of 122 are fruit and vegetables. Guess: loose.
- Montenegro `(В)` and `(Р)` on meat: guess: vacuum and loose. `(Ж)`, `(М)`
  on perfume: women, men.
- A size can be far from its unit: Spar "GR"/"ML" alone at the end follow a
  number and a space.

## Codes that are not part of the product

| Chain | Code | Reading |
|---|---|---|
| Zegin | last bracket: `(VITA)`, `(PALK)`, `(ASTR)`, `(*BGAL2)` | supplier. `ROK` can be glued on: `(VITAROK)` = `(VITA)` |
| Zegin | `HIP.AL8003`, `TOS.5328`, `CANPOL 56/113` | the maker's article number, good for matching |
| Montenegro | ends in `АКСА`, `РЕ-ОР`, `ЕМО`, `АИМА`, `РОНА Т.`, `ОРИОН Т.` | guess: the importer; toys and household |
| Montenegro | ends in `НЗР` | clothing; `0160` before it is a code, not a size |
| Spar | ends in `S06/26`, `C09/22`, `D08/26`, `S.3.23` (2,170+) | guess: delivery month; clothing. **Not a best-before date** |
| Zito | `А-2354`, `НГ-915`, `ВД-368` | household, New Year and Easter item codes |
| Zito | `15-45`, `125-590` before such a code (456) | not a size; meaning unknown |
| Dim, Zur | ends in `СА`, `АТ`, `БР`, `З200`; `Ш.А-188` | supplier marks and article codes |
| Dim, Zur | leading `*` (33 / 65) | ordinary goods; meaning unknown |
| Ramstore | `АЏ700875`, `АБ20283` | seasonal goods codes |
| Ramstore | `(06)`, `(007)` | cosmetics shade number, a real difference |
| Amaro | ends in `ДИЛЕСТ` (125) | guess: distributor; not a brand |
| Viola | `(x1)` (174) | guess: one box; the pack count is the number before it |

## Letters

| Chain | Script | Watch for |
|---|---|---|
| Vero | Cyrillic; 1,293 listings in Latin | about 700 use the old font: `^`=Ч `[`=Ш `@`=Ж `]`=Ќ (`NOVOGODI[NA`) |
| Spar | old font, decoded by our parser into Latin with Ч, Ш, Ж | still `]`=Ќ (442) and `\`=Ѓ (213): `CVE]E`, `\EZVE` |
| Zegin | Latin, no Cyrillic | `^`=Ч `~`=ч `[`=Ш `{`=ш `@`=Ж; many texts skip the marks |
| Viola | Latin, plain letters | c is ц, ч or ќ |
| Tinex | Cyrillic, brands often in Latin | a few old-font listings |
| Eurofarm | mixed | brand often Latin, the rest Cyrillic |
| Coslovemetics | English | real names |
| Atanasovski | Latin with Ч, Ш, Ж | `SV` pork, `JUN` beef, `PR*` a portion |
| dm | OCR of the flipbook | wrong letters (`ЗОМЛ` = 30МЛ), missing spaces, category text before `\|` |
| the rest | Cyrillic | |

Latin letters also hide inside Cyrillic words (`ЛИМOН`, `BИРШЛИ`): Ramstore
124, Vero 63. Two texts that look the same can then fail to match.

## Cut-off texts

| Limit | Chains | Listings exactly at the limit |
|---|---|---|
| 40 | Spar, Montenegro, Zito, Viola, Stokomak, Zur, Dim, Amaro, Kipper | 1,757 / 1,536 / 1,345 / 964 / 628 / 473 / 340 / 202 / 12 |
| 41 | KAM | 131 at 40 or 41 |
| 50 | Ramstore | 570 |
| about 32, then the supplier bracket | Zegin | 1,306 at 32; many end in `so`, `za` |
| 64 | Eurofarm | 19 |
| none seen | Vero, Tinex, Coslovemetics | longest 98 / 96 / 94 |

A text at its limit may have lost the flavour, size or count. Don't treat it
as "no size given" or as a plain variant; take the missing part from a price,
barcode or article number, or leave it for review.

## Keeping this true

- Once a month, and after adding a chain, run in `services/ingest`:
  `uv run python chain_text_report.py --days 30` (reads only, seconds). It
  lists each chain's condition markers with how many the triggers did not
  flag, the texts at the length limit, and first words, last words and
  brackets not seen before those 30 days. Correct the tables and the
  "Measured" date from it.
- The script's `MARKERS` hold the spellings known so far: add a new one there
  with a real example in `tests/test_chain_text_report.py`.
- A new marker for condition needs: a trigger rule (a migration), the
  backfill, a test in `tests/`, and a row in the first table.
