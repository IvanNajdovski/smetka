# Healthier and cheaper alternatives — plan

Status: planned (2026-10-25), nothing built. Builds on
`docs/barcodes-and-product-data.md` (barcodes, `product_data`, Step 4's
basket score). Update this file as steps land; delete a step's detail once
it's done and documented in the module's `CLAUDE.md`.

## Goal

For products a user actually buys (from their receipts), suggest another
product that is **healthier for about the same price, or cheaper at the same
or better health**, sold at a store they use, and say why:
"Nutri-Score B instead of D, 40 ден/кг cheaper, at Vero where you shop".
This is the receipt moat applied to health: comparison sites can rank
products, but only we know what this user puts in their basket.

## Where we start (2026-10-25)

| | Count |
|---|---|
| Silver listings with a barcode | 19,180 (Montenegro only) |
| … found in Open Food Facts (`product_data`) | 3,628 |
| … with a Nutri-Score grade | 1,408 (NOVA group: 1,310) |
| Gold products with any health data | **0** |

Barcodes reach gold only through member listings; Montenegro was released to
gold on 2026-10-26, so its barcodes arrive as the daily sync matches it. `gold_product_barcodes` (migration 0044) exists but is
empty. One barcode on one Montenegro listing would cover that gold product
at every chain.

## How it works

1. **What the user buys**: receipt lines resolve to gold products
   (`services/api` receipts); `user_product_stats` holds how often and at
   what price.
2. **Comparable products**: gold products in the same subcategory (and so
   the same department; see the department gate in matching), in scope
   (`OUT_OF_SCOPE_MAIN_CATEGORIES`). Compare by unit price (per kg / l /
   piece) so sizes compare fairly; skip candidates more than ~3× or less
   than ~⅓ the size (a 5 kg sack is not an alternative to 500 g).
3. **Availability**: only stores the user has receipts from, at the latest
   archived price there (`price_observations`, no older than ~14 days). Needs
   the daily archive running; see the receipt date-price note.
4. **Health score** per gold product, from `product_data` of its members'
   barcodes:
   - Nutri-Score grade A–E. Where Open Food Facts has nutrients but no
     grade, compute it ourselves (public formula), stored with a formula
     version so old and new scores never mix (barcode doc Step 4).
   - NOVA group 1–4 as a second signal (ultra-processed vs not).
   - Allergens and ingredients for personal filters.

   No data, no health claim. A product without a score can still be a
   cheaper suggestion, never a "healthier" one.
5. **Ranking**: a candidate qualifies when
   - its health is better and its unit price is at most ~10% higher, or
   - its unit price is lower and its health is the same or better.

   Rank by health gain first, then saving. Show at most one or two per
   product, and don't repeat a suggestion the user dismissed.
6. **Personal filters** (later): lactose-free, gluten-free, no palm oil,
   vegetarian, from allergens and ingredients text. These are filters, never
   medical advice.

## Where it shows

- Receipt detail: a "healthier / cheaper alternative" line under an item.
- Later a weekly digest, then push (build order step 4, Expo Push).

## Getting coverage

In order of payoff:

1. **Release Montenegro to gold**: about 1,000–1,400 gold products get a
   rating, at all chains. Fill `gold_product_barcodes` from member barcodes
   at the same time. Measure the real number before promising it.
2. **Compute Nutri-Score** where Open Food Facts has nutrients but no grade.
3. **More barcodes**: GS1 katalog.mk (MK registry) and dm (barcode doc
   Steps 1–2).
4. **Users photograph the nutrition label** of a bought product without data;
   OCR fills `product_data` with `source = manual`. Demand-driven: only
   products people buy, and it covers local products no database has.

## Rules

- **Open Food Facts licence**: ODbL. Credit "data from Open Food Facts" in
  the app; a published derived dataset must stay ODbL. Images are CC BY-SA.
- **Scope**: Nutri-Score is for food and soft drinks. Alcohol, cosmetics,
  household and the rest get price-only suggestions.
- **Wording**: say what the score is ("Nutri-Score B"), not that a product
  is "healthy". No medical claims.
- **Same product, different size or flavour** is not an alternative; that
  belongs to price comparison (gold variants are separate products).

## First version

1. Gold-level health data: a view or table from gold → member barcodes →
   `product_data`; computed Nutri-Score with a formula version. In
   `services/ingest`, run after gold.
2. `GET /suggestions` (or per receipt: `GET /receipts/:id/suggestions`) in
   `services/api`, with its Zod schema, client method and types in the same
   change (repo rule).
3. Mobile: a suggestion line on the receipt screen; a dismiss action.
4. Tests: table-driven ranking cases (healthier within 10%, cheaper and same,
   no data → price only, other subcategory never suggested).

## Open questions

- Thresholds: the ~10% price allowance, size band, how many suggestions.
- Is NOVA shown to users or only used in ranking?
- What to show when the user's own product has no score but a candidate has
  a good one ("this one has Nutri-Score A" without a comparison?).
- Dismissed suggestions: per product or per pair, and for how long.
