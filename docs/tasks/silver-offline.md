# Task: build silver rows for a chain from exported files

Written 2026-10-03 for Claude Code cloud sessions. You are the model in the
silver pipeline. Usually `services/ingest/build_silver_products.py` sends
product names to Gemini in three steps. Here you do all three steps
yourself, from files, with no database and no API calls. The owner imports
your answers locally with `services/ingest/silver_offline.py import`. It
checks every id, and the rows go to staging for review.

Don't write code to do the judging (no keyword rules, no fuzzy matching
deciding the answer). Read each name and decide, the way the prompts below
ask a model to. Scripts are fine for reading files, looking up ids and
writing the output.

## Inputs

Branch `silver-input` (`git fetch origin silver-input`), one folder per job.
The routine's prompt names the folder and the names file:

- `names.jsonl` (or `names_NN.jsonl`): `{"id": "zito-0042", "raw": "<product name as the chain lists it>"}`
- `brands.json`: every existing brand: `id`, `name` (Cyrillic), `name_en`,
  `maker` (manufacturer), `aliases` (spellings already seen on listings).
- `categories.json`: the 25 departments. Each has `id`, `name`, `name_en`,
  `out_of_scope` and `subcategories` (empty for out-of-scope departments).

## The rules: read these prompts first

They are what the model normally gets. Follow them exactly.

1. Extraction: `_EXTRACT_SYSTEM_PROMPT` in `services/ingest/build_catalog.py`.
   It gives `brand`, `packaging` and `variant` per name.
2. Brand matching: `_BRAND_SYSTEM_PROMPT` in
   `services/ingest/build_silver_products.py`. Match the extracted brand
   to an existing brand, propose a new one, or mark it not a brand.
3. Category: `_MAIN_CLASSIFY_SYSTEM_PROMPT` and
   `_SECTIONED_CLASSIFY_SYSTEM_PROMPT` in `services/ingest/categorize.py`.
   Pick the department, then a subcategory inside it.

Also read these sections of `services/ingest/CLAUDE.md`:

- "Brands" (a product line is the brand: Activia, Eurokrem and Bajadera
  are brands; the maker is a separate field).
- "Categories" (the comparison scope: non-food stops at silver).

A chain's own label, such as Zito's "5-ка", is a real brand.

## Output

Write `<folder>/answers.jsonl` (or `answers_NN.jsonl` to match the names
file). One line per input id, every id exactly once:

```json
{"id": "zito-0042", "brand_raw": "ВИОЛЕТА", "existing_brand_id": "<uuid from brands.json>", "new_brand": null, "new_brand_en": null, "not_a_brand": false, "variant": "...", "packaging": "...", "category_id": "<uuid>", "name": "ВИОЛЕТА Тоалетна Хартија 3 Слоја 10ком", "name_en": "VIOLETA Toilet Paper 3 Ply 10pcs"}
```

- `brand_raw`: the brand text **as printed in the name** (the extraction
  `brand`), or null when there is none.
- Then exactly one of these:
  - `existing_brand_id`: an id from `brands.json`.
  - `new_brand` + `new_brand_en`: a Cyrillic name and the official Latin
    name, following the brand prompt's naming rules.
  - `"not_a_brand": true`: `brand_raw` is a code, a generic word or a
    flavour.
  Match an existing brand whenever it is truly the same brand. Before
  proposing a new one, search `brands.json` for both scripts and the
  aliases.
- Also check every **other** proper-noun word in the name against
  `brands.json`, not just the first one. The brand is often at the end or
  after a product code: "ЗДЕЛА ТОЛЕДО 23см" is the existing Толедо (Arc
  International); "ПЕШКИР 35*75 ЛУЕРЕ ЕК556-5" is the existing Луере. A
  word in the name that is an existing brand is that brand unless the
  example clearly doesn't fit the brand's products.
- Prefer an existing brand that contains the name over a new longer one:
  "СИРЕЊЕ КРАВЈО ЗДРАВЈЕ" is the dairy Здравје Радово ("кравјо" means
  cow's milk), not a new brand "Кравјо Здравје".
- `variant`, `packaging`: as the extraction prompt defines them.
- `name`: the product's display name in **Macedonian Cyrillic**, written
  out in full: brand first (the brand's Cyrillic name), then what the
  product is, its variant (flavour, scent, strength), then the size and
  pack count from the listing ("ЦЕВИТАЛ Витамин Ц Таблети 10x500мг",
  "ВЕЛЕДА Масло За Трудници Против Стрии 100мл"). Turn Macedonian typed in
  Latin into Cyrillic and expand abbreviations ("tabl." → Таблети,
  "kasa" → Каша); keep international product and line names in Latin
  ("Hyaluron Filler", "Lipikar"). Drop product codes, store notes and
  promo words. Unbranded: start with the product word.
- `name_en`: the same name in English, brand first in its official Latin
  spelling ("CEVITAL Vitamin C Tablets 10x500mg").
  The import formats both (capitals, units); the words are yours.
- `category_id`: a **subcategory** id for in-scope products. For a product
  in an out-of-scope department, use the department id. Use null only when
  the name is too garbled to judge.

## Check before pushing

Write a short script that checks:

- Every input id appears exactly once.
- Every `existing_brand_id` and `category_id` exists in the input files.
- An in-scope product never has a department id as its `category_id`.
- Every row has a non-empty `name` with no Latin-typed Macedonian left
  ("za", "so", "tabl") and a non-empty `name_en`.

Then spot-read 30 random answers against their names.

## Deliverable

- Commit only the answers file(s), plus `<folder>/NOTES.md`. In NOTES.md
  list the count of new brands proposed (each with one example name), the
  names you weren't sure about, and anything in the rules that seemed wrong.
- Push to `silver-input` (`git pull --rebase` and retry if the push is
  rejected; other sessions write other folders).
- Open no PR and don't touch `master`.
