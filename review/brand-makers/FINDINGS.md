# Brand makers review: findings for the owner

Things the per-batch `decisions/batch-NN.jsonl` lines can't express, or that
span several batches. Each decision line's `note` still holds the
brand-level detail. Covers batches 01–42 (all).

## New companies declared in more than one batch

Each `new_company` key below appears in several decision files. Create it once
and point every `new:<key>` at it.

| Company | Batches |
|---|---|
| Frutex | 01, 03 |
| Sisma | 02, 05, 06 |
| Izvor Vadin | 02, 04, 07 |
| MBWS | 03, 13 |
| Dilexa | 03, 09 |
| Žito Leb | 04, 09 |
| Albus | 04, 10 |
| Sazerac | 08, 11 |
| Medis (MK, distributor) | 13, 15, 16 |
| JGL (Jadran Galenski Laboratorij) | 14, 20, 21, 23, 24 |
| STADA | 15, 16, 23 |
| Engelhard Arzneimittel | 16, 23, 24, 25, 32 |
| Bausch + Lomb | 24, 25 |
| Nava | 24, 25 |
| Fratelli Branca | 35, 39 |
| Augusto | 35, 39 |
| Fipko | 20, 24 |
| Trimeks | 17, 24 |
| Alcon | 21, 23 |
| URSAPHARM | 21, 23 |
| Dietpharm | 15, 18, 22 |
| Pharmas | 16, 22 |
| Labo International | 19, 20 |
| Dabest 1985 | 19, 30 |

