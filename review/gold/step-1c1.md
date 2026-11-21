# Gold review step 1c1: exactly 4 chains, first half

Release: `review-gold-1c1-img2` (dump `smetka-20261121T152905Z.dump`). The
earlier `review-gold-1c1` and `review-gold-1c1-img` are the same review with 8
and 22 images. Built on the
new baseline `db-2026-11-21` (`smetka-mk-shared-20261121.dump`). Reviewer
`…c1a1`, model `claude-opus-5-5`. List: the README query with min = max = 4,
`n = 1375`, `skip = 0`.

## Counts

| | |
|---|---|
| Gold reviewed | 1,375 |
| Verdicts | 1,340 new: 1,192 ok, 87 wrong, 61 unsure. The other 35 already had a review and were kept as they were. |
| Gold rows changed | 706: 599 names, 443 English names, 4 brands, 6 categories, 5 sizes/units |
| Silver rows fixed | 49 (38 brand, 11 category) |
| Members flagged (`REVIEW: not this gold`) | 116 |
| Same-product pairs | 15 |
| Out of scope | 0 |
| Images added | 92 (8 from silver URLs, 84 from two later searches) |

The name fixes include the usual unit pass, 431 names in all:
- `гр`→`г`, `100 мл`→`100мл`.
- Comma decimals become dots.
- `N/1` and `N Парчиња` become `Nком`; in English names they become `N pcs`.
- Pack sizes keep the Latin `x`.

English names now use the real brand spelling (ZYN, AIR WICK, EUROVAFEL,
KOTÁNYI, ŻOŁĄDKOWA, KNJAZ MILOŠ), with doubled words removed (`CALZONA
Calcona`, `KARUZO Caruso`). Chipsy's naming and its shrunk packs are left as
they were.

All 87 `wrong` are gold with flagged members; each note gives the count, and
the silver reviews say why.

## Main problems

- **Second grade (РЕФУС) mixed with first grade, both ways.** Zdravje Radovo
  kashkaval and mixed cheese, Irko, Cardinale cheddar, Kosiljak loin,
  Zlatiborac neck, red potatoes.
- **Packaging and format.**
  - Kozhuvchanka cans sat with the 0.33l glass bottle.
  - Izvorska glass sat with the Junior sport-cap bottle.
  - Illy E.S.E. pods sat with the Iperespresso capsules.
  - A Colgate duopack sat with a single brush.
- **Variants merged.**
  - Elmex Complete Protection under Sensitive + Gum.
  - Elode J'aime under So Lovely.
  - Capri-Sun Zero under the plain one.
  - Kim Delikates under the light mayonnaise.
  - ZYN 1.5mg under 3mg.
  - Kraš Petit Beurre under Domaćica Multigrain.
  - Colgate Max Clean under Max Fresh.
  - Buns chocolate rolls under vanilla.
- **Sets and bundles.**
  - La Rive Cash EDT + shower gel sat under EDT + deo.
  - Gillette Mach3 handle + 5 cartridges sat under Start + 3.
  - A Kroko mix with 80g of sesame crackers added was in with the plain mix.
- **Names that didn't say what the product is**, such as `Засладувач`,
  `Жица За Чистење` and `КИТ КАТ`. These got the brand the raw text names:
  Галилео, Перекс, Фино, Боунс, Корн Продукт and Кенди.
- **Generic non-products grouped as one gold.** These are marked unsure, not
  wrong:
  - Lighters, lipsticks, medium baskets, first aid kits and glass wipers.
  - LED mirrors, floor sponges and shopping trolleys.
- **Images.** Only 19 imageless gold had a silver image URL. I used 8. The
  other 11 returned 403, showed another variant or size, or were marketing
  banners.
- **Image search afterwards: 14 more of 959 imageless gold.**
  - GS1 Macedonia catalogue: 429 barcodes, 12 registered, 3 exact
    (Gurmano Luta zakuska, Vitanez, Alkaloid green tea duplex).
  - Maker shops: 8 from carnex.rs and 2 from tikves.com.mk (Kumova
    Traditional and Bela). evit.mk gave 1 (Becutan almond cream 200ml).
  - Kumova Žolta 0.1l was skipped because the photo shows the 0.7l bottle.
  - Most other maker sites expose no catalogue.
- **Second search: 70 more.**
  - dm.hr and dm.rs, crawled by brand for 127 brands:
    - 38 exact barcode matches out of 55.
    - 13 matches by name, out of 223 candidates for 130 gold.
  - vitalia.com.mk: 12. larive-parfums.com: 7 (five deodorants, two perfumes).
  - Skipped:
    - "NEW" printed on the only image: Garnier, Colgate, Ariel and three
      Vitalia packs.
    - dm's disclaimer strip baked into the image: several Garnier products.
    - Size differs: Vitalia jam, millet and chia.
    - Variant differs from the gold.
    - Gift sets.
    - Images under 300px: Imlek.
