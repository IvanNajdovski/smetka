# Brand review log (from 2026-12-10)

One brand at a time, brands sold at the most chains first (then most
released products). Per brand:

1. Brand page: names, website, logo (look at it), maker, EN/MK/SQ text.
2. Products: duplicates (one product split over several golds) → merge;
   wrong merges (a different product inside a gold) → move or split;
   names that are wrong → rename.
3. Product images for golds without one.

Tool: `brand_review.py` (`dump` to read, `apply ops/NNN_<brand>.json`, which
writes `_revert.json` beside it). Writes go to the database in
`services/ingest/.env` (the NAS). Snapshot after each brand:
`PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH SMETKA_DB_DIRECT=1 bash scripts/db-snapshot.sh "<desc>"`
with DATABASE_URL from `services/ingest/.env`; the server is Postgres 17,
and the Homebrew default pg_dump is 14.

Left alone on purpose: pharmacy Zegin's listings with stock codes and no size
("BECUTAN 9216 VITAMINSKA MAST"), unless their product is plain from the text.

## 001 Becutan (Alkaloid), 16 chains

Page: site becutan.mk, logo OK (real mark), maker Alkaloid. Text rewritten
EN/MK/SQ from becutan.mk: made in Skopje since 1978, "bebe + cutis", full
range incl. Sensitive and "Svetot na Bibi" lines.

Products: 322 → 237 golds (85 merged in, 29 listings moved, 2 dm listings
with no gold linked, 13 renamed). Ops: `ops/001_becutan.json`.
- Same product in 2–5 golds, mostly one chain's (Tinex, Vero, Viola, dm,
  Eurofarm) pending copy: vitamin cream/ointment, zinc cream 50/75, oil and
  body milk, softener 1 l (3 golds), 2-in-1 detergent, cotton buds (2 names:
  стапчиња/чепкалки), wipes, diapers, sun milks and creams, sun collections
  1/2/3 (Ramstore, Vero and Žito each had their own), teas, electrolytes.
- Wrong merges moved out: plain cream (крема 50/100) sitting in the almond
  and zinc golds; Spar "KREM 100ML" in the SPF30 sun cream; plain shampoo 400
  in the chamomile one; plain soap in the chamomile and lavender ones; plain
  wipes 72 in the almond 72; Eurofarm almond wipes x20 in the plain 20;
  Eurofarm bath 200 in the 2-in-1 200.
- "Svetot na Bibi" shampoo & bath 300 ml: one gold held both the Bibi and the
  Bibi Bubble versions. Bubble kept in 195b1e04, Bibi in 2a37003d.
- 2-in-1 classic is the aloe one (becutan.mk); Viola's "ALOE 400" rows
  merged into the classic and pump golds, names now say Aloe.
- Teas: becutan.mk sells "Чајчињата на Биби и Боби", 20 filter bags, good
  night and good morning. Chains' "Биби ноќ"/"филтер ... добра ноќ" rows
  joined into one night gold, "утро" rows into one morning gold. Gold sizes
  still say 1.5 g / 2 g per bag (chains disagree; the site says 2 g).

Not done (unclear from the text):
- Toothpaste 50 ml: strawberry (Spar/Viola "JAGODA") and bubble gum are mixed
  over 4 golds (cd01a9be, 992d73bc, 7d411640, 20176d7c).
- Liquid soap / hand foam 250 ml "Svetot na Bibi" (e359d8a0, 24234141, Žito's
  "ТЕЧЕН САПУН ... СВЕТОТ НА БИБИ").
- Wipes 24 Bibi vs Bibi Bubble (2d857f8b, 50146dea): Ramstore and Vero each
  have a row in both.
- Ramstore and Žito each have two rows for the 2-in-1 400 (c9a71e4e vs
  4de9e47d).

Images (`ops/001b_becutan_images.json`): photos from becutan.mk's category
pages (source `brand_site`), 58 added, then 15 taken off again because the
pack shows a count or size that isn't the gold's (chamomile wipes photo is
the 100-pack, almond/aqua show 48, toilet paper 60, the diaper photo shows
sizes 2 and 3). Their R2 files stay orphaned. 124 → 167 of 237 golds with an
image. Lesson: look at a site photo before using it for several sizes.
Still without: multipacks, gift sets and sun collections, Kids Vits, zegin
code-only rows, the wipes sizes above, liquid soap 250/750, toothpaste 50.

## 002 Durex (Reckitt), 16 chains

Page: site durex.co.uk, logo OK (SVG, real mark), maker Reckitt. Text
rewritten EN/MK/SQ with the lines it really sells here.

Products: 82 → 45 golds (38 merged in, 7 listings moved, 1 split, 5 renamed).
Ops: `ops/002_durex.json`.
- Every pack size was split per chain: Zegin's "/3", "/6", "/12", Eurofarm,
  Viola and dm each had their own gold. Merged by line + count.
- Moved out: Spar's "SENZITIV 12/1" from Invisible Extra Thin; Žito's
  "ПЛЕЈ КЛАСИК" (a lubricant) from Classic condoms; Tinex's Pleasuremax 3
  from a sizeless gold.
- Play Classic = Play Feel (dm "КЛАСИК ФИЛ", Zegin "PLAY CLASSIC (FEEL)"):
  merged. Massage gels: aloe and guarana each in one gold now.
- Vibrating rings: "Little Devil" (Ѓавол) and the plain ring were mixed over
  3 golds; now one each. Eurofarm's "VIBRATOR INTENSE 9.2 CM" was inside the
  Devil ring gold: split out (830851e3).
- Intense Pure Fantasy vibrator: 3 golds merged.
Not done: sizeless "Classic"/"Sensitive"/"Performer" golds from Amaro, Dim,
Zurmarket, Montenegro, Kipper, Vero (count unknown).

Images (`ops/002b_durex_images.json`): DuckDuckGo image search through
`image_sheet.py` (contact sheet, picked by eye; pack name and count must
match). 9 added: Love 12/3, Jeans 12/3, Performa 3, Total Contact 12,
Perfect Glide 50, Comfort XL 6, Intense Vibe Bullet. 37 of 45 have one.
The Durex sites and Serbian shops are bot-walled or JS-only.

## 003 Nivea (Beiersdorf), 17 chains

Page: site nivea.com, logo OK (blue roundel), maker Beiersdorf. Text was
already good (Hamburg 1911, the blue tin); left as is.

Products: 1,501 → 1,168 golds (1,355 → 1,069 released). Ops in
`ops/nivea/`, applied in order a-d, each with its `_revert.json`.
- a: hair, baby, shower gel. Zegin, Viola and Tinex each had a gold per
  scent beside the other chains' one (Creme Care, Creme Soft, Hawaii,
  Diamond, Pure Impact, Total Relax...). Moved Spar's 2-in-1 boys pump and
  men's Sensitive out of wrong golds, Zegin's Deep 500 to Deep.
- b: deodorants (unisex and women). Nivea's article codes (printed by
  Montenegro, Viola, Zegin, Spar) settle which line a listing is:
  88670 = B&W Fresh roll-on, 82230 = Invisible Pure, 83490 = B&W Ultimate,
  85345/85346 = Pearl & Beauty Soft & Smooth (its own SKU, not classic
  Pearl & Beauty 83731/83735), 98522/98525 = Fresh Sensation, 80054 =
  Fresh Ocean roll-on, 82809 = Fresh Natural, 91765 = Derma Defend Extra
  Comfort, 91783 = Derma Restore. Split: Montenegro's MEN invisible fresh
  200 and Ramstore's Tropical Sunrise.
- c: men's deodorants, same approach (95663 Active Energy, 95670 Deep
  Beat, 98953 Derma Defend, 83215 Cool Kick spray, 83218 roll-on).
- d: face and body, picked from the dump's duplicate list: dm OCR copies
  (Q10 serums, Luminous 630), spelling pairs (Крем/Крема, Есеншал/Есеншл),
  Nivea Creme 30/150/250 ml, Soft 50/100/200. Split Vero's energy micellar
  toner out of the Rose micellar water.
Left: gift sets (seasonal, names alike, contents differ), Zegin's
code-only rows (one gold per code), dm's 159 ml copies of 150 ml sprays,
40 ml sticks, Vero's Q10 night cream inside the 65+ night cream gold.

Images (`ops/nivea/e_images_1.json`, `e_images_2.json`): contact sheets
for the 41 imageless golds sold at 4+ chains (sets left out). 28 added;
288 of 1,169 have one. Skipped where the photo can't show our variant:
Invisible Power vs Original roll-on, Pearl & Beauty classic vs Soft &
Smooth, B&W 200 ml (sheets showed 150), Derma Control 200, Men Fresh
roll-on, the Intimo gold (it mixes Mild/Natural/Sensitive listings: needs
a split), Russian-only dry shampoo, 2-in-1 shampoo, micellar for normal
skin, Men Energy Q10. Two sheets came back empty (Epic Night 150, Ultimate
Impact 150). Imageless at 3 chains (57) and fewer: not searched yet.

## 004 HiPP (HiPP, Germany), 17 chains

Page: site hipp.com, logo OK (SVG). Text enriched EN/MK/SQ (Pfaffenhofen,
1932, organic farming since the 1950s, the ranges sold here).

Products: 465 → 277 golds (426 → 252 released). Ops: `ops/004_hipp.json`
(merges by article code), `004b_hipp_names.json`, `004c_hipp_more.json`.
- HiPP prints a 4-5 digit article code on the jar, and Spar (trailing
  number), Viola ("HIPP 4710") and Zegin ("HIP.AL4710", "ROK HIP.HR5513")
  carry it. Grouping golds by shared code (`codes.py` in the scratchpad,
  worth turning into a tool) found 97 groups: Zegin's "ROK" (short-dated)
  and plain rows of one product each had a sizeless gold beside the other
  chains' one.
- Moves by code: Viola 6143 into veal-rice-carrot, Spar 6280 into
  carrot-corn-veal, Zegin HR5515 and Vero's "ноќна со гриз" into Semolina
  (5515, not banana-semolina 5512), Montenegro's veal-veg-potato out of
  Williams pear, Zegin 31361 (apple-banana-oats) out of 8508.
- Not merged although names look alike: Combiotik 1 vs 2, Pure vs
  Organik, codes 42534 (three different products under it), 84000
  (smoothie vs porridge), 90026 (sensitive vs blue wipes), 8043.

## 005 Pampers (Procter & Gamble), 16 chains

Page: site, logo (SVG) and EN/MK/SQ text OK; left as is.

Products: 183 → 95 golds (170 → 92 released). Ops: `ops/005_pampers.json`.
- Nappies are one product per line (Active Baby, Premium Care, Pants,
  Splashers, Harmony) + size number + count. Chains write the line in many
  ways: АБ/Актив/ГП/Giant Pack/Џамбо/JPM, ВП/VP/Value Pack = Premium Care,
  МБ/Mega Box, ГПП = Pants. Merged on line + size + count.
- Zegin "PAM.N/COUNT" rows: the count decides. Split out of wrong golds:
  Pants 3/62 JP, Premium Pants 5/34 VP, Pants 7/74 Mega Box.
- Moves: Zegin Pants 4/66 into Pants GP 4 66, dm "ГАЌИ БР.7 38" and Vero
  "ПЕНТС ЏП 7 38" into Pants 7 38, Spar "4 GPP 90" out of Mega Box 132.
- Wipes merged on line (Fresh Clean, Sensitive, Aqua/Harmonie, Water 99%)
  + sheets x packs; "2+1" packs are 3 packs.
- Left: Zegin's 5 "GRATIS PAMPERS PREMIUM VP" rows (no gold, gifts);
  Vero's pet-diaper rows noted on the brand.

HiPP images (`ops/004d_hipp_images.json`): 21 added from contact sheets of
the 31 imageless golds sold at 3+ chains, so 141 of 277 golds now have an
image. Skipped: blank sheets (fruit purée with oats and coconut, Hippis
Sport), and where the pack or recipe didn't clearly match (peach-pear 190g,
cereal-rice-fruit, semolina, veal-veg-potato, wipes with lid,
strawberry-raspberry-apple). Also skipped where the only match carried a
shop watermark (Violey).

Pampers images (`ops/005b_pampers_images.json`): 7 of the 11 imageless
golds sold at 2+ chains, now 58 of 95. Skipped where the line or count on
the pack didn't match or the pack was another market's (Middle East aloe
Jumbo boxes, Russian Pants).

## 006 Orbit (Mars / Wrigley), 17 chains

Page: site, logo and EN/MK/SQ text OK; left as is.

Products: 114 → 43 golds (91 → 38 released). Ops: `ops/006_orbit.json`.
- Every Orbit dragée pack is 14 g / 10 pellets at ~35-42 den, whatever the
  chain prints: KAM, Tinex and dm say "10/1", dm and Zegin say "30" (a
  carton count), Zurmarket "30/1". Merged per flavour on price + flavour.
- Bottles: 46 pellets = 64 g (~150 den); Refreshers bottles 30 = 67 g
  (~159 den); Refreshers small 7 pcs = 15.6 g (~40 den). Mints roll 28 g =
  KAM/Tinex/Zur "16/1" (~55 den). Professional candies: Ramstore's "77Г
  (70П)" shows the "70ГР" listings are the 70-piece 77 g tube.
- Gold sizes set by SQL (not in the ops file, no revert): 14 g on 6
  dragée golds that had none, 64 g on 4 bottles and 67 g on 2 Refreshers
  bottles that were stored as piece counts.
- Left: Amaro's "Пеперминт 60" (180 den), Viola's assortment rows,
  KAM's "Диња" and Zito's "МЕЛОН", dm's "24 ПАРЧИЊА" mints, Zito's
  "СТРОНГ МИНТ 14гр", Zegin's unspecified "BOTTLE REFRESHERS"; 11 Amaro,
  Zegin and dm listings without gold.

Orbit images (`ops/006b_orbit_images.json`): 6 added (21 of 43 now). Skipped:
Professional menthol (no matching tube) and raspberry-blackberry (only
pomegranate packs found).

## 007 Cedevita (Atlantic Grupa), 17 chains

Page: site, logo (SVG) and EN/MK/SQ text OK; left as is.

Products: 87 → 55 golds (79 → 54 released). Ops: `ops/007_cedevita.json`.
- Wrong merges moved out: Spar's "LIM.KAPINA" (lemon-blackberry) from
  lime-lemongrass water, Spar's "LIMON-KALI" (pomegranate) from
  lemon-blackberry water; Dim's and Zurmarket's "58.5 ХХЛ" candies into
  the XXL golds (Spar prints 58.5 g, dm and the others 60 g: one pack).
- Merged Zegin's sizeless "ROK"/"vitam.voda" rows, dm's OCR-garbled
  "ЗАОМЛ" (340 ml Go) rows, Montenegro's "ЗЕЛЕН ЛИМОН 200" (= lime).
- Left: 18 g vs 19.5 g candies (a new pack size, kept apart), Frikom's
  Cedevita ice-cream tubes (Montenegro), gift sets, Zegin's "ŠUMSKO
  OVOĆE" ROK row, dm's "АТЛАНТИК ЛИМОН 340МЛ" in lemongrass Go (OCR
  can't tell), 3 Zegin GRATIS rows without gold.

Images (`ops/007b_cedevita_images.json`): 1 (lemon-blackberry water); 34 of
55 now. Candy pouches 19.5 g and gift sets skipped (pack unclear).

## 008 Airwaves (Mars / Wrigley), 16 chains

Page: site and logo OK, no brand image; EN/MK/SQ text OK.

Products: 36 → 11 golds (all released, 6 with an image). Ops:
`ops/008_airwaves.json`, images `008b_airwaves_images.json` (menthol &
eucalyptus).
- Same packs as Orbit: dragées 14 g / 10 pellets ("10/1" at KAM and
  Tinex, "30/1" at Montenegro is the carton), bottles 46 pellets / 64 g.
  Merged per flavour (Extreme, Cassis = Црна Рибизла, Black Mint, Menthol
  & Eucalyptus, Air) and pack.
- Gold sizes set by SQL (no revert): 14 g on Black Mint and Air, which had
  none.
- Left: Zegin's bare "ROK AIRWAVES BOTTLE", Viola's "drazei +",
  Montenegro's bare "ДРАЖЕИ", Viola's "bottle x46" (flavour unknown).
  No image found for "Air" (variant unclear).

## 009 Colgate (Colgate-Palmolive), 18 chains

Page: site, logo and EN/MK/SQ text OK; left as is.

Products: 352 → 232 golds (321 → 219 released). Ops: `ops/009_colgate.json`.
- Mouthwash: Plax green, Multi Protection (blue, Cool Mint) 250/500 ml,
  charcoal, Max White; Zegin's and Viola's Latin rows merged in.
