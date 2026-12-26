# Barcodes and product data — plan

See the [December coverage audit](barcode-audit-2026-12-21/README.md) for current sync rules and outstanding reviews.

Original plan (2026-10-19). Tables built 2026-10-21 (migration 0044):
`gold_product_barcodes` (several barcodes per gold product, one product per
barcode) and `product_data` (per barcode and source).
Barcodes: Montenegro prints one on ~97% of its listings; they land in
`raw_products.barcode` (migration 0045, moved in 0046) and silver `barcode`.
`product_data`: `import_open_food_facts.py` fills it from Open Food Facts'
bulk Parquet export (3,630 of 19,109 barcodes, 2026-10-23; best for
HR/imported brands, ~12% of MK 531 codes). `gold_product_barcodes` holds
Montenegro's barcodes (source `chain`, 12,690 on 2026-11-05).

**dm pilot (2026-11-05)**: scratch matcher (brand, size incl. pack count, shade/
model numbers, "2 во 1", set vs single, an MK→SC glossary for product and
flavour words, every MK flavour/line word named on the other side, at most
one unmatched MK word, none for a short foreign name; best score ≥ 80 and
10 ahead of the next). 791 of 10,465 dm.mk listings accepted, ~97% right in a
60-row sample; 718 barcodes written to silver (35 claimed by two listings
left out). 20 dm/Montenegro gold duplicates merged through the guards on the
barcode link. Next: promote the matcher into the repo, widen coverage
(5,900 unsure, 2,470 brands not found by name). Update this file as
steps land; delete a step's detail once it's done and documented in the
module's `CLAUDE.md`.

## Goal

1. Give MK products a barcode (GTIN), so cross-chain matching is exact
   instead of judged by name, and so products can carry outside data.
2. Store product data (nutrition, processing level, allergens, image) per
   barcode, to show users the **quality of their basket**, not only its cost.

## Historical baseline (2026-10-19)

- No MK chain publishes barcodes. `silver_products.barcode`,
  `silver_products_staging.barcode` and `gold_products.barcode` exist but are
  empty (0 of ~109k silver, 0 of ~56k gold on 2026-10-19).
- Barcodes we do hold: `rs_price_observations` (~148k distinct, all Serbian
  traders, incl. `dm-drogerie-markt` ~15.3k) and `hr_price_observations`
  (`dm_hr` ~22.9k, `konzum` ~20.8k, `lidl_hr` ~13.6k; brand and size are
  separate fields there).
- Much of the MK assortment is regional brands also sold in RS/HR (Štark,
  Bambi, Podravka, Argeta, Vitaminka, Bimilk, Atlantic, Nestlé, P&G…) and dm's
  own lines (Balea, alverde, ebelin, Profissimo, Dontodent, Mivolis, trend !t
  up) may overlap across countries. Confirm the local GTIN before assigning it.

## What barcodes give us

- **Exact cross-chain matching**: same barcode = same product, including
  variant and pack size. Removes most of the daily wrong-merge review
  (flavour/size/set mix-ups). Different barcodes don't prove different
  products (regional/promo packs), so name matching stays as the fallback.
- **Images**: gs1katalog.mk has the maker's photo per GTIN
  (`https://www.gs1katalog.mk/slikiProizvodi/<gtin>.png`, follow redirects),
  incl. local products; Open Food Facts has many more.
- **Product data**: Open Food Facts (ingredients, nutrients, NOVA, allergens,
  Nutri-Score).