- **Not covered.** The earlier image task already tried Konzum, Ananas and
  Open Food Facts on 827 of these gold. That leaves about 790 imageless,
  mostly MK-only brands that have no online catalogue: Vitaminka, KIM,
  Zbregov, Zlatiborac, Vemilk, Bako, Vegeta sachets and others. The
  Serbian and Croatian price tables are empty in this baseline, so they gave
  no barcode matches.

## Same product (on the one that should go)

- `a2f01314` ЏЕЈМСОН Виски 700мл + 2 Чаши → `f5ba2875`: Jameson 0.7l with two glasses.
- `fa7dff83` АБСОЛУТ Водка 0.7л → `0f8e240e`: Absolut Blue is the original.
- `0f31948d` АУТАН Спреј Тропик 100мл → `d68efe7c`: Autan Tropical spray 100ml.
- `e6234b39` / `63dd293c`: both are the Bref Power Active Lemon duo pack (2x50g).
- `8af041d6` / `43247d66`: Bučen Kozjak mixed cheese, vacuum, by the kg.
- `3af533bb` / `68f168a5`: Vemilk mixed white cheese РЕФУС, vacuum, by the kg.
- `bac1b819` / `109c5e10`: Garnier Botanic Therapy Avocado conditioner 200ml.
- `c985079f` / `4ff40fe1`: Glade spray Berry 300ml (V24/V25 is the pack edition).
- `4dae7bf4` / `037089d2`: Gliss Full Hair Wonder express conditioner 200ml.
- `4dd86fa8` / `67ae0ed8`: Grand Kafa instant 3in1 20g.
- `8c12cafe` / `f51b618a`: Dove women's deo spray Original 150ml.
- `f4a7b296` / `61918306`: Elode So Lovely 100ml.
- `6304ed89` / `c7c9aa88`: Zdravje Radovo cow kashkaval by the kg (vacuum).
- `251b3f36` / `f6afdbc1`: Intesa Extra Strong hairspray 300ml.
- `d6035e7c` / `1be8d46d`: Carnex chicken pâté pikant 75g.

## Unsure

Besides the 15 pairs above, 46 gold carry a `REVIEW:` note:

- **Mixed or generic products:**
  - `097a1c93` LED mirror, `05fbdf03` floor sponge, `04bf3496` glass wiper,
    `4601ab40` alarm clock, `d1e51693` shopping trolley.
  - `bae11f36` lighter, `56a46fa9` lipstick, `77083a65` basket,
    `1a3fd006` first aid kit.
  - `595c812b` caraway 10g (Ким is the spice, not a brand).
  - `7b2ef9ce` glass baby bottle, `65bf8b2f` magnesium flakes,
    `71b56002` ashwagandha.
- **A member may be another line:**
  - `9abcea07` Jadran wafers, `978de14e` Jumis soup, `435e8604` Bako mix,
    `4b38f58a` Bovin Barrique.
  - `eeabbbdd` Boss Soft, `7eec2877` Bref 10x, `c68f98b1` Vademecum,
    `10b9488e` Viva nectar or juice, `2423ee22` Vileda Crystal.
  - `6ae6bb73` Divella, `7115f1b7` Extreme Blue Style or Stylish,
    `b27e2c24` Mach3 Charcoal.
  - `03b8782a` Karelia, `c5f93133` Carte d'Or, `d5b886a1` Colgate 3D,
    `57c467ce` and `5122ac72` Colgate whitening pastes.
  - `e60526fa` Jaus buns, `c9efaa8d` Amadori, `9da278b1` Kisko 5%/6%.
- **Pack or size unclear:**
  - `2e82a56e` Jacobs Milka 18g, `5f8f794f` Ave salami 600g,
    `c443a792` Avent bottle, `542d5f07` Alpi milk.
  - `3d05ea78` Bic 3 Sensitive, `ad80f094` Biovet strips,
    `22fa7b7b` Danai 9%, `31c12419` Danai 6%.
  - `7724a27f` and `319688b4` Zafir cakes, `21155f37` Lucky Strike Amber.
- **Grade mixed:** `356afd94` Bako sunflower seeds; `3f2e1f92` and
  `6665134d` Vemilk (vero reads РЕФ).
- **Maybe a duplicate:** `24234141` Bekutan foam (`6bf7b5db`).