- Toothpaste moves: Viola's "Max fresh cool blue 75" out of Sparkle
  Diamonds, Montenegro's "МАКС ВАЈТ ПРПЛ" out of Advanced White Purple into
  Max White Purple Reveal, Spar's "MAKS VAJT 1" and Viola's "bye stains"
  out of plain Max White, Tinex's "АДВА ВАЈТ СОДА" into Advanced White
  Baking Soda, Ramstore's and Zurmarket's "Diamonds" out of Optic White,
  Zurmarket's "МАКС ВАЈТ ЈАГЛЕН" out of the paste+brush set.
- Max Fresh Cool Mint = Max Fresh Blue (75 and 125 ml); Max White One =
  Max White 1; "Coffee/Tea/Stains" one product (Bye Bye Stains kept
  apart).
- Brushes merged on line + pack (single, 1+1 = 2/1 = "2 ПАРЧИЊА", 3/1):
  Zig Zag, Extra Clean, 360 (black, medium, fresh protect, gold, optic),
  Max White, Max Fresh, Slim Soft, High Density, Ultra Soft, Gentle Clean,
  Smiles by age band, battery Batman/Barbie. Zegin's single "(2558) EXTRA
  CLEAN" split out of Premier Clean.
- Left (unclear from text): Max Expert / Expert White / Expert Pure,
  Optic vs Max White One Optic vs Crystal, Smiles 6+ vs 6-9 vs Big Kids,
  "Максфреш 100" (white?), Total Sensitivity vs Sensitivity & Gum,
  bare "360" brushes, sets.

Images (`ops/009b_colgate_images.json`): 11 of 25 imageless golds sold at
3+ chains. Skipped where the variant or pack couldn't be told from the name
(Max White and Multi mouthwashes, Maxfresh colour, sets, plain/360
toothbrushes, single vs 2-pack brushes, Sensation vs Advanced White).

## 010 Dove (Unilever), 18 chains

Page: site, logo and EN/MK/SQ text OK. Alias "Еко Јорк" deleted (it
belongs to York's cleaning cloth, Vero).

Products: 360 → 246 golds (317 → 224 released). Ops: `ops/010_dove.json`.
- Women's 150 ml sprays are three lines a chain sells side by side: plain
  Original, Advanced Care (АДВАНС/72h) and All Over Body (АОБ / "за цело
  тело"). AOB and Advanced listings moved out of plain Original; Original
  golds merged. Advanced Care flavours merged with Zegin's sizeless "72h"
  rows and dm's "АДВАНСД" rows; dm's "КОКОНАТ" moved out of Talco, Viola's
  "Kalinka" out of Men's Marine.
- Men+Care: Extra Fresh and Clean Comfort each exist plain and Advanced
  (Ramstore and Vero list both); listings sorted between the two.
  Tinex's "КЛИН КОМФОРТ" moved out of AOB Velour.
- Soaps: Spar's "100GR/90GR" bars merged into the 90 g golds (one bar,
  repacked); "Џентл Ексфолиатинг" = Exfoliating. Gold size set by SQL on
  Go Fresh Cucumber (90 g, no revert).
- Body: Ramstore's "МЛЕКО ЗА ТЕЛО ЕСЕНШЛ 400" moved out of Shea Butter 400.
- Left: Advanced vs plain Fresh/Invisible where chains don't say,
  Montenegro's "ДЕО ФРЕШ", Kipper's "Ж ФРЕШ КЕР", KAM's two-scent spray
  rows, Zegin's sizeless AOB/roll-on rows, "Normal" vs "Intensive" cream,
  sets, Kipper's sizeless shampoos.

Images (`ops/010b_dove_images.json`): 16 of 22 imageless golds sold at 3+
chains (84 → 100). Skipped: Advanced Care "Fresh", AOB Original, women's
Advanced Fresh stick, Men+Care Advanced Extra Fresh stick, Original 720 ml
gel, Dragon Fruit soap (only US multi-bar packs found).

## 011 Vitalia (incl. Go Nutri), 17 chains

Page: site, logo, EN/MK/SQ text OK (reviewed before; 244 of 272 had images).

Products: 272 → 231 golds (226 released, 206 with image). Ops:
`ops/011_vitalia.json`. Merged Spar's and Zegin's sizeless rows, Vero's
"(КРАТОК РОК)" short-dated copies and spelling twins. Vero sells protein
granola and a no-added-sugar coconut/almond/white chocolate granola side by
side: the latter renamed (0d0aeb24), Spar's plain "GRANOLA KOKOS BADEM" left
in it. Moved: Tinex's pumpkin seeds, Zito's plain granola 60 g, three
Vitalia cranberry rows out of a gold full of unbranded ones, Tinex's soy
Natural out of Vitamins, Tinex's "МУСЛИ ТРОПИКАЛ 750" out of chocolate
muesli 750.
- Left: dm's "БАР РЕД" vs "БАР РЕД ФРУТ" (dm lists both), zurmarket's
  plain oat flakes, Spar's vegan peanut/cocoa/chickpea spread, dm's
  probiotic quinoa porridge, Elements chips and Bronhovit/Sovita under their
  own brands.

## 012 Rexona (Unilever), 18 chains

Page: site, logo, EN/MK/SQ text OK.

Products: 215 → 117 golds (105 released, 51 with image). Ops:
`ops/012_rexona.json`.
- Several chains list a scent twice, plain and "АДВАНС" (Vero, Ramstore and
  dm: Aloe Vera; Ramstore, Montenegro and Zurmarket: Sexy; Montenegro,
  Zurmarket and Vero: Cobalt; Ramstore and Vero: Quantum, Clear vs
  Invisible Pure/Aqua). Those stay two products, and listings that name
  the line were sorted between them. Where no chain lists both, the
  spellings were merged into one.
- Zegin's and Spar's sizeless rows merged, Tinex's typos (СЕХУ, СХОМЕР,
  АДВЕНТЕ) too. Moved out: dm's and Montenegro's "АОБ ВАЈЛД РОУЗ" from
  Diamond Black, Vero's "БЕЛИ ЦВЕТОВИ" from Cotton, Viola's B&W stick from
  Cotton, Kipper's "ИНВИЗ. БВ" from Invisible Ice, KAM's generic men's spray.
- Left: chains that don't say which line (Kipper, Dim, Spar, Zito, Zurmarket's
  plain names beside Advanced ones), Vero's "МАКС ПРОТЕКШН КОБАЛТ" (in plain
  Cobalt), dm's "АДВАНС АКВА" in men's Marine, Spar's Sport Gold Defence,
  Zegin's second rows, Ramstore's "ЗА МАЖИ БЛЕК&ВАЈТ", women's "Clear Aqua"
  vs "Invisible Aqua" sticks, generic "ДЕО ЗА ЖЕНИ/МАЖИ" rows, sets.

Images (`ops/012b_rexona_images.json`): 8 of 12 imageless golds sold at 3+
chains (51 → 59). Skipped: Clear Pure (only small old photos), FIFA Ultra
Fresh (several FIFA designs), men's Fresh Active (Active Protection Fresh
or Active Fresh?), Advance Invisible B&W (men's or women's unclear).

## 013 Palmolive (Colgate-Palmolive), 18 chains

Page: site, logo, EN/MK/SQ text OK. Alias "AKVARIUM" deleted (Aquarium is
a liquid-soap scent, and the word brands aquarium accessories).

Products: 202 → 161 golds (154 released, 47 with image). Ops:
`ops/013_palmolive.json`.
- Merged dm's OCR twins ("151" = 1+1, "759МЛ" = 750, "31 ПАРЧИЊА" = 3+1),
  Spar's and Zegin's rows, Tinex's "2Х500" sets with the "500+500" sets,
  and orchid = black orchid, Naturals coconut = pure coconut, absolute
  relax = sunset relax at 250 ml (the 500 ml gold already held both).
- Moved: Tinex's olive milk gel out of Spar's "маслинки", Spar's "SMUT
  DILAJT MAKADA" into Macadamia, dm/Tinex honey-and-milk 500 ml refill into
  the Honey & Milk 500 ml gold; the gold they left now holds only Ramstore's
  Lavender & Bergamot refill and was renamed. KAM's "РЕФИЛ 1" went to the
  1 l refill.
- Split: dm's shaving cream Classic 100 ml out of Glycermil hand cream
  (new 077a3a0b).
- Left: the 2-in-1 shampoo gold (dm Hydra Balance, Spar peach, Vero/Zito
  pink in one), Spar's "VELNES BALANS" in Flower Field 250, Montenegro's
  "300+300" in the 300 ml refill, KAM's "КРЕМ МАК/БАДЕМ 500" in a shaving
  category, olive oil vs olive milk vs "маслинка" baths, sets.

Images (`ops/013b_palmolive_images.json`; the last one was applied on its
own after the download finished): 27 of 38 imageless golds sold at 3+
chains (47 → 74). Skipped: sets, Vitamin E 3+1 (only tiny photos), Honey &
Milk 500 ml liquid soap (pump or refill?), Nourishing 300 ml (no photos),
Coconut 500 ml bath, Revitalizing bath, Men 4-in-1 (which scent?).

## 014 Always (P&G), 18 chains

Page: site, logo, EN/MK/SQ text OK.

Products: 138 → 62 golds (60 released, 32 with image). Ops:
`ops/014_always.json`. Matched on line (Ultra, Platinum, Classic/"Тик"/
"ТХК"/Maxi, Sensitive, Secure Night), size (normal/super/night, "С1-С5",
"Големина") and count; Viola's and Zegin's P&G article codes (4998, 5070,
9906, 9821, 1052, 3932) tied their rows to the others.
- Moved: Ramstore's "ПЛАТИНУМ СУПЕР (7)" out of the 14-pad gold, dm's
  misread "ГОЛЕМИНА 4.20 ПАРЧИЊА" to Platinum Secure Night Quatro 20.
- Left: Zegin's Quatro and code-pair rows (9119/3845), Zegin's "ULTRA
  SECURE NIGHT DUO" 2469, Tinex's "УЛТРА НАЈТ 10/1", dm's Ultimate Night,
  Protection Duo 16 and Day & Night 22, Montenegro's "УЛТРА 12Х18", Viola's
  Night Plus 7, sets, Eurofarm's Discreet liners.

Images (`ops/014b_always_images.json`): 7 of 8 imageless golds sold at 3+
chains (32 → 39). Skipped Ultra Fresh Duo 18 (no "fresh" pack found).

## 015 Gillette (P&G)

Page: site, logo, EN/MK/SQ text OK. Aliases keep "МЕЧ"/"Мач" (chains'
spelling of Mach3).

Products: 142 → 108 golds (95 released, 13 with image). Ops:
`ops/015_gillette.json`. Merged shave gels and foams by line (Series
Conditioning / Revitalizing / Moisturizing / Cooling, Sensitive) and size,
Mach3 handle packs (+2, Start +3, Base +5), Mach3 cartridges 2/4/8 and
charcoal 4/8, SkinGuard 4, Gillette 2 hardcard singles, Clear Gel Arctic
Ice 70 ml. dm's "МЕЧ 3 ПАТРОНИ 4" moved to the plain 4-pack; the gold
left with Tinex's Mach3 Sensitive 4 renamed to Sensitive. Split Spar's
"200ML SENZ. KUL" out of Series Revitalizing 200 (new 2b0536c9, Sensitive
Cool 200 ml).
- Wrong brand, for a brand fix pass: Tinex's BIC Flex 5 (2c252f77), BIC
  Hybrid 5 (c81d4caf), BIC Hybrid 3 Sensitive (7046ceb9); Vero's Super Max
  Lady (12b2f53a); Vero's OneBlade 360 set with Dove gift (3faf12c8,
  Philips).
- Left: Kam's unbranded "НОЖИЊА ЗА БРИЧЕЊЕ" rows, Zegin's code-only
  Sensitive foams (4455, 7039), Mach3 + gel sets (metal box vs plain),
  Blue Plus Red 3+1 vs Blue3 Plus Red, Turbo razor with/without refills.

Images (`ops/015b_gillette_images.json`): 10 of 13 imageless golds sold at
3+ chains (13 → 23). Skipped Cooling foam 200, Mach3 Base +5 and Mach3
Start +3 (no photo of that pack).

## 016 Good Nature (Alkaloid)

Page: site, logo, EN/MK/SQ text OK. Aliases "HOLESTRI" and "Moringa"
deleted (product names, not the brand; no chain).

Products: 181 → 93 golds (86 released, 60 with image). Ops:
`ops/016_good_nature.json`. Tinex's "20/1" and dm's "20 КЕСИ" rows joined
their teas' 20xNg golds (herbal 20x1.5 g, camomile 20x1 g, fruit and
duplex 20x2 g, rosehip-hibiscus 20x2.5 g). Organic ("ОРГАНСКИ/ОРГАНИК")
herbals stay apart from the plain ones: Vero and Tinex list both. Mint
30 g without "филтер" is loose tea: Vero, Tinex and Ramstore list it beside
the 20x1.5 g bags, so it is its own gold (renamed Loose 30g). Forest fruit
30x1.8 g = 54 g, merged.
- Moved: Spar's organic mint to organic; Ramstore, Stokomak and Zegin plain
  mountain tea out of the organic gold; Tinex's green with mint out of
  plain green; Zito's rosehip-hibiscus out of plain rosehip.
- Uve Mix (9253789e) and Lakta Mix 150 g (97952d66) golds had no brand;
  set to Good Nature by SQL (not in the revert file), Uve Mix 30 g rows
  merged in.
- Left: "30Г" herbal rows without "филтер" (dim, Zurmarket, Montenegro;
  may be loose), Spar's 2x1.5 g camomile rows, Zito's Energy C 20 g,
  Vero's apple 40 g, Zegin's other-brand ("ALEA", sets) rows.
- `ops/016a_good_nature_mountain.json`: dm/Tinex/Viola plain mountain tea
  (50225260) merged into 44b70a58 (92 golds).

Images: none added. The 4 imageless golds at 3+ chains (loose mint 30 g,
rosehip 100 g, green 50 g, Energy+Imuno set) only found photos of the US
"Good Nature" tea brand or of other sets; goodnature.com.mk is the place to
look by hand.

## 017 Head & Shoulders (P&G)

Page: site, logo, EN/MK/SQ text OK. Alias "Манки Шолдерс" moved to the
Monkey Shoulder whisky brand by SQL (no Head & Shoulders row used it).

Products: 85 → 75 golds (72 released, 33 with image). Ops:
`ops/017_head_shoulders.json`. Already well matched; merged Zegin's
sizeless Classic Clean 2in1 330/625, Zito's second Classic 330, dm's second
Menthol Fresh 625, Spar's 2in1 Citrus 360, Derma X Pro Soothe 145 and
Hydration 220 conditioners, Thick & Strong 800, Kipper's Classic 400.
Kept apart where one chain lists both: plain vs 2in1 Citrus 360 (Spar,
Zurmarket), Menthol Fresh vs "УЗО" Menthol 400 (dim, Zurmarket). Split
Ramstore's "КАПЕТАН 800 МЛ" out of Classic Clean 800 (new ca135fc7); moved
Vero's Classic Clean 2in1 800 to the 2in1 gold.
- Left: Stokomak's "2во1 КЛАСИК 400" in plain Classic 400, Zito's "БАЛЗАМ
  ДЕРМА Х 145" (Soothe or Hydration?), the 220 ml Derma X Pro conditioner
  gold mixing Ramstore Soothe with unnamed Tinex/Zito rows, Spar's 7in1 and
  220 ml Derma rows, Zegin's "SOOTHE.BALM" under shampoo, Kam's "ЗА КОСА
  Х'Ш 800МЛ" in Menthol 800.

Images (`ops/017b_head_shoulders_images.json`): 6 of 7 imageless golds sold
at 3+ chains (33 → 39). Skipped the mixed 220 ml Derma X Pro conditioner.

### 015 Gillette: wrong-brand rows resolved

