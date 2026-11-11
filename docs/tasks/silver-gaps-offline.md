# Task: fill missing English names, categories and brands on silver rows

Written 2026-11-07 for Claude Code cloud sessions. You are the model in the
silver pipeline. The rows already exist; each is missing one or more of an
English name, a category or a decided brand. Work from files only: no
database, no API calls. The owner imports your answers locally with
`services/ingest/silver_gaps_offline.py import`, which checks every id and
writes only what was missing.

Don't write code to do the judging (no keyword rules, no fuzzy matching
deciding the answer). Read each row and decide. Scripts are fine for reading
files, looking up ids and writing the output.

## Inputs

Branch `silver-input` (`git fetch origin silver-input`), folder
`gaps-20261107/`. The routine's prompt names your file:

- `gaps_NN.jsonl`, one silver row per line:
  `id` (keep it as is), `chain`, `raw` (the listing as the chain prints it),
  `name` (its Macedonian display name), `need` (any of `english`,
  `category`, `brand`), and what is known already: `name_en` (with
  `name_en_review`, the reason a check flagged it), `brand` or `brand_raw`,
  `category` ("Department / Subcategory").
- `brands.json`: every brand: `id`, `name` (Cyrillic), `name_en`, `maker`,
  `aliases`.
- `categories.json`: the 25 departments with `id`, `name`, `name_en`,
  `out_of_scope`, `subcategories`.

## Rules: read these first

- English names: `SYSTEM_PROMPT` in `services/ingest/translate_silver_names.py`,
  and "Names" under Silver in `services/ingest/CLAUDE.md`.
- Brands: `_BRAND_SYSTEM_PROMPT` in `services/ingest/build_silver_products.py`
  and "Brands" in `services/ingest/CLAUDE.md` (a product line is the brand;
  never a generic word, flavour, product noun or code).
- Categories: `_MAIN_CLASSIFY_SYSTEM_PROMPT` and
  `_SECTIONED_CLASSIFY_SYSTEM_PROMPT` in `services/ingest/categorize.py`, and
  "Categories" in `services/ingest/CLAUDE.md`. Dry seasoning sachets are
  spices, never sauces.

## Output

Write `gaps-20261107/answers_NN.jsonl` (matching your file's NN), one line
per input id, with only the keys its `need` asks for:

```json
{"id": "<uuid>", "name_en": "BRAND Product Words 500g", "category_id": "<uuid>", "brand_raw": "ВИОЛЕТА", "existing_brand_id": "<uuid>", "new_brand": null, "new_brand_en": null, "not_a_brand": false}
```

- `english` → `name_en`: the English display name: brand first in capitals
  (the brand's `name_en`), every other word capitalized, size as written with
  lowercase units, pack count by the size ("DOVE Original Deodorant Spray
  150ml"). Translate the product; keep proper names (cheese types, places)
  as names. When `name_en_review` is set, fix what it says.
- `category` → `category_id`: a **subcategory** id for an in-scope product;
  the department id itself when the product belongs to an out-of-scope
  department.
- `brand` → exactly one of: `existing_brand_id` (from `brands.json`),
  `new_brand` + `new_brand_en` (Cyrillic name and the brand's official Latin
  spelling; only a real brand you can see in the name), or
  `not_a_brand: true` (loose produce, generic goods). Also give `brand_raw`,
  the brand text as printed, when there is a brand.

If you can't decide one field, leave its key out; the row stays for later.

Commit `answers_NN.jsonl` to `silver-input` and push. Check before you
finish: every id in your gaps file appears exactly once, and every id you
wrote exists in `brands.json` / `categories.json`.
