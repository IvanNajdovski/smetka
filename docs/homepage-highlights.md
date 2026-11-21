# Homepage highlights

**Built 2026-11-20** as a chain carousel (tabs Vero, KAM, Ramstore,
Stokomak, Zito, Spar): `chain_department_stats` (`services/ingest/chain_stats.py`),
`chain_flyers` (`fetch_flyers.py`), `GET /landing/hero`, and
`apps/web`'s `layouts/chain-hero`. Chain photos: only Vero, Zegin and
Atanasovski have one; the slide shows the logo until one is uploaded on
/admin/chains. Not built yet: the healthiest slide and history ("cheapest
5 days running"). The notes below are the original plan.

Idea (user, 2026-11-03): the web home page's hero is a set of tabbed slides
saying where each category is best, e.g. "Најмногу месо: Веро",
"Најевтино млечно: КАМ", and an overall "cheapest" slide.

**Waiting on the data first** (user's call): daily ingest on the new price
tables, silver for the new-listings backlog, gold matching for the new
chains, and categories clean enough to trust (persimmons were filed under
apples until 2026-11-03). Build this once those are in place.

## Measures, per chain, category and day

- **Most choice**: distinct gold products the chain listed that day (not
  listings: a chain listing one product twice counts once).
- **Most promotions**: products with `is_promo` that day.
- **Cheapest**: a price index on the *same* products only. For each gold
  product sold by 2+ chains, the chain's price that day (median across its
  stores) divided by the product's median across chains; the chain's index
  is the average of those ratios (0.92 = 8% below the market). Require a
  minimum overlap (e.g. 20 products) so a chain can't win on three items.
  "Overall" uses the same index over all in-scope categories.
- **Healthiest** (user, 2026-11-03): from Open Food Facts in `product_data`
  (`import_open_food_facts.py`). Per chain and category: the share of its
  products with Nutri-Score A or B, and of NOVA 1–2 (little processed),
  among the products that have a score; show how many were scored. Only
  food categories (Nutri-Score doesn't apply to household or cosmetics).
  **Blocked on coverage**: on 2026-11-03 only 3,630 barcodes matched OFF
  (1,408 with a Nutri-Score, 1,310 with NOVA), mostly Montenegro's, the one
  chain that publishes barcodes. It needs the barcode work in
  `docs/barcodes-and-product-data.md` (RS/HR barcode matching) first, plus
  a minimum of scored products per chain so a chain with ten scored items
  can't win. Credit Open Food Facts on the page (ODbL).

  **The aim is to grow coverage over time** (user, 2026-11-03), not to
  wait for it: track it as a daily number in the quality report (food gold
  products with a Nutri-Score / NOVA, per chain and overall), switch the
  health slide on per category once each chain there has enough scored
  products (e.g. 50), and show the scored count on the slide. Sources, by
  likely yield: RS/HR barcode matching (`docs/barcodes-and-product-data.md`),
  GS1 katalog.mk for local producers, barcodes scanned in the app, and
  contributing missing local products back to Open Food Facts (ask which
  contact to use first).

## Build order

1. A daily table `chain_category_stats` (day, chain, category, products,
   promos, price_index, products_compared, nutri_ab_share, nova_low_share,
   products_scored), filled by a step after each
   day's ingest; keeps history ("cheapest for dairy 5 days running").
2. A public `GET /highlights?day=` returning ready slides:
   `{type: cheapest | most_choice | most_promos | healthiest, category, chain, value, runnerUp}`,
   chosen so slides vary (not one chain everywhere).
3. The hero component in `apps/web`; mobile can reuse the endpoint.

## Open decisions

- Which slide types to launch with (all three, or cheapest + most choice).
- Fixed category list (meat, dairy, fruit & veg, drinks, household) or the
  categories with the clearest winner that day.
- City-level "cheapest near you" later (needs the user's city).

Public "cheapest" claims about named chains must stay defensible: compare
identical products only and show how many were compared. Wrong gold merges
would skew a category, so check the stats look sensible for some days
before launch.

Related: `services/ingest/category_counts.py` (listing counts per chain or
store, by category) and the per-store "most apples" queries of 2026-11-03.