"ЖИЛЕТ" is also the plain word for a razor blade, so other makers' razors
were branded Gillette. `fix/015_gillette_foreign.json` (brand_fix_ops.py)
moved Tinex's 3 BIC rows to Bic, Vero's Super Max Lady to Super Max and
Vero's OneBlade 360 set to Philips; their 5 golds followed. In Bic
(`fix/015_bic.json`) the moved golds merged with Bic's own: Flex 5 Hybrid
cartridges 4 (1186053e), Flex 3 Hybrid Sensitive cartridges 4 (b5fd6041,
with Spar's second row), Flex 3 Hybrid cartridges 4 (93270c5d), and Bic's
four Flex 5 razor 3-pack golds into b43d52dd. Renames in
`fix/015_supermax.json`, `fix/015_philips.json`; silver names rebuilt by id.
`brand_rules.py` gets Gillette -> Bic / Super Max / Philips rules
(reapply dry run: 0 other rows move).

## 018 Veet (Reckitt)

Page: site (Reckitt's Veet page), logo, EN/MK/SQ text OK. Aliases
VIT/Вит/VET/Вет only brand Veet rows (all depilation).

Products: 64 → 44 golds (44 released, 18 with image). Ops:
`ops/018_veet.json`. Creams: "цветен" (floral), "розе" and Tinex's "нормална
кожа" are one 100 ml cream (normal skin, lotus & jasmine; Zegin spells it
"(CVETEN) LOTUS MLEKO I JASMIN"); Spar's and Vero's "PLAVA/ПЛАВА" 100 ml
moved to Sensitive (dim's "СЕНЗИТИВ ПЛАВ"), Eurofarm's blue aloe merged in.
Strips merged by body part and count: body 20 and 40, Minima legs 16,
bikini & underarm 16, Minima face 16, face 20 and 32; men's intimate kit
100+50 ml; Beauty Styler.
- Left: Zegin's /8 and /10 packs, Montenegro's "30 ГР" wax rows, Kipper's
  plain cream 100, dm's plain 400 ml pump, Spar's "GOLEMI 20/1 ROZEVI" in
  Sensitive strips, Montenegro's "НАТУРАЛ" 100 ml cream.

Images (`ops/018b_veet_images.json`): 1 of 2 imageless golds sold at 3+
chains (18 → 19): Sensitive 400 ml pump. Skipped strips "со билки" (no
matching pack).

## 019 Hansaplast (Beiersdorf)

Page: site, logo, EN/MK/SQ text OK. "Ханзапласт" is also the plain
Macedonian word for a sticking plaster, so chains filed other makers'
plasters under it. User decisions (2026-12-10): new brands for the
plaster lines, unbranded for a bare "ХАНЗАПЛАСТ" with a count.

Result: 36 → 12 golds, all real Hansaplast (Viola, Zegin). Ops:
- `fix/019_hansaplast_lines.json`: Doctor's rows (5) to Докторс; dm's and
  Spar's "ХЕПИ ФЛАСТ"/"HEPI" plasters (11) to the new brand Хепи Фласт /
  Hepi Flast (5c48ca95, no site or maker known; not the Хепи wet wipes);
  Пеликан/Сантавик (5) to a new brand, then `fix/019b_pelikan_to_doctors.json`
  merged it into Докторс, because Zegin sells "DOCTOR S PELIKAN hanzaplast
  x10". Aliases "ХЕПИ ФЛАСТ"/"Хепи Фласт" removed from Hansaplast.
- `ops/019_hansaplast.json`: Vero's "20пар" split out of Hansaplast
  Universal 20; then `brand_rules.py` (Hansaplast -> Doctor's / Hepi Flast,
  and a None rule for a bare "ХАНЗАПЛАСТ"/"БАНТ"/"ТП110"/"АП-110" with a
  count) moved 13 rows to no brand, 8 golds followed (unbranded now).
- `fix/019c_doctors.json`, `fix/019d_hepi_flast.json`: merges (Pelikan 10
  with Zegin's and Montenegro's Santavik, Flesh Color 25, Economic 6x25;
  Hepi 7413 10-pack, kids 7407, strips 7406) and brand-first renames.
  Silver names: the leading "ХАНЗАПЛАСТ" swapped for the new brand by SQL
  (rebuild_silver_names made them worse).
- Brand notes' old "REVIEW: not Hansaplast, left: dm ХЕПИ..." cleared.

Images: none; no Hansaplast gold is sold at 3+ chains (the one with an
image was the plain "10ком" product, now unbranded).

## 020 Čokolino (Podravka)

Page: site (podravka.com), logo, EN/MK/SQ text OK.

Products: 30 → 16 golds (16 released, 7 → 11 with image). Ops:
`ops/020_cokolino.json`. Chains file Čokolino under baby food or cereal,
so the same pack sat twice: merged plain 200/500 g, hazelnut 200/500 g
(Zegin's "ROK" short-dated rows too), gluten-free 200 g, Dark 350 g,
Protein 330 and 350 g. Tinex's "ЛЕШНИК ... 500ГР" moved from plain 500 to
hazelnut 500. Linked Zegin's Fit 350 and Protein Power Whey 330 (no gold).
Kept apart: 330 g boxes vs 350 g pouches (Spar and Vero list both), Fit
330/350/400, the 500+20 and 500+100 bonus packs, Baby 210 g, Lino 1 kg.

Images (`ops/020b_cokolino_images.json`): Protein and Dark, box for 330 g,
pouch for 350 g. Skipped 500+100 g (no bonus-pack photo).

## 021 Garnier

Page: logo and EN/MK/SQ text OK. Website was garnierusa.com, now
garnier.com (`ops/021e_garnier_site.json`).

Products: 348 → 240 golds. Ops `ops/021*_garnier_*.json`:
- Hair colour (021, 021a): every listing keyed by line (Color Naturals or
  Olia) and shade, 2.10 = 2.1, 7.40 = 7.4, Zegin's 10/1 = 10.1. Each shade
  merged into one gold with a uniform name, "ГАРНИЕ Колор Натуралс Боја За
  Коса 5.52" / "Garnier Color Naturals Hair Colour 5.52" (Olia: "… Олиа …").
  Four rows moved to their own shade: Tinex "10" off 1.0, Spar "8" off 8.1,
  and two from a mixed 7 / 7N gold. Ramstore's Olia kits sat under hair
  care and styling; merged into their shades too.
- Hair care and deodorants (021b): Botanic Therapy conditioners, masks and
  leave-in by ingredient and size; Zegin's unsized rows joined where only
  one size exists. Magnesium sprays split men / women, Hyaluronic and Action
  Control Thermic by spray vs roll-on.
- Face (021c), cleansing, shampoo, BB (021d): vitamin C serum, night serum,
  day cream, sorbets, eye cream, serum-cream SPF25, aloe serum and night gel,
  sheet masks by colour (dm's blue Hydra Bomb moved off vitamin C), micellar
  waters by variant, Botanic shampoos by ingredient and size, Miracle Skin
  Perfector BB light/medium, tinted fluids.
- 021g: Ramstore's men's magnesium roll-on moved to the men's gold.

Left alone (unsure): aloe jelly day creams (gel vs cream for dry/sensitive
skin, chains mix the wording), "sensitive" vs "dry and sensitive" micellar
waters, the 700 ml micellar waters, Clinic deos where chains don't say men or
women, Zegin's unsized Vitamin C + Milky / Invisible pimple patch, Viola's
50 ml tinted fluids vs dm's 40 ml.

Images (`ops/021f_garnier_images.json`): 26 of the 38 imageless golds sold
at 3+ chains. Skipped: no exact shade found (5.52, 4.15 CN, 7.40, 7.3),
other-market packs only, and products whose chains mix variants (Clinic,
blue Hydra Bomb, vitamin C SPF50 fluid, the vitamin C set).

## 022-023 Violeta, Double Care, Veš

Page: Violeta site, logo and text OK. Its line brands Дабл Кер / Double Care
(doublecare.violeta.com) and Веш / Veš (vesh.violeta.com) already existed
with Violeta as maker.

Brands (`fix/022_violeta_lines.json`, rules in `brand_rules.py`):
- 89 Violeta rows to Double Care: every diaper and pants row naming Double
  Care (ДК, DK, DC, "2kaDK", Дабал Кер), Air Dry (Ер Драј, Ердрај, AYR
  DRY, DL AIR), or only a diaper size and count (Viola's "peleni br.3
  x66", Tinex's "ПЕЛЕНИ 4 7-18КГ 60/1"), plus Zegin's DK detergent and
  softener. Names re-prefixed by SQL (the rebuild dropped the weight class).
  Left with Violeta: Premium Cotton and Medium diapers (unclear line).
- 4 Tinex laundry-capsule rows to Veš (they sat in Veš golds).
- Viola's Watercare wipes back from Double Care to Violeta
  (`fix/022b_watercare_back.json`).

Products: Violeta 334 → 207, Double Care 71 → 34. Ops `ops/022*`, `023*`:
- Diapers merged by size, weight class and count (Air Dry, Maxi, Premium
  Air Dry, pants), uniform names "ДАБЛ КЕР Ер Драј Пелени 4 7-18кг 60ком".
  Eurofarm's 3-6/76 and 9-20/56 rows moved out of Premium Air Dry 3 / 5;
  Spar's pants 6 out of Premium Cotton 6.
- Wipes by line, count and pack (single, duo, trio, 2+1), napkins by colour,
  tissues by scent, toilet paper, kitchen towels, pads (Air Fit and Cotton
  by type and count; Spar's "SENZITIV ... KOTON" pads filed as liners
  merged into Cotton), softeners (1.7 = 1.71 l, 1.6 = 1.61 l, Рај =
  Парадајс), detergents, floor cleaners.
- Montenegro's "2ВО1 РЕПАИР 2.7Л" split off Blushing Bloom 2.7 l.

Left alone: Zegin's unsized diaper rows (4 Giant Pack, Junior 16+,
Premium 1 Newborn), "Лагун" vs "Плав" softeners, Ocean Spa vs blue floor
cleaner, the glass wiper gold (holds other brands' wipers), Vero's
"ЕР ФИТ НОРМАЛ 21".

Open question for the owner: Violeta's baby wipes (Watercare, chamomile,
almond) and wet toilet paper now come in Double Care packs, but chains name
them Violeta, so they stay under Violeta for now. "Тета Виолета" (home care)
and "Вио" (dishwashing) aren't brands yet.

Images (`ops/023c_violeta_images.json`): 18 of the 32 imageless golds sold
at 3+ chains.

## 024 Airwaves (Mars)

Page: site, logo, EN/MK/SQ text OK. 14 → 12 golds (`ops/024_airwaves.json`):
cassis bottle and cassis dragée duplicates merged; KAM's "КАСИК" (cassis)
linked to the cassis dragées. The one-listing brand "Ервејс Екстрим /
Airwaves Xtreme" merged into Airwaves (`fix/024_airwaves_xtreme.json`) and
Amaro's Extreme bottle linked. Flavourless rows (`ops/024a_airwaves_plain.json`): Montenegro's "ЕРВЕЈВС
ДРАЖЕИ" carries barcode 50173167, whose Open Food Facts photo is the
Menthol & Eucalyptus pack; Ramstore's "ЕИРВЕЈС ДРАЖЕИ" is the one flavour
Ramstore doesn't otherwise list, so both joined Menthol & Eucalyptus.
Zegin's "ROK AIRWAVES BOTTLE" pairs with its "BOTTLE BLACKCURRANT" (every
other ROK row names its regular twin), so it joined the cassis bottle.
Left alone: Viola's "drazei +" and "mastiki bottle x46" (Viola lists one of
each, nothing tells the flavour). 10 golds.

## 025 Podravka (Dolcela, Fini-Mini, Talianetta, Eva)

Page: maker site podravkagrupa.com, logo, image and EN/MK/SQ text OK.

Lines (`fix/025_podravka_lines.json`, rules in `brand_rules.py`): chains
name the maker, not the line, so 72 Podravka rows went to Podravka's own
line brands, whose golds already held the same products:
- 56 to Dolcela: pudding, whipped cream, vanilla sugar, baking powder,
  gelatin, cake glaze, protein pudding/shake.
- 6 to Fini-Mini (noodles, instant soups), 8 to Talianetta (pasta in
  sauce 160 g, noodles in mushroom sauce 140 g), 2 to Eva (tuna, sardines).
- Left with Podravka: strawberry-vanilla tea, Bolognese/basil sauces 410 g,
  Karamelino, Rižolino, Baby semolina.
Name prefixes swapped by SQL. `brand_fix_ops.py` has no `--dry-run`: the
"dry run" applied (the moves were the reviewed ones).

Products: Podravka 247 → 176; Dolcela 81 → ~60 (`ops/025*`). Pudding and
whipped cream merged by pack (single, 3-pack, 4-pack/3+1: "3ПАР", "3/1",
"3 ПАК" are 3-packs, not singles); vanilla sugar 6x8 (5+1 = 6/1 = 6ПАК);
gelatin 3x10 (Ramstore's "10Г 3 ПАРЧИЊА", Montenegro's beef gelatin);
short-dated twins of soups, cubes, ketchups, teas; 410 ml = 410 g sauces;
tube mustards 100 g; lentils, chickpeas, peeled tomatoes. Tinex's red beans
and Swiss chicken soup moved out of wrong golds; Zur's "ЗЕЛЕН ЧАЈ ЛИМОН
30Г" split off Urosal Uvin tea.

Left alone: pudding 36 vs 37 g and 43 vs 45 g, chocolate whipped cream 60 vs
65 g, Mesen vs Svinski narezok (Spar sells both), pineapple light 825 vs
850 g, ketchup 500 g vs Montenegro's 500 ml, sizeless rows (Vero's ketchup
1 kg, noodles 75 g, Zito's Swiss soup), chicken vs hen cubes (chains sell
both), Eva's own tuna duplicates (Eva gets its own pass).

Images: 4 (Dolcela cocoa, chocolate powder, cooking chocolate; cream of 9
vegetables soup) of 11 imageless golds at 3+ chains.

## 026 Oral-B (P&G)

Page: oralb.com, logo, image and EN/MK/SQ text OK. 191 → 142 golds
(`ops/026_oral_b.json`); most of the rest are single-chain SKUs (Zegin's
and Viola's coded rows, dm's OCR names, gift sets) with nothing to merge.
- Toothpaste: kids 0-6 50 ml, Calm Sensitive, Pro-Expert Sensitive,
  Pro-Expert Original (Eurofarm's Complete Protect&Clean moved out to
  Protect&Clean).
- Floss: Essential 50 m, Satin 25 m. Mouthwash Protect 250 ml.
- Manual brushes: Classic 40, Indicator 123, Delicate White 1+1, Complete 5
  Way 1+1, Pro 40 Medium 1+1, Pro-Expert All-in-One 1+1, Pro-Expert
  Clinical 2, 3D White Fresh 1+1, Ultrathin 1+1, Bamboo, Stages Star Wars,
  Junior Galaxy.
- Refills by line and count (Cross Action 2/4, Black 2/4, 3D White 4,
  Frozen 2).
- Electric: Vitality Pro blue (Viola's row moved out of the black TC gold),
  Vitality Pro lilac (Ramstore's "ЕЛ.ЧЕТКА ПРО ВИОЛЕТОВА" was filed as a
  hair brush; category fixed), Spiderman D100, Frozen D100, Pro 1 black
  (dm's OCR "ПРОТ" = "ПРО1").
Left alone: colour-unspecified Vitality Pro and Spiderman/Frozen kids sets
(D100 vs Pro vs gift box can't be told apart), Zito's "ВИТАЛИТИ КРОС"
beside Spar's "VITALITI KARS", Spar's "GUM&ENAM GV", 3D White fresh 75 ml
vs Vitalizing Fresh, refills without a count, Zegin's GRATIS refills
(gifts, unpriced).

Images (`ops/026b_oral_b_images.json`): 6 of 14 imageless golds at 3+
chains (refills, bamboo brush, 3D White Arctic Fresh 125 ml).

## 027 Nescafé, Dolce Gusto (Nestlé)

Page: nescafe.com and dolce-gusto.com, logos, text OK.

Line split (`fix/027_nescafe_dolce_gusto.json`, rule in `brand_rules.py`):
70 Nescafé rows that are Dolce Gusto capsules ("ДОЛЧЕ ГУСТО", "Д.ГУСТО",
"ДГ", "КАПСУЛИ", "16 КАП", Cortado) moved to the Dolce Gusto brand, which
already held the same boxes. Names re-prefixed by SQL.

Products: Nescafé 200 → 130, Dolce Gusto 26 + 47 moved → 42
(`ops/027*`). Capsule boxes merged by variant and count: a 16-capsule box
listed by count, "16x6.3г" or its weight (Cortado 100.8 g, Kit Kat 256 g,
Flat White 187 g) is one product; 30-capsule boxes are Vero's "Мега" and
Spar's "30". Nescafé: Gold 190 g vs Gold Crema 190 g untangled (Tinex and
Zur rows swapped between them, Ramstore/Vero Crema merged), Spar's "GOLD
KREM 95" to Gold Crema 95, Sensazione 95 duplicates, Gold 2 g sticks (Spar's
plain "NESKAFE 2GR" split off, may be Classic), 2-in-1 and 3-in-1 bags and
boxes by count, Zegin's ROK (short-dated) twins, Barista cans = Ramstore's
"Експрес Бариста".

Left alone: Barista 112/120 g and Lungo Forte 112 g boxes (weights don't say
the count), latte macchiato 183.2 vs 194.4 g, sachet weights 15/15.5/16/16.5/
17/17.5 g (Nestlé changed the recipe; chains list old and new), classic
tin vs jar 200 g, gift sets, Vero's "СЕТ ОЛЕ 3Х160ГР".

Images: 17 of 26 imageless golds at 3+ chains (6 Dolce Gusto, 11 Nescafé).

## 028 Nutrino (Fabrika dečje hrane, Serbia), 13 chains

Page: nutrinofood.com, logo, text OK. Aliases "LAB"/"LAB ROT" checked: every
row under the brand is baby food, so they brand nothing else.

Products: 164 → 130 (`ops/028_nutrino.json`). Spar's and Viola's own
article numbers (1100xxx) tie listings across chains. Merged: Lab pouches
by line (Strong / Plenty Energy Boost, Matcha, Power (Up) Mix, Take It
Easy, Very Berry, Cocoa Mix, Fitness, Pina Famosa, Go Mango, Junior mixes),
Zegin's ROK (short-dated) and Latin-named twins, the 2+1 Lab sets, apple /
apple-pear / apple-peach / apple-plum juices, the meat purée 190 g. Moved:
Spar's 1100273 (apple-pear-banana-cereal pouch, was in the pear-peach one),
Viola's 1100839 (matcha) and the Power / Plenty rows out of Strong Energy
Boost, Ramstore's mango-maracuja row out of mango-papaya; Zur's
"ЈАБОЛКО+ПРАСКА+МАЛИНА" product renamed to what it is.

Left alone: 180 g vs 200 g Lab pouches (Nutrino sold both), 125 g vs 190 g
jars, Viola's two codes per Lab Junior flavour where the names differ.

Images: 5 of 16 imageless golds at 3+ chains. Jars skipped (125 g and 190 g
look alike), organic pouches only had zegin-watermarked photos.

## 029 Pantene (P&G), 13 chains

Page: pantene.com, logo, text OK. Aliases fine (AKVALAJT is Aqua Light).

Products: 150 → 124 (`ops/029_pantene.json`). Moved: dm's Defined Curls
shampoo 400 out of Smooth & Sleek into Curls; Tinex's and Zito's "АКВА
ЛАЈТ 400" out of Curls into Aqua Light 400; Zito's Smooth & Silk 800 out
of Moisture 800. Split: dm's "РЕГЕНЕРАТОР ЛАВ 220" (Love line) out of Aqua
Light 220. Merged: dm's OCR twins (Moisture, Repair & Protect, coconut
oil), Repair & Protect shampoos 300/400 and conditioners 220/230/275,
Hydra Glow / Miracles Hydra by size, Moisture mask 300, Moisture 800,
Smooth & Sleek 500 and mask 300, Molecular = Bond Repair (dm's name) for
the mask and the 90 ml treatment, the R&P shampoo + 3MM sets, R&P ampoules.

Left alone: 3MM vs plain conditioner at 220 ml (Vero and Zito list both),
Infinite Lengths 200/220, Spar's 360 ml sets, Zurmarket's "РИПЕР КЕР 360",
SOS spray 150 (Ramstore vs Vero, not sure it's one product), Kipper's
variantless "ШАМПОН 625мл", Vero's "ШАМПОН ПАНТЕН ЗА БЕБЕ" (see brand note).

Images: 10 of 27 imageless golds at 3+ chains (masks, oils, sprays,
ampoules, serum, 800 ml pumps). Tubes and bottles skipped where one design
comes in several sizes.

## 030 Lacalut (Dr. Theiss), 13 chains

Page: lacalut.com, logo, text OK.

Products: 140 → 104 (`ops/030_lacalut.json`). Moved: Tinex's kids 4-8
paste out of the Teens 8+ product (now named Teens 8+), Zegin's "ACTIVE
med.zab." (a paste) out of the Activ toothbrush, dm's White & Repair out
of White. Merged: Activ 75 ml, Herbal, Sensitive, White & Repair and Gum
Protect pastes across chains; Activ "75 ml + 33%" = "100 ml 33% gratis"
(and Vero's Activ 100 ml); Activ + free lip balm/Labello; Activ duo 2x75;
kids Baby 0-4, Kids 4-8, Premium 2-6, Junior 6+/6-9; toothbrushes (White,
Sensitive, Flora, kids 0-4 and 4+); interdental XXS and dm's 3 mm OCR
twin; White mouthwash 300; Fix cream Mint / Neutral (Zegin = Viola 40 g).

Left alone: Zegin's sizeless paste listings (Multi-Effect, White & Repair
...) and "SENSITIVE GENTLE" in the Sensitive brush, Spar's variantless
mouthwash 300 ml in Sensitive, dm's Baby 0-2 55 ml (new range), Multi
Effect + vitamins.

Images: 9 of 11 imageless golds at 3+ chains (promo packs skipped).

## 031 Kinder (Ferrero), 13 chains

Page: Ferrero's Kinder page, logo, text OK. The old note (socks, Ramstore
tomatoes) was stale: only Stokomak's "ДОМАТИ КИНДЕР /КГР" was left; it is
unbranded now with a `brand_rules.py` rule (Kinder + домат -> none), note
cleared.

Products: 166 → 102 (`ops/031_kinder.json`). Moved: Kipper's and Zito's
Joy rows out of Surprise 20 g into Joy, Tinex's Surprise into Surprise,
Dim's and Zurmarket's "БУЕНО БЕЛО 39Г" out of Délice into Bueno White 39 g.
Merged: Joy 20 g (incl. sizeless Zegin/Vero T72 and ROK), Surprise 20 g
(sizeless ones too), Princess 20 g, Délice 39 g, Bueno 43/44 g, Bueno T5
107.5 g, Bueno White T5 97.5 g (Tinex "ВАЈТ", Vero's plain 97.5 g), Bueno
White 39/40 g, Bueno Eggs 80 g, short-dated twins, Cards 2-pack 25/25.6 g,
Cards 128 g, Happy Hippo 103/103.5 g, Pingui 30/30.5 g, Milk Slice 28 g,
Chocofresh 41/41.6 g, Country 23/23.3/23.5 g, Happy Moments 231 g and 184 g,
Maxi eggs 100 g (Easter/Smurf editions), Kinder Chocolate T12 150 g, the
New Year and Halloween 150 g packs each into one, holiday figures 35 g.
Bueno ice cream by kind: chains give a cone as 62 g or 90 ml and a 4-pack
as 248 g, 245 or 360 ml, so classic/white single and 4-pack are one product
each; Kinder Chocolate ice cream 4-pack 220 ml / 4x55 / 152 g.

Left alone: Easter/New Year/Halloween 150 g packs kept apart from the
plain T12 (different wrappers), Pingui 29 and 31 g, Milk Slice 29.3/30 g,
Happy Hippo 105 g, Bueno white 43 g (Vero, Tinex "летен вкус"), sizeless
"БУЕНО" (Amaro, KAM, Zurmarket's eggs), Zegin/KAM/Stokomak "egg with toy"
rows marked other brand, Mini Friends variants, advent calendars.

Images: 11 of 18 imageless golds at 3+ chains; seasonal packs skipped.

## 032 Elseve (L'Oréal), 13 chains

Page: logo, text OK. Website is L'Oréal USA's Elvive page (a hair-colour
path); left, worth replacing with the EU Elseve page. Aliases "Лореал
Екселенс" (hair colour) and "Лореал Ревиталиф" (skin care) deleted: other
L'Oréal lines, nothing branded by them yet. Spar's and others' "LOREAL ..."
rows are all Elseve lines.

Products: 139 → 74 (`ops/032_elseve.json`). Hyaluron **Plump** and
Hyaluron **Pure** were mixed: Ramstore, Vero and Tinex write Pure as
"Пламп Хијалурон Пјур", Montenegro writes Plump as "СЛИВА"; rows sorted by
the Pure/Plump word into shampoo 250/400, conditioner 200, serum 102
(Dim's and Zurmarket's bare "ХИЈАЛУРОН 400", beside their own Pure row, go
to Plump). Moved: Tinex's Arginine mask out of Total Repair 5, Viola's
"maska glycolic" out of Arginine, Tinex's "ЗА ЈАКА КОСА 250" (Arginine
Resist) out of Color Vive, dm's Dream Long cream to the hair milk / No
Haircut Cream. Merged by line and size: Color Vive, Dream Long, Total
Repair 5, Collagen Lifter, Glycolic Gloss (Viola's "rince-off" = the
treatment), Arginine, Growth Booster, Full Resist; dm OCR twins; sizeless
Zegin rows only where the product is plain.

Names: stray "Лореал"/"L'oreal" after the brand removed from 17 golds.
Across every brand reviewed so far, names now start with the brand in
capitals in both languages (159 English prefixes upper-cased, 66 renamed:
Go Nutri -> "ВИТАЛИЈА Го Нутри", Bebivita -> "ХИП Бебивита", Zik Zak ->
"ПОДРАВКА Зик Зак", "ВЕЕТ" -> "ВИТ", missing brands added).

Images: 8 of 10 imageless golds at 3+ chains.

## 033 Persil (Henkel), 13 chains

Page: logo and text OK. Website was persil.com/uk, which is Unilever's
Persil (UK and Ireland only); set to Henkel's persil.de.

Products: 140 → 113 (`ops/033_persil.json`). Merged by line, form and
size/count: Regular gel 2.97 l (Spar's), 2.47 l, Sensitive powder 1.35 kg,
gel 1.485 l, discs Expert 11/22/26, Universal 13 (Tinex "13 ВЛ", dm,
Montenegro's "Регулар 13"), Color 13/26, Universal 40/42, Color 60, Power
caps 60, FBS 5.4 kg / 1.35 kg, Regular 7.2 kg, the Color capsules + Perwoll
set. dm's OCR "КОЛОР 1,981" moved to Color gel 1.98 l; Zurmarket's Color gel
+ K2r set merged into Ramstore's same set.
Left apart: Montenegro's "Лаванда Колор 0.900" vs Vero's Lavender 900 ml
already one product; Kipper/Zito "Розе"/"Роуз" powders by size.

Images: 3 of 23 imageless (Universal discs 13/40/100, pack count readable).
The rest skipped: one pack design across sizes and many country variants,
so a photo can't be matched to the size.

## 034 Fructal, 13 chains

Page: site, logo and text OK. Old note on Zurmarket's demerara sugar left
(no such row under Fructal now).

Products: 114 → 91 (`ops/034_fructal.json`).
- 100% orange 1 l: chains list a **Prizma** pack and a plain one side by
  side (Spar, Vero, Ramstore, Montenegro), so the rows were sorted by the
  word: Prizma into c5476ce0, the rest into f3412eed.
- **Двојно Ц** (orange) vs **Двојно Ц АЦЕ**: Ramstore and Spar list both, so
  Montenegro's ACE 1 l and Spar's plain 1 l swapped products; Zito's
  "ДВОЈНИ Ц СЛИМ" moved to Double C Slim, Vero's Slim merged there.
- KAM's "ПИЈАЛОК ФРУКТАЛ КОКТЕЛ 1 ЛИТ" split out of Klasik cherry-apple.
- Merged: Klasik blueberry-grape, cherry-apple, peach, raspberry, carrot-
  orange(-lemon) cocktail; Slim cherry and orange; Prizma blackcurrant and
  pineapple; Double C 0.2 l, ACE cans, cherry+apple Slim set,
  blueberry+cocktail set, iced tea 10x200 ml; Ramstore's beetroot twin;
  Vero's short-dated celery.
- Names: "Наоми" -> "Натура" (beetroot), "First" -> "Frst".

Images: 11 of 26 imageless golds at 3+ chains (Prizma = Superior packs).
Skipped: instant drinks (no Fructal photo found), Slim, sets, 0.2 l 50%
orange, Superior multivitamin 25% (only 100% packs found), Mangonada.

## 035 EveryDay (Megadis), 13 chains

Page: site, logo and text OK. The old note's batteries and doughnuts are no
longer under the brand; note cleared.

Products: 116 → 66 (`ops/035_everyday.json`, names `035b`). Zegin's and
Viola's article codes match the chains' (0613 Normal Fresh, 0614 Super
Fresh, 0615 Maxi Night Fresh, 0634/0635/0636 Hyperdry Normal/Super/Maxi
Night Active, 0637/0638/0639 Sensitive, 0865 Extra Long, 0024 Extra Dry 60,
0025 All Cotton 60), so the code rows were merged into those products;
18xx codes are 10-packs (1836 → Maxi Night Active 10, Viola's "06364" →
the 18-pack). Also merged: Giga packs 30 (Zegin's "Hyperdry Giga" =
Active), Regular 20, Fresh Normal 30, Sensitive Maxi Night 10, the wipes and
Super+Regular sets, dm's twins. Montenegro's "МАКСИНАЈТ 10/1 АКТИВ" moved
from Fresh to Active. Left: the Ultra Plus 10-packs (Ramstore/Vero names
don't say which is which), Viola's newer 180xx HD codes, Zurmarket's
"ФРЕШ НОРМАЛ 40+20". Latin and brandless names rewritten brand-first.

Images: 7 of 11 imageless golds at 3+ chains (Giga 30s, Sensitive).

## 036 Perfex (Ficosota), 13 chains

Page: site, logo and text OK.

Products: 104 → 76 (`ops/036_perfex.json`).
- 8+2 toilet paper: Montenegro, Zito and Spar each list a **Бела**
  (white) and a **Де Лукс** chamomile/peach pack side by side, so they were
  split that way (Spar's plain "8+2 3sl KAMILICA/PRASKA" and Zurmarket's
  "... БЕЛА" to Бела; "DELUKS", "ДЕ ЛУКС", Ramstore's to De Luxe).
- Montenegro's "СОФТ АЛОЕ 16/1" split out of Soft & Light Pure White 16;
  Montenegro's "СОФТ ПУРЕ БЕЛА 16/1" merged in.
- Napkins: one- and two-ply 33x33 100 were mixed; Zito's two-ply moved to
  the two-ply product, the rest merged into one-ply.
- Merged by line and count: chamomile/peach 10, 3-ply 10 Komfort, Komfort
  Natural 10, Comfort Line 16, Cotton Neven 10, Pure White 10, Baby powder
  10, kitchen rolls 50/75/100 m, Mega XXL 2, Professional, Deluxe kitchen
  roll, sponges, sponge cloths, Spar's renamed red 4-pack.
- Left: Montenegro's "Ф457 РЕ-ОР" cloths (another brand, beside Spar's
  Perfex cloths), Spar's Mega 2/1 and yellow 2/1 kitchen rolls.

Images: 6 of 11 imageless golds at 3+ chains.

## 037 Plazma (Bambi), 13 chains

Page: Bambi's Plazma page, logo and text OK.

Products: 94 → 69 (`ops/037_plazma.json`). Tinex's "МЕЛЕНА 800" moved
from whole to ground 800 g; Vero's "3+1 (450ГР)" set moved from the 450 g
biscuit to the 3x150+150 set. Merged: Tinex's bare "КОЦКА 130" and
"СТИКСИ"-less twins, Zurmarket's Stiksi rows, Vero's short-dated copies,
cranberry-almond winter 150 g (Zito's "јаболка и брусница" too), cheese
and olive 140 g, mini mini chocolate 170 g (three wordings), mini mini
strawberry-choco 170 g, the 4+1 mini mini and 3+1 biscuit sets, the frigo
2x300 g sets, waffle rolls with no size into the 98 g ones.
Left: the 2x300 g ground sets with different gifts (tin box, cup,
container), Montenegro's 130 g rolls (other size), Ramstore's "БАКЛАВА СО
ОРЕВИ 60Г" (no Plazma word; probably not Bambi, left for a brand pass).
Names: the maker word "Бамби"/"Bambi" dropped after the brand.

Images: 7 of 13 imageless golds at 3+ chains (sets skipped).

## 038 Lenor (P&G), 13 chains

Page: logo and text OK; website is the UK site (left).

Products: 87 → 65 (`ops/038_lenor.json`). Sizes follow the wash count
(21 ml a wash: 1155 = 55, 1239 = 59, 1491 = 71, 1827 = 87), so the
chains' "1497 мл" and "1872 мл" are typos of 1491 and 1827 (same wash
counts) and were merged into those; Zito's Gold 1.115 l into 1.155 l,
dm's OCR "т2З9МЛ" into Floral 1.239 l. Lavender = Lavender & Camomile
(merged by size). Also merged: Spring 2.65 l twins, Ocean Breeze
1.15/1.155 l, Montenegro's Sensitive and Ocean twins, Fresh Meadow (dm),
Spring 2-packs (2x1.239, 2x1.491, 2x1.75), Fresh Air 462 ml (Spar's "33
ПРАЊА" = 462 ml), beads (Gold 150, Spring 150/270, Unstoppables 210).
Names: Latin/abbreviated Spar names rewritten brand-first.

Images: 8 of 12 imageless golds at 3+ chains, each with the printed wash
count matching (sets and beads without a readable weight skipped).

## 039 Raid (SC Johnson), 13 chains

Page: site, logo and text OK.

Products: 73 → 38 (`ops/039_raid.json`). Viola's and Zegin's article
codes tie their rows to the chains' products: 3341/6778 electric device +
liquid 30 nights (seven golds into one), 5887 refill 30 nights, 9721
duopack, 8157 double refill 60 nights, 7162/7163 lavender device/refill,
8848 eucalyptus refill, 3648 spirals, 8551 lavender gel 2/1, 9825 lavender
tablets 18 (Ramstore's "ТЕРМЕ ТАБЕТИ" too). Zito's lavender gel moved out
of the tablets into the 2-pack. Also merged: fly strips 4 (Spar/Vero "4ГР"
= 4 strips), ant/cockroach foam 400 ml, ant spray 300 ml twins, cockroach
traps 6, light trap base, the 21 ml device and refill.
Left: Zegin's code-only sprays (5959, 2406, 8506), Montenegro's "сите
видови летечки инсекти", the freeze sprays (400 vs 350 ml), Viola's
Family lavender refill.

Images: 3 of 6 imageless golds at 3+ chains (the others' found packs are
US or Middle-East editions).

## 040 Afrodita (Kozmetika Afrodita, Slovenia), 12 chains

Page: webshop, logo and text OK.

Products: 319 → 221 (`ops/040_afrodita.json`). Mostly dm's OCR twins
("59мл"/"159мл" for 50/150, "Т2МЛ" for 12 ml, "2594" for 250 ml, "17" for
1 l) and Zegin's "AFR.ESSENCE" codes joined to the chains' products.
Masks: 2x6 ml = 12 ml. Hydra B5: Light = "Лахка/Лесна", Rich = "Хранлива"
= "Анти-Ејџ Богата" (Montenegro's wording). Night calendula held dm's day
calendula row (moved), the nourishing grape cream Spar's hydra one
(moved), the coconut-milk shampoo Ramstore's argan one (moved), the
raspberry set Zur's Sweet Cherry set (moved). Sets merged only where the
contents match (Jojoba, Grapes, Love, Flower Bouquet, Wake Up, Men
Sensitive, Essence, Sweet Cherry, Cherry Chic, Papaya).
Left: the collagen face creams (chains list two or three per size and the
lines' names overlap), niacinamide and hyaluron creams (two rows at the
same chains), the cherry/Sweet Cherries sets at Vero, Young & Pure foam
vs charcoal foam.
Names: dm/Spar/Zegin leftovers rewritten.

Images: 32 of 43 imageless non-set golds at 3+ chains (sets skipped;
skipped hand-held/watermarked shots and the collagen/hyaluron creams).

## 041 Bako, 12 chains

Page: site, logo and text OK. Alias "Egzonik" looks like an OCR of
"Егзотик" (Bako's Exotic cocktail); left.

Products: 236 → 174 (`ops/041_bako.json`). Mostly loose goods. Spar's
numbers are Bako article codes, not grams (165 raw almond, 168 roasted,
178/179 raw/roasted cashew, 180/181 red peanuts, 184 blanched, 185 fried,
186 spiced, 214/215/216 hazelnut raw/roasted white/black salted, 221
walnut, 226 big seeds, 230 pumpkin seeds, 232/234/235 sunflower white,
black, peeled raw, 254/255 raisins, 269 pistachio, 586 appetiser mix), and
Spar lists most of them twice ("... ЧАША" and "... 1 KLASA <code>"): both
listings joined the chains' loose product. Vero's twin "ПАКУВАН КГ" rows
merged. Moved Montenegro's and Spar's 350 g wheat out of a Suprimo gold.
Left: Vero's "РЕФУС" vs "ПАКУВАН КГ" (Vero sells both, so they stay
apart), Exotic vs Fantasy cocktail, Montenegro's BBQ corn under Bold.
Names: brand prefix added where missing, Spar Latin/code names rewritten.

Images: none added. Bako's bags are clear film with the panda logo and no
product name or weight, and the search results for the rest were other
brands; loose goods get generic photos, not pack photos.

## 042 Milka (Mondelez), 12 chains

Page: site, logo and text OK.

Products: 212 → 170 (`ops/042_milka.json`). Vero's "(КРАТОК РОК)"
short-dated twins and Tinex's "РОК" ones merged into the plain product.
Spar's "RESANA" 147/128 g are the Choco Jaffa desserts (raspberry,
orange, chocolate). Whole hazelnut 100 g → 95 g (Amaro prints "100гр/95
гр"), one product. Dim's and Zur's "НОИСЕТ 270Г" sat under Whole Hazelnut
270 g: moved to Noisette 270 g. Toffee Whole Nut 300 g: chains call it
"Тофи лешник", "Тофифи кршен лешник" and "цел лешник & карамела".
Thank You / Благодарам Milk Cream 114 g, I Love nut nougat 110 g (+ Montenegro's
"хазелнут крем срце"), Vero's chocolate spread 350/600 g into the hazelnut
cream jars, the 3x90 classic stick multipack (Zito's "Нестле 270мл").
Left: Alpine Milk 250 g vs "Алпско млеко" 250 g (Ramstore lists both),
Bubbly milk 90 vs 95 g, the seasonal packs (contents change each year),
Oreo New Year bonbons vs Easter eggs 86 g, Montenegro's Pretzel 100 ml.
Names: Latin and "Бобониера"/"Чокол." leftovers rewritten.

Images: 17 of 26 imageless golds at 3+ chains (skipped the seasonal
bunnies/packs, Cow, the 85 g nougat bar and white 90 g whose size could
not be read).

## 043 Ariel (P&G), 12 chains

Page: logo and text OK; website is the UK site (left).

Products: 170 → 146 (`ops/043_ariel.json`). Liquids run at 45 ml a wash
(0.9 l = 20, 1.8 l = 40, 3.6 l = 80, 4.5 l = 100), so the size-less
"100 перења"/"40 перења" Spar rows joined those sizes; dm's ".8л" sensitive
is 1.8 l and its "боП" pods are 60. Merged Spar's twin listings (1 l and 2 l
Mountain Spring, 2 l Colour, 4 l MS), tine's "Спринг" powder/pods into
Mountain Spring, and the 300 g / 4.5 kg / 1.5 kg powder twins. Spar's
"EKSTRA KLIN 12/1" pods moved from the Mountain Spring 12 to Extra Clean 12.
Zito's "ПЛАНИНСКИ ВЕТЕР" 7 kg renamed Mountain Spring.
Left: Montenegro's "ЛИКВИД ... 1. Л." (size cut off), Zito's 3150 ml
Colour/White under Spar's 4 l Touch of Lenor, Kam's "ЕКСТРА КЛИН 10ПАР"
beside Dim's Arctic Colour 10, Vero's "МС 14/1" beside Zito's Colour 14,
the 76/80 promo packs.
Names: Latin Spar and OCR names rewritten.

Images: 11 of 17 imageless golds at 3+ chains, wash count on the pack
matching (Turkish/other-market powders skipped).

## 044 Perutnina Ptuj, 12 chains

Page: logo and text OK.

Products: 152 → 109 (`ops/044_perutnina_ptuj.json`). Three salamis that
chains had mixed up, told apart by chains listing two of them side by side
(Dim, Tinex, Spar, Ramstore, Vero) and checked against the pack photos:
Pileća (Пилешка) Посебна, Perutninska Посебна and Ptujska Посебна. The 400 g
Pileća rows moved out of Perutninska; Atanasovski's and Tinex's "Птујска"
800 g moved out of Pileća, and Montenegro's "Пилешка посебна" 800 g in.
"Екстра салама" = "Екстра посебна" (Spar's "POSEBNA EKSTRA SALAMA 900GR").
Merged Vero's "(КРАТОК РОК)" twins, Spar's "-30%" and typo twins (2.5 kg
refus packs, 500-600 g trays, wings MAP), the frozen 800 g steak/fillet and
wings, frozen-tray fillet kg, small/large chicken, Ramstore's crispy wings
with Vero's breaded 600 g, and the 2+1 frankfurter sets.
Left: fresh vs frozen vs MAP vs tray parts where a chain lists both
(Vero, Ramstore, Montenegro), Tinex's "ПРЕМ." medallions, Kam's two whole
chickens, Atanasovski's bare "0.400gr".
Names: Latin Spar names, "ПП"/"гр" leftovers, missing "Пилешки" added.

Images: none added; the search finds other-market Natur trays and bags
with no readable size.

## 045 Venus (Gillette, P&G), 12 chains

Page: logo and text OK; no brand image.

Products: 109 → 73 (`ops/045_venus.json`). Chains mixed the two Simply
Venus 3 four-packs: plain "Simply 3" (dm "3 КОЛОР", Kam "С ВЕНУС 3",
Ramstore "ВЕНУС 3 4ПАРЧИЊА") and "3 Плус Колор" (Ramstore "3+ колор");
Ramstore's two rows swapped. dm's "447 ПИНК" went from Spar's Tropical 3
to Vero's pink 447. Merged the Simply 2/3/3 Basic single and multipack
twins across chains (ХРДЦ/ДИСП = disposable), Miami 3+1 (Spar's "MAMI
VIBES"), Breeze, Riviera, Swirl, Sugarberry, Dragonfruit and the
Comfortglide/Sugarberry sets.
Left: the "Venus" pads at Dim/Zur (not Gillette; noted earlier), dm's
OCR-only "БРИЧ ЌЕСА" rows, Smooth 5 vs Smooth + 5, Spar's "VENUS 3 HRDC".
Names: "Симпли … Брич Еднократен N ком", line names first, Latin
Viola/Zegin/Spar names rewritten.

Images: 7 of 11 imageless golds at 3+ chains (Miami/Oceana 3+1, Simply 3
Plus single and Sugarberry razor had no matching pack).

## 046 Metro (Metro AD, Skopje fish), 12 chains

Page: logo and text OK.

Products: 110 → 87 (`ops/046_metro.json`). Merged one product across
chains that file it in different words: sprat 800 g, hake fillet 500 g
("ЛИСТ"), panga 800 g, cold-smoked salmon 100 g, salmon portions 2x100 g
(Tinex's "ФИЛЕТИ"), the anchovy jars (Tinex's "МАРЕ АДРИАТИК" names),
loose mackerel, cleaned mussels 400 g, chopped and whole squid 500 g,
jumbo shrimp 16/20 and 31/40, carp, fish fingers. Tinex's 400-600 g sea
bass moved out of Vero's 1500+ g; Vero's 400/600 sea bream out of Spar's
uncalibrated one, which joined the uncalibrated group.
Left: Vero's black olives (not fish, kept for a later pass), Montenegro's
two 500 g jumbo shrimp listings, Vero's two coho salmon kg rows, Kam's
and Spar's bare hake, Kipper's 1 kg hake/panga.
Names: line words first (Лосос Кохо, Ослич Филети), "Рефус" for loose
fish, Latin Spar names rewritten.

Images: none; the search finds other makers' jars and METRO the
German retailer's packs.

## 047 Ajax (Colgate-Palmolive), 12 chains

Page: logo and text OK.

Products: 103 → 62 (`ops/047_ajax.json`). Mostly dm OCR twins ("ТЛ" = 1 л,
"ЗВОТ"/"301"/"3801" = 3во1, "759МЛ" = 750 мл, "ЏАЈАКС"), merged into the
multi-chain product: almond wood cleaner, Multi 3в1 Neroli/Lavender
sprays, Boost Lavender, Floral Fiesta Lavender, Violet, Peach, Relax,
Hibiscus, Uplift, glass green/blue/Kristal. One scent under different
words: Spring Flowers = green (Vero "СПРИНГ ЗЕЛЕНО", Montenegro, Tinex),
Wild Flowers = red (Vero, Dim/Tinex/Zur "РЕД ФЛАУЕРС", dm), Lilac Breeze
= Јоргован, Shower Power 500 ml, Strong & Safe 1 l, two glass sets.
Left: Violet vs Lilac, Lily Breeze vs Lilac Breeze, Floral Fiesta vs
Lagoon Flowers (Ramstore lists both), Kipper's 1.2 l floor and Kam's
1.3 l bottles, Ramstore's sets with a cut-off second item.
Names: "Универзално Средство <scent> 1л", "Средство За Стакло <colour>
750мл", sets as "Сет A + B".

Images: 8 of 8 imageless golds at 3+ chains (pink is Fête des Fleurs;
English-label packs preferred over Greek).

## 048 Duel (Beohemija), 12 chains

Page: logo and text OK.

Products: 95 → 79 (`ops/048_duel.json`). dm OCR twins ("2.451" = 2.45 л,
"ЛАВ" = Love, "1.61" = 1.6 л) merged into the colour/black/universal
liquids and Baby Care/Love softeners. Ramstore's plain "ДАЈМОНД" 1.6 л
moved out of Blue Diamond (Vero lists both); dm's "СОФТ ЛОТУС 1.6/" out
of the 2x1.6 l set group, which then took the other two-pack listings.
Merged the softener two-pack sets (Lotus+Diamond, Purple Dream+Blue Noir),
Zito's detergent+softener set, Spar's Ѓурѓевак 2.7 kg and "SAMER
SELEKШN" 3 kg (= Selection Universal, as at 8 kg).
Left: the 1.7 l "1.7/1.6L" promo bottles apart from 1.6 l (a bonus pack),
Zito's 2.6 l liquids apart from 2.45 l, Dim's two detergent+softener sets,
Tinex's scentless 2.7 kg and Stokomak's 5.4 kg powder.
Names: "Течен Детергент / Омекнувач / Прашок <line> <size>", English
scent names (Ѓурѓевак = Lily of the Valley).

Images: 10 of 13 imageless golds at 3+ chains (Selection Fresh 8 kg, Baby
Care 800 ml and Blue Angel softener had no exact pack).

## 049 Mixa (L'Oréal), 12 chains

Page: logo and text OK.

Products: 91 → 40 (`ops/049_mixa.json`, `049b_mixa_serum.json`). Zegin,
Viola, Eurofarm and Tinex list in Latin/English, dm by ingredient
("САЛИЦИЛНА КИСЕЛИНА+НИАЦИНАМИД" = Anti-Imperfection serum), so most
products were 2-4 golds; merged into one per product across the face
(Anti-Imperfection serum/fluid/gel, Anti-Dryness serum = the hyaluronic
acid serum, Anti-Dark Spots serum/fluid, Hyaluron Light/Rich/Night,
Vitamin C serum), body (Ceramide, Panthenol, Cica Urea creams and
lotions), hand (Allantoin) and baby lines.
Untangled: the oily baby shampoo & bath ("МАСЛЕНА", Mixa's orange
bottle) from the plain 2-in-1, with Ramstore, Viola, Zito and Zur moved
across; Hyaluron Rich (Spar, Vero, Viola) out of the Night group;
Ramstore's "ФЛУИД ЗА СУВА КОЖА" out of Anti-Imperfection into
Anti-Dryness. Anti-Dryness fluid with and without SPF50 kept apart
(Tinex lists both).
Left: Ramstore's bare "КРЕМА ЗА ЛИЦЕ ХИЈАЛУРОН 50МЛ" (its own gold, with
a Night photo; Ramstore also lists Rich and Night), Spar's "BABY WASH"
vs "2 VO 1", dm's 50 ml gel, Viola's 400 ml body lotion.
Names: line first in Cyrillic (Анти Имперфекшн, Хијалурон Рич,
Цика Уреа, Бебе …).

Images: 1 of 4 imageless golds at 3+ chains (Baby Wash); the
anti-dryness fluids had no exact pack.

## 050 Septona, 12 chains

Page: septona.gr, logo and text OK.

Products: 85 → 57 (`ops/050_septona.json`). Merged chain-worded twins:
aloe/chamomile/calendula baby wipes (Zegin's "SEPT.", dm's plain names),
the 3x60 aloe multipack (three single-chain golds), the 4x15 (2+2)
antibacterial lemon/orange sets, 80+40 = 120 cotton pads, 60+60 pads
(incl. Montenegro's "ТУФЕРИ"), Eco Life round pads, the 200+100 bag of
buds (Spar/Dim/Zur/Vero/Tinex wordings), 300-pc box, kids' and Eco Life
buds, baby buds with stopper (dm's Calm & Care, Zegin's "граничник").
Left: Ramstore's "ПАМУЧНИ ДИСКОВИ 120/1" (no 80+40 wording, own gold),
Spar's two changing-pad sizes (60x90 vs 90x180) and the pet pads by size;
Tinex's 300 in a bag vs box.
Names: "СЕПТОНА Бејби Влажни Марамчиња …", "СЕПТОНА Стапчиња За Уши …",
"Памучни Дискови" for дискови/туфери, packs as "80+40ком".

Images: 8 of 12 imageless golds at 3+ chains; the 4x15 multipacks and
3x60 aloe had no exact pack.

## 051 Nutini (Čeza Komerc), 12 chains

Page: Čeza Komerc's Nutini category page, logo and text OK.

Products: 82 → 80 (`ops/051_nutini.json`). Chains already agreed on most
of the range; merged Ramstore's "УРМА 600 ГР" into the dates and Tinex's
"ОРЕВ 200ГР" into Vero's walnut kernels. Pack types stay apart: zip bag
(130 g), cup (200 g) and the plain 50 g / 100 g bags, and Spar's
"КАНЧЕ РЕФУС" bulk.
Left: Spar's "NUTINO PAUЧ" baby pouch (not Nutini, per the brand note),
Tinex's "ЧЕЗА БАДЕМ ПЕЧЕН 100ГР" under the maker brand.
Names: nut first, then roast, then pack ("НУТИНИ Индиски Орев Печен Зип
130г"); bulk products had "100g"/"1кг" mixed in their names, now "Рефус"/"Bulk".

Images: 4 of 10 imageless golds at 3+ chains (the premium zip bags:
Passion Mix, pistachios, cashews, cashew & cranberry); no exact cup packs.

## 052 Fairy (Procter & Gamble), 12 chains

Page: fairy.co.uk, logo and text OK.

Products: 76 → 66 (`ops/052_fairy.json`). "Меркјури" (Vero, Zito,
Ramstore, Montenegro) is the chains' name for Max Power: one gold already
held both at 730 ml, so the 545 ml lemon and pomegranate Max Power golds
were merged into the Меркјури ones (with Tinex's plain "ЛИМОН 545МЛ",
the only 545 ml Fairy). Tablets: Original 60 = "AIO JELOU 60", Ol In One
116 (Spar/Stokomak), Platinum Plus 38 yellow (Dim/Ramstore), Electus 74
(Ramstore/Zito into Vero), Platinum 104 (Ramstore into Montenegro); the
2x900 and 2x800 lemon twin packs.
Left: 650 ml lemon is two products at Zito (plain and Меркјури side by
side), so the 650 ml gold (Montenegro, Ramstore "МЕРКУРУ", Spar, Vero
"ЦИТРУС", Zito Меркјури) and Zito's plain 650 stay apart; KAM's unscented
1300 ml and Montenegro's lemon 1300 ml; Kipper's "650/654мл".
Names: line first (Ол Ин Уан / Платинум / Платинум Плус / Макс Пауер /
Екстра+), "Детергент За Садови" for every liquid, "Таблети За Машина За
Садови" for every tablet. Kipper's "СЈАЈ ЛИМОН 2.5л" is the washing-up
liquid (chains say "сјај" for it), not a rinse aid.

Images: 5 of 9 imageless golds at 3+ chains (Platinum Plus 45/59/74,
Original 60, Max Power pomegranate); no exact pack for the twin packs,
Extra+ 900 or the 650 citrus.

## 053 Johnson's (Kenvue), 12 chains

Page: johnsonsbaby.ru, logo and text OK.

Brand: "Johnson's Baby" (johnsonsbaby.com; dm's "Џ&Џ"/"ЏОНСОН&ЏОНСОН",
Viola, some Tinex) was the same range under a second brand, which left 14
shared gold products with no brand. Merged into Johnson's with the user's
OK (`fix/053_johnsons_baby_merge.json`, 76 listings); its names kept as
aliases.

Products: 77 + 64 = 141 → 56 (`ops/053_johnsons.json`). dm's OCR'd
"ЏОНСОНАЏОНСОН/ЕЏОНСОН/ВЏ" spellings, Zegin's "JOHN." and Viola's Latin
listings had a gold each; merged per product. Bedtime = lavender
(the 300 ml gold already held both), "Златен" = plain baby shampoo,
"СИНА"/"ПЛАВА" = the blue baby bath.
Split: the Bedtime lotion (Tinex, Vero, Viola) out of the pink baby
lotion; Spar's plain "ШАМПОН 500ML" out of the curl shampoo into the
plain 500 ml; Vero's "СО СМИРУВАЧКО ДЕЈСТВО" out of pomegranate (Vero
lists pomegranate too) to the soothing bath.
Left: dm's unreadable "ОНСОнАџонСОн купка"; Spar's two "+ПОДАРОК"
bath sets; Ramstore's soothing bath vs the jojoba one.
Names: "ЏОНСОНС Беби …" for the baby range, "Кидс …" for the kids'
hair range, "Купка …"/"Лосион За Тело …" for the adult Vita-Rich line.

Images: 15 of 16 imageless golds at 3+ chains (bubble bath 750 had no
exact pack).

## 054 Soko Štark (Atlantic Grupa), 12 chains

Page: stark.rs, logo and text OK.

Products: 77 → 62 (`ops/054_soko_stark.json`). Merged single-chain
twins: Neda 230 g, Nela 132 g, the 1 kg / 40-piece Bananica box,
Bananica orange and raspberry (30 g), the New Year packs (No.1 658 g,
No.2 856 g incl. Dim/Zur "ЗЕЛЕНО", 2025's No.2 861/862 g, No.3 1046 g),
Amaro's "Чоко Смоки 40", Smokice cheese and teriyaki chicken, and Zur's
plain 360 g wafers into the cocoa 360 g.
Untangled the 180 g wafers: "Наполитанки со кикирики" also held
Montenegro's and Vero's chocolate wafers (moved to cocoa) and Dim's and
Zur's bare "НАПОЛИТАНКИ ШТАРК 180ГР" (moved beside their own bare
"…180" twin); the cocoa 180 g took Spar's and Zito's "ЧОКОЛАДНА 180"
from a gold that also held Vero's Bananica wafers (moved to Bananica).
Left: Dim/Zur's bare 180 g wafers (flavour unknown), Spar's 697 g No.1
pack, Spar's "25GR 1KG TRANSP." (box or piece unclear), Tinex's Smoki
Party 225 g, Prima/Menaž listings under their own brands.
Names: "СОКО ШТАРК Бананица …", "СОКО ШТАРК Смоки …", "Наполитанки
Какао/Кикирики/Бананица …", New Year packs as "Бр.N <weight>".

Images: 4 of 6 imageless golds at 3+ chains (Lenja Pita sour cherry,
Bananica choco raspberry, Choco Keksići orange, Bananica wafers); none
exact for Nela 132 g or Lenja Pita apple.

## 055 Palette (Henkel / Schwarzkopf), 11 chains

palette-hair.com. Products: 303 → 107 (`ops/055_palette.json`). Chains
list one shade two or three ways ("Н1 1-0 ФАРБА ИЦЦ 50МЛ", "Н1 ФАРБА
ИЦЦ", dm's "ИЦЦ 1-0 (Н1)", Spar's "ICC N1."), so every listing was keyed
by (line, shade) and each key became one gold. Lines kept apart:
Intensive Color Creme (ИЦЦ, letter code + number code, e.g. N1 = 1-0,
C1 = 1-1, RFE3 = 4-89, RI5 = 6-88, C9 = 9.5-1, A10 = 10-2, E20 = 0-00),
Permanent Natural Colors (ПНЦ/Натурал, 3-digit code; 400 = 7-0,
765 = 4-65), Deluxe (3-digit or X-YY; U71 kept apart from 11-11),
Creme Supreme and the root retoucher powder.
7 listings moved out of golds that mixed shades: Tinex C1 out of N1,
Spar R4 out of N4, Spar RFE3 out of RF3, Spar/Ramstore Deluxe 11-11 out
of U71, Spar VV5 and the W5 (nougat) rows out of V5 (intensive violet),
Vero C10 out of A10. 188 single-key golds merged.
Moved to Garnier (`fix/055_palette_garnier.json`): Ramstore's "КОЛОР
НАТУРАЛ БОЈА ЗА КОСА 6 / 7.1 / 111" (Garnier Color Naturals shade
numbers). Ramstore's egg-dye stickers gold lost the Palette brand (its
listing names no brand).
Left: Tinex's bare "ФАРБА 1-0 ЦРНА" and "ФАРБА 5-1" (line unknown),
"ФАРБА 12 НУДЕ", Zegin's "ICC 8 GRANAT", dm's "ДЕ ЛУКСУЛТ", Ramstore's
Creme Supreme lightener, Spar's root powder (shade unknown).
Names: "ПАЛЕТ <line> <code> (<number code>) <shade>" / "PALETTE
Intensive Color Creme N1 (1-0) Black".

Images: 27 of 30 imageless golds at 3+ chains; none exact for Natural
909, ICC 5-1 or Deluxe 900.

## 056 Syoss (Henkel), 11 chains

syoss.net. Products: 178 → 94 (`ops/056_syoss.json`).
Hair colours keyed by shade code (no gold mixed two codes): 33 codes,
63 duplicates merged; Zito's "АРКТИЧКА РУСА" joined 10-13. Lines in
names: plain Color/Baseline and Oleo Intense (1-10, 3-10, 4-18, 4-60,
5-54, 5-86, 5-92, 6-10, 6-76, 7-10, 7-77, 8-05, 9-10).
dm OCR twins merged: 259 ml repair conditioner, "З00МЛ" glaze and max
hold hairsprays, "44ОМЛ" Intense Plex shampoo, 3 keratin heat sprays.
Singles joined: Tinex Keratin Perfection 400 ml (= 440), Color (= Color
Guard), Repair Therapy, keratin conditioner, heat spray; Vero glaze
conditioner, Full Hair 5D shampoo, Volume Lift mousse; Ramstore curls
conditioner; Spar men's shampoo; dm/Montenegro anti-grease dry shampoo
into the oily-hair one (user OK); dm volume dry shampoo into Volume Lift.
Moved: Spar "DRAJ 200ML VOLUMEN" from Pure Volume to Volume Lift dry
shampoo (user OK).
Left: Zegin's sizeless anti-dandruff and curls shampoos, KAM's two
500 ml shampoos, dm's "ПЈУР" dry shampoo (Pure what?), Ramstore's
"СПРЕЈ ЗА КОСА КЕРАТИН".
Names: "СЈОС Боја За Коса <code> <shade>", "СЈОС Олео Интенз Боја За
Коса <code> <shade>", products by line ("СЈОС Шампон Кератин
Перфекшн 440мл").

Images: 19 of 19 imageless golds at 3+ chains.

## 057 Dr. Oetker, 11 chains

oetker.com. Products: 142 → 115 (`ops/057_dr_oetker.json`). Merged:
protein raspberry-blackberry oats (Montenegro's 64 g = 63 g), chocolate
oats (Montenegro 62 g, KAM sizeless), yeast 4x7 g (Ramstore "28 ГР
4/1", Spar), baking powder 12 g (Montenegro sizeless), 6x12 g (Tinex's
72 g), the 6+1 baking powder and vanilla sugar bonus packs, Gelfix
Super 3:1 and 2:1, Choco Lava muffin mix, the 36 g milkshakes (vanilla,
strawberry, chocolate), vanilla pudding 3+1 (152 g), chocolate pudding
3x47 g, milk and dark cooking chocolate (Tinex), rum aroma, gel food
colours, Gustin 200 g.
Moved: Tinex's coloured sprinkles out of cocoa sprinkles; Spar's and
Zito's heart mix from sprinkles mix to sugar hearts; Vero's beef
polenta swapped so the short-date listing sits apart.
Left: short-date ("КРАТОК РОК") listings on their own; Zur's second
6+1 baking powder ("ПРАШАК", listed beside "ПРАШОК"); Ramstore's two
instant polenta 60 g listings; mug puddings at 30/31/35 g; milkshake
vanilla 32 g; Ramstore's 49 g and 45 g puddings; whipped cream 58 vs
60 g.
Names: by product type first ("ДР. ЕТКЕР Пудинг Во Шолја Ванила 30г",
"… Прашок За Пециво 7x12г 6+1 Гратис", "… Декор Микс Ноќно Небо 50г").

Images: 3 of 13 imageless golds at 3+ chains (Gelfix Super 3:1, Plazma
cheesecake, sugar hearts mix); the rest only had other-market packs.

## 058 Vitaminka, 11 chains

vitaminka.company. Products: 124 → 117 (`ops/058_vitaminka.json`).
Merged: Zur's sizeless peppercorns, Vero's "ЦРН БИБЕР 4+1", Spar's
sizeless strawberry pudding and peppermint sweets. New Year packs: the
chains' codes "ТИП 100/300/400" are types 1/3/4 (Vero's "ТИП 100" sits
in the 394 g type 1), so Tinex's "ТИП 300" and Spar's "T-3" joined type 3
and Tinex's "400" type 4; Spar's "T-2" moved to type 2.
Aliases deleted (product words, not the brand's name): "BROWNIE",
"AMERIKANSKI SKARA", "ВИТАМИН", "ВИТАМИ" ("ВИТАМИН" alone is vitamin;
"ВИТАМ." and "ВИТАМИН." stay).
Left: Spar's sizeless chocolate pudding (40 or 50 g), Zur's BBQ sauce
355 g vs 385 g, Dim's "ТИП1 КЕСА 593ГР", the 120 g chocolate eggs
(Zito "ВЕСЕЛИ", Spar "LAMPION", Tinex "КРЕМ И КРИСПИ"), short-date
listings.
Names: 59 tidied (units, "Вит."/"Витам" leftovers, bonus packs as
"5x10г 4+1 Гратис", seasonings).

Images: 2 of 10 imageless golds at 3+ chains (aluminium-free baking
soda 300 g, peppermint sweets); no exact packs for the rest.

## 059 Divella, 11 chains

divella.it. Products: 128 → 88 (`ops/059_divella.json`). Pasta is keyed by
Divella's shape number: Montenegro's sizeless "МАКАРОНИ 21/24/27/40/48/53"
and the numbered twins went into the named shape (21 Cannerozzi Rigati,
24 Cannerozzetti, 27 Penne Ziti Rigate, 29 Pennoni Rigati, 40 Fusilli,
48 Cifferini, 53 Gomiti, 54, 72 Seme di Melone/тарана, 74 Stelline,
90 jufki, 93 fide 500 g, 109 lasagne, 6 Bucatini, 9, 15, 17 Rigatoni).
Lines merged within themselves: wholegrain 8/27/40, colour 27/40,
gluten-free 400 g penne (27) and fusilli (40) incl. Zegin's and the
corn/rice ones. Also gnocchi, Pronto Mediterraneo sauce, EV olive oil
1 l, Ottimini wholegrain, Grottoli (Spar's "KOLAЧI ... GROTOLI"), the
2+1 pasta set. Ramstore's "ИЗЛУПЕНИ ДОМАТИ 400Г" moved from diced to
pelati 400 g.
Left: Tinex's "21/22" and plain "ЈУФКИ 500ГР", Spar's gluten-free
27 500 g, sizeless numbers with no pair, 1 kg packs (Ramstore only),
the seasonings (Ramstore and Vero foil vs Spar jar).
Names: all 88 as "ДИВЕЛА <shape> бр.N <size>" / "DIVELLA <shape> No.N".

Images: 1 of 3 imageless golds at 3+ chains (Fettuccine No.90); the 2+1
set and fide 93 250 g had no exact pack.

## 060 Kim, 11 chains

kim.com.mk. Products: 118 → 93 (`ops/060_kim.json`).
Caraway: "КИМ" is also the spice, so caraway packets sat under Kim. New
`brand_rules.py` rules (not committed, like the file's other changes) send
"КИМ ... МАКС" to Max (food), "... РАЈСКА ГРАДИНА" to Rajska Gradina and
"КИМ КОТАНИ" to Kotányi (its 28 g gold merged into Kotányi's), and leave a
bare "КИМ 10ГР" unbranded; that gold is now unbranded "Ким Зачин 10г".
Moved: Dim's and Zur's "КАРИ МАЈОНЕЗЕН СОС" out of cheddar sauce into
curry mayonnaise; Dim's "ДЕЛИКАТЕСЕН ДОЈПАК" out of light mayonnaise;
Spar's "PASATA RUSTIKA" out of passata Klasik; Montenegro's "ДОМАТНА
САЛЦА" and Zito's "ДОМАТНО САЛЦЕ" 700 g out of strained tomatoes (Spar
sells both side by side) into tomato sauce; Ramstore's plain "МАЈОНЕЗ
50 МЛ" out of lenten into plain.
Merged: g/ml twins of one pack (ketchup doypack 300, ketchup 500, tartar
500 and 90, burger, onion/garlic and chili sauces 350), Spar's and
Montenegro's pizza ketchup 1 kg, majun 350, jam twins (sour cherry 360,
rosehip 360, plum 660, mixed 660), Kipper's mayonnaise 90, BBQ sauce 360,
pear juice 0.75 l.
Left: Tinex's sizeless rosehip marmalade, Spar's apricot 400 g vs 360 g,
Rajska Gradina's caraway 30 g vs 20 g, short-date listings.
Names: all 93 as "КИМ <product> <size>" / "KIM <product> <size>".

Images: 3 of 19 imageless golds at 3+ chains (mild ketchup and light
mayonnaise squeeze bottles, pistachio topping); the rest found only other
makers' packs.

## 061 Vileda, 11 chains

vileda.com. Products: 120 → 91 (`ops/061_vileda.json`).
Merged twins: steam cleaner, Bumper, standard and outdoor 2-in-1 brooms,
SuperMocio mop (Dim's and Tinex's "СУПЕР ... ЛЕНТИ СО ДРЖАЧ" is the
strip-head SuperMocio), Active Max flat mop, EasyWring & Clean Turbo
(Ramstore's "ТУРБО ... ИЗИВРИН", Vero's and Montenegro's "ИЗИВРИНГ",
Dim's and Zur's "ТУРБО" are one product) and its refill, Mocio strip
refill, SuperMocio string refill, Promist Max refill, Viva Express
Comfort Plus and Rapid covers ("НАВЛАКА" = "ПОДЛОГА"), Extra Sensation
gloves by number (Ramstore's 8 = M, 9 = L), Glitzi Standard, steel
scourer 1 and 3, Actifibre cloth, colour microfibre 4, Pur Active
sponge, hygienic sponges 10, dm's OCR twins.
Moved: Vero's "ЕКО ЧИСТАЧ РЕЗЕРВА" out of the SuperMocio refill into
the Eco refill; Vero's "СЕТ КРПИ 3+1 МУЛТИ КВАТРО" out of Kipper's and
Spar's sponge cloth 3+1 into Multi Quattro; Zito's Smile Silver 18 m
airer into Smile Silver (Vero's plain metal airer left on its own).
Split: Tinex's "ТУРБО СМАРТ" set out of Turbo (a different model).
Left: Viva Neo vs Viva Star Neo boards (Vero sells both), Glitzi black
vs crystal black, Pur Active 2-packs (thin vs household), Montenegro's
sponge cloth 8+2 and 10/1 (same code, both listed), sizeless gloves.
Names: all 91 as "ВИЛЕДА <product>" / "VILEDA <product>".

Images: 18 of 24 imageless golds at 3+ chains.

## 062 Philips, 11 chains

philips.com. Products: 136 → 129 (`ops/062_philips.json`). Mostly
appliances and bulbs, each sold at one chain. Merged where a model code
matches: Sonicare HX3651/13, HX3673/11, HX3673/13, HX3826/31 and HX6052/10
(Tinex and Zegin), Zegin's two HX6012/87 listings, Ramstore's induction
hob typo twin. Moved Viola's "FIRSTsh 1324/20" to OneBlade QP1324/20 (it
sat with Zegin's QP1326/20).
Left: the bulbs (chains name watts two ways, as LED watts or the old
equivalent, and dm's are OCR readings), Spar's LED 50 W and 80 W under
different item codes, OneBlade listings with no model code.
Names: 63 tidied (Sonicare with model codes, OneBlade as "Ван Блејд",
batteries as AA/AAA, Zegin's Latin words).

Images: none; the 4 imageless products at 3+ chains are bulbs, and every
pack found was another market's line.

## 063 Gliss, 11 chains

Schwarzkopf's Gliss page. Products: 110 → 80 (`ops/063_gliss.json`).
Express (leave-in spray) and rinse-off conditioners are two products per
line, and chains swap the "ЕКСПРЕС" word between them. Each chain's pair
was sorted by its own wording, with dm's "СПРЕЈ" as the anchor: Vero's
Split Ends Miracle and Supreme Length, Ramstore's Full Hair Wonder and
dm's Oil Nutritive listings swapped; Spar's and Tinex's express colour
listings moved to express Colour & Protect; Zito's express oil moved to
express Oil Nutritive.
Merged: 7 sec treatments (Tinex and dm into Ramstore/Vero), 4-in-1
masks by line (Regeneration, Moisture, Repair; dm's "НОУРИШМЕНТ" moved
to Nourishment), shampoos by line and size (Ultimate Repair 250 and 400,
Split Ends 250, Supreme 250, Colour & Protect 250, Total Repair for dry
hair 250), the Ultimate and Oil gift boxes, scalp activator.
Moved Ramstore's "ГЛИС ШАМПОН 250МЛ ФУЛ" from Colour & Protect to Full
Hair Wonder.
Left: Ultimate Repair conditioners (four golds; every chain lists two
and the express word doesn't line up), Tinex's two Ultimate 400 ml
shampoo listings, sizeless Zegin and dm listings.
Names: all 80 as "ГЛИС <type> <line> <size>" / "GLISS <type> <line> <size>".

Images: 14 of 16 imageless golds at 3+ chains (not the gift set or
express Colour & Protect, whose current pack is another line).

## 064 Evropa, 11 chains

evropa.com.mk. Products: 101 → 91 (`ops/064_evropa.json`).
Aliases deleted: "EUKA" (matched every eucalyptus product), "BELA MENTA",
"CRNA MENTA" (white/black mint, product words).
Merged: New Year packs by number (Spar's "1 ELKA"/"2"/"3 MALA KUĆA" and
Tinex's "БР." listings into the Elka 485 g, Santa 1544 g and House 2030 g
packs), Spar's Easter pack 400 g into 407 g, Simfonija 200 g (Zito,
Montenegro), Ramstore's New Year candy canes 170 g into Tinex's mini
canes, 1882 dark cranberry (Tinex into Ramstore/Zito), Montenegro's
"ХАЗЕЛНУТ 500" into hazelnut wafers 500 g, Tinex's cream bananas 544 g,
Ramstore's cocoa 100 g into Prima cocoa.
Montenegro's "ХАЗЕЛНУТ 45/100 ГР" are the hazelnut wafers, renamed from
"Лешник" (hazelnuts).
Left: Spar's Simfonija 17 g (likely a typo for 170 g), Spar's red
Simfonija 200 g vs mix, cream banana boxes by count (17, 18, 21, 32
bars), Zito's Dolciando choco banana, short-date and loose ("РЕФУС")
listings.
Names: all 91 as "ЕВРОПА <product> <size>" / "EVROPA <product> <size>".

Images: 2 of 3 imageless golds at 3+ chains (cream banana 17 g, the
"With Love" box); the Easter pack had none.

## 065 Frosch, 11 chains

frosch.de (Werner & Mertz). Products: 107 → 78 (`ops/065_frosch.json`).
Merged: Zegin's and Viola's sizeless or Latin listings into their
products (shower gels by scent, aloe soap refill, kids soap refill, baby
softener, orange and lavender all-purpose cleaners), Tinex's and Viola's
baby liquid detergent 1.5 l, the three baby powder 1452 g, kids shampoo
& shower gel 300 ml (Tinex, Viola, Zegin, Ramstore into dm/Vero), the
baby bottle cleaner 500 ml (dm, Ramstore, Zur, Viola's "za ispla."),
dm's and Montenegro's bathroom limescale lemon 500 ml, dm's plain
vinegar descaler 1 l, dm's lemon scouring cream, Lavender all-purpose
1 l (dm, Zegin), Spiritus glass 500 ml (dm) and 750 ml (Tinex), Spar's
green lemon dish liquid 500 ml.
Moved: Ramstore's kids gel & shampoo out of the Viola adult sensitive
gel; Ramstore's raspberry vinegar 1000 ml out of the plain vinegar 500 ml.
Left: Viola's "baby sensitive tecnost 500" (Viola lists it beside the
bottle cleaner), dm's OCR twins (baby softener "759мл", stain spray "З00",
aloe gel "ЗООМЛ"; dm already sits in the real product), Tinex's two
vinegar 1 l listings, almond softener 750 vs 900 ml, green lemon vs
lemon dish liquid.
Names: all 78 as "ФРОШ <product> <size>" / "FROSCH <product> <size>".

Images: 18 of 19 imageless golds at 3+ chains (skipped Spiritus glass
750 ml: no pack of that size found).

## 066 Swisslion, 11 chains

swisslion-takovo.com. Products: 98 → 96 (`ops/066_swisslion.json`).
Merged: Ramstore's Eurobiscuit cocoa 300 g into the Euro choco biscuit,
Ramstore's Softi orange 105 g (filed under juices) into Vero's,
Montenegro's Koko Max 250 g, Spar's choco banana 8x18 g bag.
Split: Ramstore's Softi orange biscuit 500 g out of the orange honey
cookies 500 g; Vero's Petit Beurre with butter 570 g out of the lean
("ПОСНИ") Petit Beurre.
Left: Vero's plain "БИСКВИТ 300ГР" sits in the choco biscuit 300 g while
Vero's "ЧОКО БИСКВИТ 300 ГР" is its own; Ramstore's twins (choco biscuit
300 g, orange biscuit 115 g); Petit Beurre 570 g classic/family/plain
listings; New Year packs (every chain's weights differ).
Names: all 96 as "СВИСЛИОН <product> <size>" / "SWISSLION <product> <size>",
the "СЛ"/"Свислајон"/"Златиборац" words dropped.

Images: 1 of 8 imageless golds at 3+ chains (Euro choco biscuit). The
choco banana boxes look alike at every count, the Petit Beurre found is
the butter one, and no Swisslion pretzels, Hello peanut sticks or honey
cookies 500 g turned up.

## 067 Air Wick, 11 chains

airwick.us (Vestacy, formerly Reckitt). Products: 106 → 80
(`ops/067_air_wick.json`).
Plug-in device (starter kit) vs refill, 19 ml: chains call both
"ЕЛЕКТРИЧЕН ОСВЕЖУВАЧ". Rule used: РЕФИЛ / REZERVA / ТЕЧНОСТ is the refill,
АПАРАТ / APARAT the device, and a bare "ЕЛЕКТРИЧЕН ОСВЕЖУВАЧ <scent>" is
the device when that chain also lists the scent's refill.
Moved: Spar's and Zito's lavender refills out of the lavender device;
Vero's vanilla device out of the vanilla refill; dm's and Zur's vanilla
refills next to Montenegro's; Tinex's vanilla "ДУО" into the 2x19 ml;
Spar's satin & violet refill out of the device; Tinex's satin & lily out
of satin & violet.
Merged: devices by scent (vanilla 7 chains, lavender, jasmine, turquoise
oasis, satin & violet), lavender and vanilla refills, Mist lavender
refill (Ramstore's "19МЛ"), Montenegro's Mist "ДЕО" vanilla device,
Tinex's pump sprays 237 ml, candles (mulled wine, rose, vanilla),
forest pine reed sticks.
Left: dm's OCR twins (dm already sits in the real product), Spar's
vanilla refill "second at 50%", Vero's two Active Fresh magnolia and
sandalwood devices, candles at 105/115/150 g.
Names: all 80 as "ЕР ВИК <product> <size>" / "AIR WICK <product> <size>"
(Plug-In Diffuser / Plug-In Refill / Essential Mist / Active Fresh).

Images: 12 of 23 imageless golds at 3+ chains; skipped where the scent
wasn't certain (jasmine device, magnolia, pumps lavender/fresh, candles,
mulled wine, gel sticks, vanilla duo pack).

## 068 Franck, 11 chains

franck.eu. Products: 97 → 66 (`ops/068_franck.json`). Brand note's old
"no producer found" line removed.
Merged: cappuccino boxes (8 sachets) under one product per flavour
whether a chain gives the total (144/148/160 g) or "8x18.5"; single
sachets listed at 18 and 18.5 g (Griotte, Fontana); Spar's "BOKS"
chocolate and coconut into the boxes; iced coffee 18 g ("ЛАДНО" at Dim,
Zur) and 16 g; Montenegro's 2in1 12 g; teas by flavour and weight
(Vero's "20/1" and Spar's/Zegin's sizeless listings, Tinex's cranberry
"55ГР" into 52 g); Montenegro's plain green tea moved out of green tea
with blueberry.
Left: Dim's and Zur's sizeless 2in1 and 3in1 (12 or 15 g? 16.5 or 18 g?),
Ramstore's 3in1 16.5 vs 18 g, Spar's/Zito's vanilla "18GR" vs 18.5 g,
Spar's Irish cream "8x18" vs 8x20 g, plain green tea sold as "ЗЕЛЕН" at
Kipper/Tinex inside green tea with mint, lemongrass 40 vs 60 g.
Names: all 66 as "ФРАНК <product> <size>" / "FRANCK <product> <size>";
"Крем За Кафе" corrected to "Крема Кафе" (the Crema blend).

Images: 11 of 12 imageless golds at 3+ chains (Crema 175 g skipped: only
the Rituali Crema and sizeless bags found).

## 069 Président, 11 chains

lactalismk.mk (Lactalis). Products: 106 → 89 (`ops/069_president.json`).
Merged: Salakis goat and sheep 330 g (Tinex, Stokomak), Bieno vacuum 1 kg
(Tinex "1КГ", Vero "КГ", Spar sizeless), processed-cheese slices "Тост"
(Vero, Tinex "КАШКАВАЛ ТОСТ", Zur) and "Сендвич" (Vero, Dim/Zur,
Montenegro "ЧЕДАР", Tinex "КАШКАВАЛ"), mixed kashkaval by cut (vacuum,
block "ШТЕКА" with Zito's block moved out of the vacuum, wheel), cow
kashkaval block, Tinex's sour cream 180 g, Brie wheel loose (Spar, Vero),
KAM's processed kashkaval 140 g.
Left: kashkaval sold by weight under several cut names that chains don't
keep apart (cow vacuum/cube/wheel/loose), Zito's two cow 2x300 g sets,
Tinex's classic vs original dairy spread 140 g, Vero's salted butter
250 g box vs bar.
Names: all 89 as "ПРЕЗИДЕНТ <product> <size>" / "PRÉSIDENT <product> <size>",
Salakis named on the white cheeses.

Images: 1 of 8 imageless golds at 3+ chains (butter 10 g). The Salakis and
kashkaval packs found are other markets' (Serbia, the Gulf).

## 070 Maggi, 11 chains

maggi.bg (Nestlé). Products: 97 → 80 (`ops/070_maggi.json`).
Aliases deleted: "МАГИНИ", "Магини" (glasses wipes, not Maggi).
Merged: Spar's listings into their products (stock cubes "6/1" = 60 g,
chicken stock 120/200 g, vegetable cubes 120 g, Würze 125 g, noodles 59 g,
chicken sesame cup 75 g, crispy chicken paprika), Dim's and Zur's beef
cubes "12/1" into 120 g, Ramstore's chicken noodles 59.2 g and curry cup,
Vero's sizeless 4 cheeses fix, Spar's "PILEŠKO SO PEČURKI 42GR" into the
Fix chicken with mushrooms, alpine soup 47 g (Ramstore, Zito, Spar's
"ALPSKA" moved out of the semolina dumpling soup).
Moved: Ramstore's teriyaki and sweet chili cups out of Vero's short-date
listings into the regular products.
Left: alpine soup 46 vs 47 g, Milanese 45/50/55 g, Bolognese 50/60 g,
broccoli and mushroom cream soups 52 vs 56/57 g, Tinex's clear soups
40 g, Stokomak's two Swiss 3x49 g listings, short-date ("КРАТОК РОК")
listings.
Names: all 80 as "МАГИ <product> <size>" / "MAGGI <product> <size>"
(Fix, Magic Asia, stock cubes).

Images: 10 of 19 imageless golds at 3+ chains; skipped German-only Fix
packs, Asian stock cube boxes and the seasoning bags.

## 071 Elmex, 11 chains

elmex.com (Colgate-Palmolive). Products: 83 → 46 (`ops/071_elmex.json`,
`071b_elmex_zegin.json`, `071c_elmex_duo.json`).
Moved: Viola's "protiv karies profes." out of Opti-Namel into Caries
Professional; Ramstore's "СЕНЗИТИВ ЦЕЛОСНА ЗАШТИТА" out of Sensitive
Professional into Sensitive Complete Protection; Viola's and Zegin's plain
"SENSITIVE 75ml" out of Sensitive Professional into Sensitive.
Merged: chains' wordings of one product (Professional / Профешнал,
Caries Protection Whitening, Complete Care, Sensitive + Gum, Ultra Soft
single / duo / trio, Super Soft single, Expert Precision sensitive and
caries brushes, kids paste 0-6, junior brush), Zegin's single listings into
the 75 ml products where Zegin had no other listing, and the duo packs.
Left: Zegin's sizeless pairs it lists side by side (Caries Protection,
Caries Professional, Complete Care), the two caries mouthwashes 400 ml
(Zegin in both), junior paste 75 ml vs "6-12 years" 75 ml (dm in both),
Ramstore's "за деца 75 мл".
Names: all 46 as "ЕЛМЕКС <line> <type> <size>" / "ELMEX <line> <type> <size>".

Images: 14 of 17 imageless golds at 3+ chains; skipped German/French-only
packs (Caries Professional, the second caries mouthwash) and the Expert
Precision caries brush (no clear match).

## 072 Teo, 11 chains

teobeauty.eu (Ficosota, Bulgaria). Products: 78 → 68 (`ops/072_teo.json`).
Moved: Zito's "ПЈУР КАМЕЛИ 800мл" out of Spar's Ultra Hygiene 800 ml into
Pure Camellia 800 ml; Montenegro's Milk Rich "СЕНЗУАЛ КЕАР 90 Г" out of
Delicate Care into Sensual Care.
Merged: Vero's "ЧЕРИ БЛОСОМ" bar into Bouquet Romantic (Zito: "ШЕРИ
БЛОС/РОМАНТИК"), Elixir avocado & almond 900 ml (Ramstore, Spar, Tinex),
Elixir grapefruit & lemongrass 900 ml (Spar's "pink grapefruit & lemon",
Tinex's "пинк грејпфрут"), Ramstore's Milk Rich honey, delicate care
(= Delicate Rose) and sensual care (= Sensual Dahlia) 400 ml, sensitive
400 ml, men's 3in1 shampoo.
Left: Kipper's "ДЕЛИКАТ/МЕД" and "СОФТ/СЕНСУАЛ" 400 ml (either scent),
Vero's colour-named pumps (жолт, син, аквариум), Vero's Maxi Lotus beside
Minerals & Lotus, Milk Rich Gentle Care vs Gentle Rose bars.
Not Ficosota but left on the brand (unclear maker): children's vitamin
cream 50/300 ml, acetone 80 ml, St. John's wort oil 50 ml.
Names: all 68 as "ТЕО <type> <line> <variant> <size>" / "TEO …".

Images: 7 of 8 imageless golds at 3+ chains (Elixir avocado 300 ml left:
no shot that shows the size).

## 073 Bic, 11 chains

eu.bic.com. Products: 92 → 76 (`ops/073_bic.json`).
Moved: Spar's "BIK 3 PINK LEJDI" out of Miss Soleil into Pure 3 Lady Pink;
Ramstore's "ФЛЕКС3 СЕНЗ Б3" (3 razors) out of Montenegro's Flex 3
Sensitive cartridges into Zur's Flex 3 Sensitive 3 pcs; dm's "Ј3 СЛИМ
ДЕКОР" lighter out of Slim Matt Colour into dm's Slim Decor.
Merged: Ramstore's "БИГ КЛАСИК СЕНЗИТИВ 1/5 ОРАНЖ" into BIC 1 Sensitive
5 pcs, single 3 Sensitive razors, 3 Sensitive 4+2, 3 Sensitive 6 pcs
(dm, Tinex), Flex 3 Comfort single (Tinex), Vero's Flex HC into Flex 3,
Miss Soleil singles and colour, Pure 3 Pink single (Tinex), Miss Soleil
Sensitive 3 pcs (Ramstore), Soleil Click 3 razor + 4 (dm), Soleil Click 3
Sensitive + 2 (dm) and cartridges 4 (dm), Soleil Click 5 cartridges
(Montenegro), Soleil Escape lavender 3 pcs (dm's two OCR readings).
Left: bonus packs (4+2, 3+1, 5+1) apart from plain ones; Tinex's three
Soleil Click 3 listings (Ц4, Б4, cartridge Б4); Flex 3 HC "1/10" vs
Flex 3 Comfort (dm and Zito in both); Spar's two Hybrid 3 Sensitive B4.
Names: all 76 as "БИК <line> <type> <count>" / "BIC …".

Images: 7 of 8 imageless golds at 3+ chains (Miss Soleil Colour single
left: colours vary).

## 074 Avaks, 11 chains

andros.com.mk (Andros, MK). Products: 79 → 57 (`ops/074_avaks.json`).
Split: Dim's and Zur's degreaser "500МЛ+250МЛ" bonus bottle out of the
plain 750 ml.
Merged: Tinex's "за отпушување на цевки" and Zito's "ЦЕВОМИЛ" into
Cevosan 1 l, dm's OCR twins (parquet 750, carpets, antibacterial bathroom,
sanitary 0.5/0.57, hob cleaner, abrasive), Dim/Zur's "1/1 паркет и
ламинат" and dm's 1000 ml into parquet & laminate 1 l, leather cleaner
(dm, Vero), sanitary pump 500 ml (Dim, Zur, dm, Vero's "купатило"), its
refill (Dim, Vero), inox 750 ml (Ramstore), multi cleaner / universal pump
500 ml, dm's "против дамки" into the stain remover, glass refill 750 ml,
steel wool, WC stick refill.
Left: Vim 850 g beside 800 g (Ramstore lists both), oven & grill 550 ml
(Ramstore lists 500 too), Vero's plain dish liquid vs Montenegro's apple.
Names: all 57 as "АВАКС <product> <size>" / "AVAKS …".

Images: 4 of 9 imageless golds at 3+ chains; no Avaks pack found for Vim,
disinfectant, multi cleaner, liquid abrasive; WC gel pack unclear.

## 075 Libresse, 11 chains

libresse.com (Essity). Products: 82 → 70 (`ops/075_libresse.json`).
Moved: Viola's "so slim/32" liners out of Ramstore's normal 32 into Slim
32; Vero's "МАКСИ НОЌНИ ДУО 2Х10" out of Maxi Goodnight (sizeless) into
Maxi Night Duo 20; Vero's "НАТУРАЛ ДУО 20/1" out of Normal Duo 20 into
Natural Duo 20.
Merged: Normal Duo 20 (Tinex, Viola, dm's second OCR reading, Vero's
2x10), Natural Duo 20 (dm, Ramstore), Spar's Invisible Normal 10, Viola's
Super Duo 16, Night Ultra Large 16 (Vero 2x8, Ramstore's "УЛТРА ЛАЈТ 16"),
Tinex's night 10 into Maxi Night 10, dm's junk "НЕГА НА ТЕЛО …" Ultra Long
12, Montenegro's Classic Super Duo.
Left: bonus packs (10+4, 8+4, 9+3) and gift packs; Zegin's sizeless
listings (codes cut off) where Zegin already sits in the counted product;
dm's and Viola's second night-large 8 listings; Spar's two Ultra Long 8.
Names: all 70 as "ЛИБРЕС <line> <type> <variant> <count>" / "LIBRESSE …";
Ramstore's "НОРМАЛ УЛТРА 4ММ 10" renamed from "Classic Normal 9".

Images: 7 of 10 imageless golds at 3+ chains (Invisible Super Duo 16,
Invisible Normal 10 and Slim 64 left: no matching pack).

## 076 Vegeta, 11 chains

vegeta.com/mk (Podravka). Products: 78 → 68 (`ops/076_vegeta.json`).
Split: Montenegro's "ОРЕВ МУСКАТЕН МЕЛЕН 38 Г" (ground nutmeg) out of
Cayenne pepper 38 g.
Merged: Tinex's turmeric 44 g and cinnamon 45 g, Spar's sizeless risotto,
Pikant 100, dill leaves 18 g, ground garlic 50 g and Twist crispy potatoes
30 g, Montenegro's ground black pepper 100 g, Tinex's grinder 42 g, whole
black pepper 15 g (Ramstore's sizeless sachet, Zur).
Left: Veget's chickpea/lentil chips (Ramstore, 4 products): another brand,
no brand row for it yet; Tinex's "ЦРН БИБЕР СО МЕЛНИЦА 45 ГР" (no such
grinder size); Stokomak's sizeless "сладок пикантен".
Names: 64 as "ВЕГЕТА <line> <product> <size>" / "VEGETA …" (Natur,
Maestro, plain Vegeta as "Додаток За Јадења"); the chips keep their names.

Images: 4 of 7 imageless golds at 3+ chains (garlic, Mediterranean mix and
turmeric 110 g left: pack size unclear).

## 077 Labello, 11 chains

labello.com (Beiersdorf). Products: 80 → 62 (`ops/077_labello.json`,
`077b_labello_duo.json`).
Moved: Viola's "lip care Cherry 4,8g" out of Hydro Care into Cherry.
Merged: Tinex's cherry, classic and Disney princess strawberry/watermelon
singles; dm's Bridgerton OCR twins with Ramstore's/Vero's (rose meringue,
blackberry pie, peach tea); Spar's Disney princess vanilla buttercream and
cherry apple, hydro care; Zegin's Disney hydro care ("PAJO"), overnight
and Original Duo; Tinex's Beauty Pink 5.5 into Caring Beauty Rosé; Viola's
medical; dm's Hyaluron Plus pink into Vero's Hyaluron Moisture Pink.
Left: Zegin's code-only listings (85071, 85235, 88069, 88071, Forest,
Minnie, Mickey) where Zegin already sits in a counted product or the code
is ambiguous; two watermelon 4.8 g products (dm and Montenegro list both);
Montenegro's two Pearl & Shine listings (same code 85028).
Not Labello but left on the brand: Vero/Ramstore/Spar "МЕЛЕМ" 4.5 g lip
ointments, Spar's "BON LIP", Montenegro's "ДЕТСКО 059 АИМА".
Names: all 62 as "ЛАБЕЛО <variant> Балсам За Усни <size>" / "LABELLO …".

Images: 12 of 14 imageless golds at 3+ chains (Medical and Caring Beauty
Rosé 5.5 g left: no matching pack).

## 078 Polimark, 11 chains

polimark.net (Serbia). Products: 73 → 58 (`ops/078_polimark.json`,
`078b_polimark_ketchup.json`).
Split: Ramstore's "КЕЧАП ТОМАТО-БЛАГ КЕСА 90ГР" (another brand's
ketchup) out of mild ketchup 90 g; then Ramstore's and Tinex's mild pouch
90 g merged in.
Merged where chains print the same pack in g or ml: Junior ketchup 300,
mild ketchup 500 (Zito's ml), cooking cream 200/500/1000, mayonnaise
Delikates 90 (Tinex), 45 (Montenegro), 650 jar (Ramstore), light doypack
300 (Tinex), Zur's 500 ml and 500 g plastic into the matching 500 ml jar
and 500 g bottle, fine mustard jar 500 (Ramstore, Vero), tartar 300 (Zito's
doypack), peeled tomatoes 400 g (Zur, Vero).
Left: mayonnaise 500 ml jar vs 500 g bottle (Ramstore/Tinex/Vero sell
one each, Zur both), fine mustard 500 jar vs bottle, Zito's 617 g, light
280 vs 300 ml doypacks, Tinex's sizeless-type "СЕНФ 500ГР".
Names: all 58 as "ПОЛИМАРК <product> <pack> <size>" / "POLIMARK …".

Images: 4 of 5 imageless golds at 3+ chains (Pemi soy sauce left: no
pack shot).

## 079 Lino, 11 chains

lino.eu (Podravka). Products: 72 → 59 (`ops/079_lino.json`).
Merged: baby biscuit 140 g (Montenegro/Spar/Tinex "КЕКС"/"БИСКВИТИ"),
baby flips 25 g (Zur), baby flips with carrot 25 g (dm, Vero), fruit with
whole grains 190 g (Vero twin, Spar), apple-mango-biscuit 190 g, Crunch 500 g
(Ramstore), milk desserts 2x100 g with the 200 g listings (semolina,
biscuit with dm's, chocolate, pear-apricot), Mami Starter set (Ramstore).
Moved (`079b_lino_crunch.json`): Vero's "КРАНЧ ДУО 225Г" sat in plain
Crunch 225 g and its "КРАНЧ 225ГР" in Crunch Duo; each went to its own.
Left: short-date ("КРАТОК РОК") listings, Zegin's second listings of
Vanilino, baby biscuit, Medolino Junior and semolina dessert (Zegin is
already in the main product), Njami 275 g vs 275+25 g bonus, Vero's two
white-cream pillows 250 g, Spar's two apple-plum 190 g (with and without
semolina), pear 130 vs 190 g.
Names: all 59 as "ЛИНО <product> <size>" / "LINO …"; "Кашичка" = Puree.

Images: 6 of 10 imageless golds at 3+ chains (apple-plum with semolina,
fruit with whole grains, Crunch 500 g, white pillows 500 g left).

## 080 Finish, 11 chains

finishdishwashing.com (Reckitt). Products: 72 → 51 (`ops/080_finish.json`).
Moved: Spar's "SJAJ 400ML ЖOLT" (yellow = lemon) from regular rinse aid
into lemon; Spar's "PLAV" (blue) then merged into regular.
Merged by line and count, chains not overlapping: Quantum All in 1 lemon
120/18/77/90, Ultimate lemon 100/25, Ultimate Plus 48/14, Power 40, All in 1
Max 85 and lemon 27 (Vero, Zito, Zur), Quantum Max 36 (Zito's bag),
rinse aid regular (Zito) and lemon (Zur), machine cleaner regular (dm, Zur,
Vero's "РЕГ. 250Г") and lemon (dm, Ramstore), Citro Fresh (Zito).
Left: Zito's and dm's line-less "ТАБЛЕТИ ЛИМОН 25/70", Ramstore's two
Ultimate 70 listings (`329fc9ed`, `64ae483f`), Spar's two Ultimate 65,
Dim's two Ultimate 100, Spar/Zito plain machine cleaner 250 ml, Quantum
counts sold at one chain (30, 50, 56, 60, 72, 100), All in 1 Max regular 27.
Names: all 51 as "ФИНИШ <line> Таблети <variant> <N>ком" / "FINISH …".

Images: 9 of 12 imageless golds at 3+ chains (Quantum 77, Max gel regular
600 ml, All in 1 Max 27 left).

## 081 Tikveš, 13 chains

tikves.com.mk. Products: 82 → 70 (`ops/081_tikves.json`,
`081b_tikves_rakija.json`).
Split: Tinex's Bela Voda Terroir red out of the white (new `a3f0a45f`);
Ramstore's yellow rakija 0.7 l + 2 glasses (gift set, new `59d269be`).
Moved: Zito's plain Traminec 750 ml out of Spar's Luda Mara Traminec into
Traminec Classic; Tinex's Chardonnay Classic into Chardonnay 0.75 l; Tinex's
yellow rakija 40% 0.7 l (no box) into yellow rakija 0.7 l.
Merged: Smederevka 1 l (Dim, Zur), Temjanika Classic 187 ml, Liksa VS and
VSOP (Vero, Amaro), Vase de Pierre red (Tinex), Domaine Lepovo Grand Cuvée
(Amaro, Spar), Terrasses à l'Ombre (Amaro), Rosé Classic 0.75 (Tinex),
Fontaine du Sud (Amaro), Vranec-Merlot (Amaro), Montenegro's "ТИКВЕШКО
ЦРНО 3Л" into the red bag-in-box, VS yellow rakija 45% (Ramstore, Tinex).
Left: Ramstore's and Zur's comma/dot twins (Temjanika 187, Chardonnay),
Zito's colourless Vase de Pierre, Vero's Smederevka + water set (Vero is
in the main set), Gordon 2 l bag-in-box and Spar's red 2 l, Spar's
Alexandria Cuvée 187 ml (Aleksandria was split off as its own brand).
Names: all 70 as "ТИКВЕШ <wine> <colour> Вино <size>" / "TIKVEŠ …".

Images: 1 of 3 imageless golds at 3+ chains (Le Coq Rosé and Traminer
187 ml left: no matching bottle).

## 082 Osogovski, 13 chains

jogomerkur.mk (Jogo Merkur). Products: 67 → 66 (`ops/082_osogovski.json`).
Already clean: cheeses split by milk, vacuum / loose / tub / wheel / pie /
triangle, and the chains agree.
Merged: Spar's "URDA KRAVJA SO PIPERKI 1/1 KANTA" into urda with peppers
1 kg.
Left: Vero's two sheep Exclusive 850 g listings ("ЈОГО" and "ОСОГОВСКО",
`11b12904`, `3e2b2dbc`), Stokomak's "БИЕНО КАНЧЕ 800" and Vero's "КАШКАВАЛ
ОВЧИ ПИТА" (no brand printed; left where they sit).
Names: 8 fixed (tub, Exclusive, urda, sour cream, salted butter).

Images: none added; the 2 imageless golds at 3+ chains are counter cheese
(kashkaval wheel vacuum, mixed kashkaval loose).

## 083 Fructis, 11 chains

Garnier Fructis (L'Oréal). Products: 68 → 51 (`ops/083_fructis.json`,
`083b_fructis_mask.json`).
Split: Spar's plain "MASKA ZA KOSA FRUKTIS 320ML" out of Grow Strong Bomb
(new `54f9b052`), then Spar's "320ml BOMB GRO.STR." merged in.
Merged: SOS Repair conditioner 200 (Ramstore, dm), Grow Strong conditioner
200 (Spar's "PROTIV OPAGANJE", Vero's "ГЛОЅ СТРОНГ"), SOS leave-in milk
400 (dm/Viola's "SOS cream"), Grow Strong leave-in 400 (dm's "КРЕМ ГРОУ"),
Aloe leave-in 400 (dm's Aloe Hydra Bomb cream, Vero's "КРЕМ АЛОЕ ЛИВ ИН"),
Hair Food banana mask 390 (dm OCR twin, Viola), dm's SOS treatment OCR
twins, SOS Keratin filler 200 (Tinex), SOS Keratin 10in1 spray 150,
orange+biotin shampoo 400, Hair Food pineapple and banana shampoo 350 (dm,
Vero), SOS Repair shampoo 400 (dm, Viola, Zito), Grow Strong shampoo 400
(Ramstore, Viola's "10in1").
Left: Zegin's sizeless listings, Vero's two Grow Strong shampoo 250,
Spar's "ZA OBOENA KOSA 400", Kipper/Spar's plain hair milk 400, Spar's
"BEZЖIVOTNA KOSA" conditioner, Viola's citrus shampoo.
Names: all 51 as "ФРУКТИС <line> <product> <size>" / "FRUCTIS …"; the
maker word Garnier dropped, dm's pineapple conditioner no longer called
Botanic Therapy charcoal.

Images: 8 of 12 imageless golds at 3+ chains (Grow Strong and Aloe shampoo
250, SOS shampoo 250: size can't be told; cocoa mask: other-market packs).