- **Medis Slovenia vs Medis MK.** `medis-si` (batch 14, Defendyl's owner)
  is Medis Slovenia; `medis` is the MK distributor. They may be one group.
- **Pharmas.** Batch 16 made it Uriroyal's maker; batch 22 made it
  Makulin's distributor in Serbia.

## Existing companies that need a look

- **Vindija** is in `companies.jsonl` twice (`b793e2c7`, `df6077b2`).
- **Aura** (`d1b88d95`) has no country. Its site says Aura Makedonija.
- **Galafarm** (`0e054fd9`) is listed in North Macedonia, but Citrogala's
  website is galafarm.rs (Serbia). Check that they are one company.
- **Possible Galafarm brands** (batches 20 and 22), only on names, codes or
  one raw text: GalaHealth, Galapro, Babygal, Reumagal, Tecna.

## Brands to merge or split

- **Merge:** Johnson & Johnson (18) with Johnson's Baby (19). Both are
  Johnson's Baby lines and both went to Kenvue.
- **Polmlek (34) and Warmia (37):** Warmia is a Polmlek cheese, so Polmlek's
  brand should take the new Polmlek company too.
- **TRIMEKS (17): split.** Trimeks is a Skopje shop (vitamini.mk), not a
  brand. Its 67 products are NOW Foods and Nutrex Hawaii (Bioastin, Hawaiian
  spirulina). No listing moves were written, because the checker only takes
  listings from the batch's own brands. The NOW brand id is `0f80c6eb`
  (batch 26 gives it the maker NOW Foods). Berry Dophilus (23) is NOW's too.
- **Pure Air (18): split.** Only the Ramstore room fresheners read
  "ПЈУР ЕР". The 26 Žito rows read "ПЈУР" (Pure): diapers, wipes, softener,
  soap, shampoo, masks. They look like Žito's own label.
- **Fipko (20)** is an MK importer (York, Colombo, Coronet, Masta), not a
  brand. Colombo (22) is one of the brands it imports.
- **Nelt (38)** is a Serbian/MK distributor's name, not a brand.
- **Licensed character names (39–41):** Ben 10, Marvel, Disney Princess,
  Masha and the Bear, Cocomelon, Labubu, Snoopy, Ninja Turtles, PJ Masks,
  Super Mario, Superman, Popeye. These name no maker; each product's
  maker is someone else.
- **Elseve Plump Hyaluron (40)** is an L'Oréal Elseve line; merge into Elseve.
- **Glitzi (21)** is a Vileda line. Vileda (`9424b20f`) already has
  Freudenberg as its maker.
- **Possible links seen earlier:**
  - Joytop (05) looks like Bonart's (12).
  - Quickbury raw texts also say "ЈАУС".
  - Milibrod may be Neda's.
  - Pamita may be Pami.
  - Pau may be Quick Pau.
  - Elka appears on Daili croissants and on olives.
  - Full (22) and Full Ozoner (15) are both room fresheners.
  - Le Kuk (32) is probably A. Le Coq, like Le Coq (21).
  - Blanco Cheza (15) looks like Blanco (06).

## Probably a chain's own label

`brands.jsonl` has a `store_brand` field. These brands aren't flagged, but
their listings point to one chain.

**Only at DIM and Žur Market, with identical texts (208 brands).** If the two
chains are one group, these are probably its labels:

| Batch | Brands |
|---|---|
| 17 | Top |
| 18 | Twisty, Papillon, Salty, Ani Komerc |
| 19 | Dr. Benner, Panda, Profi, Coco Nat |
| 20 | Ranch, Teh, Tremnik, Zorex, Grandmes, Kare Komerc, Lexus, Kalin, Minicco, All Natural, Sviso, Vinarija Ilievski |
| 21 | Chocopak, Dan Milk, Sante Juice, Slovin, Cattos, Jokade, La Pasta, Nice Ice, Feldi, Bellena |
| 22 | Wolpertinger, Elbebek, Capicua, Klasi, Rina, Snegulka, Tener, Yezhiki, Eco Zona, Zolotoi, Kaiserwin, Manela, Otto von Schrøder, Tandoor, Arni, Bio Zen |
| 23 | Go Choco, Dimsa, Kityus, Luxory, Moe Maslinče, Mr Fisherman, Naš Leb, Okop, Power, Rito, Al-Go, Arrivo, Aspor, Bella Serrata, Viva Fruity, VRG, Giana, Gofit, Deli, Dresdner, Dua Drink, Marques Del Turia, Milky, Neveks, Olivelo, Padex, Parodont Activ |
| 24 | Soft King, Thron, Schare, Aqua Plus, I Love My Cat, Babado, Bananita, Biomax, Bifesta, Blefs, Bombo, Vitaful, Gelatissimo, Grandoro, Grazioso, Grosmeister, Dark Cafe, Datur, Degusto, Don Cornelone, Dr. Fruit, Eko Dom, Emi Media, Zainini, Insomnia, Kafe Ce, Colotis, Kondi Mak, Košutnjak, Cucina, Cookies & Dreams, Leskovac, Maxi Matic, Minties, Mis F, Parhlan, Pit Power, Polipak, Pompom, Premium Light, Rollo, Sandra, Tipitop, Toi Moi, Frutavit, Cedrob |
| 25 | Choco Santa, Shimmer, Just Cafe, A60term, Arist, Artur, Askania, Asti, B&M, Balkana, Barenheim, Baron de Rivero, Butterfly, Beazpiner, Bim Bom, Brasmar, V Safe, Walker, Vočko, Garneli, Graf Artos, Grunhof, Gurmeta, Deer, Dorty, Eurobiskvit, Žaki, Zlati, Ideal Casa, KM Company, Kabis, Calm, Karlina, Karlini, Carroll's, Kajzerica, Killa Angels, Kronbrau, Lindener, Macedonian, Max Secko, Maršbon, Million, Mozaik, Montare, Moonleh, Mr. Fish, Multiplex 3, Nickov, Oka, Pilsator, Pipilon, Pozzi, Prague Rocks, Red Cake, Rendi, Repetito, Rainbow, Ribel, Royal Cake, Sanjo, Skin Science, Sladokrem, Smile, Spencer, Super Woods, Super Oranj, Tapas, Tom Tom, Tons Form, Toys, Unija, Fine Duo, Firestarter, Fiona, Frankfurter, Fruit Tree, Fumah, House Hold, Highland Reserve, Highlands Friends, Hommie, HYU, Čistko, Choco Tartin, Šampanjel, Sheik, Schlossbacher |

Some of these are real third-party brands, so check before flagging:

- Papillon was matched to Papillon Global AS.
- Deli (23) was matched to Deli Group, China.
- Some batch-24 names are known third-party brands (Cedrob, Bifesta,
  Košutnjak, Minties).
- Batch 25 has real makers among them: Fiona (Linker Group, Tetovo),
  Pilsator (Frankfurter Brauhaus), Brasmar.
- So far these chains' exclusives are mostly imports and small MK labels, not
  one own label. The pattern looks like the shape of the two chains' catalogue,
  not proof of an own label.
- Wolpertinger, Kaiserwin and Otto von Schrøder may be imported beers.

**Mostly at one other chain:**

| Chain | Brands |
|---|---|
| Kipper | Ada (18), Hello (28), Yellows, Fugano (29) |
| Stokomak | Del Gusto (29) |
| Montenegro | Monteverde (18), Sarp (19), BF, Hans, Nutrilend, Sunrise (29), Moj Budžet (34, "my budget"), Elida (35), Montenegro (38, the chain's own name). The chain is company `96222a67`. |
| Ramstore | Princip (19) |
| Tinex | Moja Pekara (27): 54 breads, "my bakery"; Königlich (28): 46 cleaning products |
| Spar | Duo Food, Smit Gastronom (28), Kreativ (30): ready meals and salads, maybe deli suppliers. Dabest (30) is one: Dabest 1985. |
| Vero | Belle France (27): the French buying group CABF's label, which Vero imports |
| Žito | the "Pure" rows now under Pure Air (18) |

## Not one brand

These names cover unrelated products, or are a generic word, a place or a
breed. They probably need their listings re-branded rather than a maker. The
note on each brand says what's mixed.

| Batch | Brands |
|---|---|
| 14 | Solingen (a town), Negotinski (a town), Smojmirsko (a village), Master, Silk, Bela Dona |
| 15 | Aria, Ege, Pietra, Maria (a biscuit type) |
| 18 | Confidence: 2 Ramstore hair-removal rows are a different Confidence |
| 19 | Hair Care (a generic phrase), Natura Siberica (one pet-accessory row) |
| 20 | Black Angus (a breed), Tisue ("tissue"), Minies |
| 21 | Val, Fruts, Hibiz, Vinum, Bum |
| 22 | Luna, Mach, Mim, Kose, Tapis, KTA, Full, S&M, Sun Care, Batman, Battery |
| 42 | Fashion Coods (like Coods, 35); Shu Red Shu EDP (a product name) |
| 35 | Baha Dish (bedding and towels), Coods (perfume and nail polish) |
| 34 | Mesara ("butcher's", a generic word) |
| 32 | Lka, Makedonski (a generic word) |
| 31 | Full Plate, Stimee, Bliss, Mexik |
| 27 | Karapetkovski: a produce supplier's name on 70 fruit and vegetables at Žito |
| 23 | Efekt, Perfect, Quik, San Slim, Squid, Filo, Farma, Eukaliptus (a flavour) |

## Website fields that look wrong

- **Solingen (14):** solingen.de is the city's site.
- **Alberto (20):** points to Ascania FMCG (Ukraine). The listings are
  "Alberto Taccini" perfumes.
- **Atomic (20):** an Instagram page.
- **Citrogala (15):** galafarm.rs. See Galafarm above.
- **Cohiba (23):** cohiba.com is General Cigar's US Cohiba. The Cohiba sold
  in MK is the Cuban one (Habanos).
- **Mounter (23):** mounter.eu sells glues and sealants (Proxy Ukraina), but
  the listings are mustards. It is set as the maker but flagged.
- **Favorit (24):** points to vestel.com, which shows no Favorit product.
- **Baš, Zielona Budka (24):** Facebook pages.
- **Alfa (31):** Alfa Pastry (Greece), but the listings are gauze and medical aids.
- **Kalogiros (29):** a greengrocer in Crete, probably not the olive packer.
- **Silel (29):** TITANIA Fabrik, which shows no Silel brand.
- **Elle (35):** elle.rs is the magazine, not the perfume maker.
- **Massimo (36):** a Bauer page on benross.com; the listings are croissants.
- **Neon (36):** stabilo.com; the listings are denture boxes.
- **GB (37):** justerinis.com's J&B Rare page.
- **New Essentials (39):** a Eurofarm pharmacy product page.
- **Brasso (39):** thebrasso.com, an Amazon affiliate site.
- **Mia Mari (23):** points to Vajomag, an MK importer that is also a brand
  in this batch.

## Strong leads left as unknown

These are well-known owners, but no page was read to confirm them, so the
decision lines say `unknown`. A quick check would settle each one.

| Owner | Brands |
|---|---|
| Habanos | Romeo y Julieta, Montecristo, Guantanamera (22), Cohiba (23) |
| Imperial Brands | Golden Virginia (16), VegaFina (21) |
| HBI International | RAW (19), Juicy Jay's (20) |
| Abbott | Prosure (22), Brufen (21) |
| Sandoz | Ketonal (15), ACC (22), Exoderil (16) |
| Boehringer / Opella vs STADA | Buscopan (23): set to STADA from buscopan.hr, which may be a regional licence |
| Krka | Duovit, Flebaven (16) |
| Vitabiotics | Pregnacare (15), Immunace (16). Vitabiotics is now new in batch 22 (Perfectil), and perfectil.rs names Pregnacare as its own. |
| Teekanne | Milford (14) |
| Bosnalijek | Lysobact (14), Enterofuryl (22) |
| LVMH | Ardbeg (21) |
| Rémy Cointreau | The Botanist (16) |
| Hijos de Rivera | Estrella Galicia (21) |
| Kao | Bioré (22) |
| Alkaloid | Skopryl (33) |
| Krka | Enap (33), Atoris, Valsacombi, Co-Amlessa (34), Amlessa, Co-Atoris, Valtricom, Roswera, Emanera, Lorista (35), Valsacor, Wamlox, Co-Prenessa, Co-Roswera, Doreta, Elicea, Xerdoxo, Oprymea (36), Roxiper, Helex (37) |
| Novartis | Azarga, Azopt, Vigamox (39), Tobrex (38), Duotrav, Maxidex, Maxitrol (40), Travatan, Tobradex, Patanol, Nevanac (41) |
| Novo Nordisk | Wegovy (33), Novofine (23), Ozempic, Rybelsus, Novonorm (36) |
| Badel 1862 | Badel Vigor, Badel Korlat (36) |
| Galafarm | Ibugal (36) |
| Samyang Foods | Samyang (37; the site field is the US subsidiary) |
| Berlin-Chemie | Siofor (37) |
| Dr. Falk Pharma | Salofalk, Ursofalk (37) |
| Frezyderm | AC-Norm (36, supplier code FREZ.) |
| Nutrex Hawaii | Hawaiian (33), Bioastin (24) |
| Hisense | Gorenje (22) |
| Dr. August Wolff | Vagisan (23): raw texts say "Dr.Wolff" |
| Roshen | Konafeto (23): one raw text says "Рошен" |
| Danone (Nutricia) | Nutridrink (23): raw texts say "Nutricia" |
| NOW Foods | Berry Dophilus (23), plus the TRIMEKS split (17) |
| Kenvue | Nicorette (23) |
| Opella (Sanofi) | Dulcolax (23) |
| Schülke & Mayr | Octenisept (23) |

## Pharmacy supplier codes in raw texts

Zegin and Viola raw texts often end in a code such as `(ESEN)`, `(*HEM)`,
`(INNV)`, `(VIZI)`, `(TRIM)`, `(BGAL4)`, `(KIB)` or `(SOLV)`. These are the
pharmacy's supplier: an importer or wholesaler, not necessarily the maker.
Coldrex `(*HEM)` is not Hemofarm's, for example. Where a site confirms the
code it has been used:

| Code | Confirmed as |
|---|---|
| TRIM | Trimeks |
| VIZI | Viziomed GBG, from stomachon.mk |
| TOS | Tosama |
| FREZ | Frezyderm (AC-Norm, 36; from memory, not confirmed) |

Otherwise the code is only quoted in the note. A wholesaler-to-company table
would turn many `unknown` distributors into MK distributors in one pass.
Large code families:

| Code | Brands |
|---|---|
| INNV | Graminn, Fortinn, Bomelinn, Innurid, Innopea, Forticolinn, Tendocolinn |
| VIZI | Bongen, Nucleocapsin, Silaut, Thyrohelp, Fibrozyme |
| *HEM | Rapten, Femmabiotics, Intesta, Coldrex, Urinal |