- **Maker / store brand from the GS1 company prefix** (531… = MK-registered;
  dm's own prefixes for its lines).
- **Cross-country price comparison** (same product, MK vs RS vs HR).
- **In-app barcode scanning** of a shelf product to compare chains.
- Not receipts: MK fiscal receipts print names, not barcodes.

## Step 1 — dm.mk barcodes (pilot)

dm.mk names come from OCR of a flipbook and are Macedonian; RS/HR dm names are
Serbo-Croatian. A first test (120 random dm.mk products, Latin transliteration
+ rapidfuzz `token_set_ratio` + size must agree) gave only ~5% confident
matches; those were all correct (e.g. "ЕБЕЛИН САФИРНА ТУРПИЈА 16ЦМ" →
ebelin safirna turpija 16cm, "АУРА ЛАК ЗА НОКТИ ЛАЈКА ПРО 179" → Aura Like a
Pro! 179). Prototype: scratch script, not in the repo.

To reach an expected 50–70% at high precision:

1. **Clean dm.mk OCR names first** (needed for dm silver anyway): split
   run-together words ("ЖИЛЕТВЕНУССМУТБРИЧ"), fix digit/letter swaps
   ("ЗО0МЛ"), strip page headers glued to names ("ДОМАШНИ МИЛЕНИЦИ. …").
2. **Glossary MK → Serbo-Croatian** for common product words (сапун→sapun,
   раце→ruke, веѓи→obrve, четка за заби→četkica za zube, молив→olovka, …).
3. **Hard gates**: brand equal, size equal, shade/number code equal
   (06, 179, 8.13). Optional price gate: dm prices track across countries
   (MKD ≈ RSD ÷ 1.9; HR in EUR).
4. **Score survivors**, accept clear winners only; close calls to an LLM pass
   or the user's review queue.
5. Write the barcode to `silver_products.barcode` (staging first for dm), with
   provenance (source table + matched name) in a log.

## Step 2 — barcodes for the other chains

Same matcher against all RS/HR traders, per chain, brand-gated. Then let gold
use barcodes: listings with the same barcode join without an LLM call; a
barcode conflict inside one gold product flags a wrong merge (new quality
check). Keep name matching for listings without a barcode.

## Step 3 — product data table

Store, don't fetch live: basket scores are computed per receipt and must be
fast, stable and independent of an outside service's uptime and rate limits.

Keyed by barcode; one row per (barcode, source):

- `source` (open_food_facts | gs1_katalog_mk | manual), `fetched_at`,
  `source_last_modified` (OFF `last_modified_t`)
- normalised fields: energy kcal/100 g, sugars, saturated fat, salt, fibre,
  protein, NOVA group, allergens, ingredients text, image URL
- full raw record (JSON), so scores can be recomputed without re-fetching

Refresh: monthly for barcodes that appear in users' baskets, rarely for the
rest; use OFF's daily delta exports / `last_modified_t` to re-fetch only what
changed. Recipes change rarely (reformulations, new pack sizes); OFF entries
change more often (crowd edits and fills), so the copy is dated, not final.

Licences: OFF data is ODbL — fine to use for computed scores with
attribution ("data from Open Food Facts"); republishing the dataset itself
must stay ODbL. OFF images are CC BY-SA. Check gs1katalog.mk's terms before
fetching from it at scale.

Coverage to expect (sample of 40 Serbian food barcodes, 2026-10-19): about a
third were in-store codes (prefixes `000000…`, `2…`; bakery, deli, weighed
goods) that no database has; of the rest ~40% were found in OFF and ~35% had
nutrients; 7/40 had a Nutri-Score. International brands are covered, local
ones (bread, regional water/coffee) mostly not. Expect the same or lower for
MK products.

## Step 4 — basket quality score

Two layers, because nutrient data will stay partial:

1. **Category-based, for every product now** (we have a category for 100%):
   map subcategories to quality groups (fresh produce, plain dairy, whole
   grains… vs sweets, salty snacks, sugary drinks, processed meat, alcohol).
   Gives e.g. "35% of your food spend is sweets and snacks". Doesn't depend on
   barcodes — can be built first.
2. **Nutrient-based where a barcode and data exist**: refine within a
   category (high-sugar vs plain yogurt) using our own score computed from
   stored nutrients (Nutri-Score-style), versioned so formula changes never
   mix old and new scores.

Per-product suggestions built on this score (healthier or cheaper
alternatives to what a user buys): `docs/healthier-alternatives.md`.

## Open questions

- Category → quality group mapping: whose judgement / which guideline.
- Show a per-receipt score, a monthly trend, or both.
- Store per-barcode history of nutrient values, or only the latest copy
  (latest is enough unless we want to show reformulations).

## Sightings (barcode_sightings, migration 0114)

Every code we find is kept with where it was found and what it seemed to
be, so a product is never searched twice and two sources naming different
products show up as a conflict instead of the first one winning.
`gold_product_barcodes` stays the confirmed list; codes reach it only
through `services/ingest/barcode_sightings.py promote`, which needs one
checked Macedonian source or two agreeing ones (Serbian/Croatian matches and
image reads are leads until then). Rules and commands: `services/ingest/CLAUDE.md`,
"Barcode sightings".
