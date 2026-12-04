# Brand review: brands with no maker, and their products

Smetka is a price comparison for North Macedonia: chains' price lists →
`silver` listings (one per chain and listing text) → `gold` products (the
same product across chains). About 6,000 brands with products have **no
maker** yet. Smetka is about to get a public page per company (maker or
distributor) with its brands and their products on promotion; a brand with
no company never shows there. **Your job: for every brand in your batch,
find its maker (else its distributor), and check that its products really
belong to it.**

You don't need the database. Everything is in this folder, plus the web.

## Files

- `cases/batch-NN.jsonl`: one line per brand: `name`, `name_en`,
  `aliases` (how chains spell it), `website`, counts, `departments`, and
  **every** gold product (`products`): our `name`, `size`, `category`,
  and its `listings` under this brand (`silver_id`, `chain`, `raw`: the
  chain's own text, the evidence). Brands go from the most chains
  (batch-01) down.
- `companies.jsonl`: every company we have (`grep -i 'vitaminka'
  companies.jsonl`; try Latin and Cyrillic).
- `brands.jsonl`: every brand: `id`, `name`, `name_en`, `maker_id`,
  `website`, `store_brand` (a chain's own label), `aliases`.

## How to work

Do **one batch per session**: the one named in your task.

For each brand:

1. **What is it?** Read its products' `raw` texts. Find the brand's own site
   or a shop page with the pack.
2. **Find the company, in this order, and stop at the first you find:**
   1. **The maker** (manufacturer or brand owner): the brand's site, the
      pack ("Произведено од / Manufactured by"), the maker's brand list.
      Use an existing company from `companies.jsonl` when it's there.
   2. **No maker found → the distributor in North Macedonia**: the importer
      on the MK label or back sticker, a distributor's site listing the brand
      (Aktuel, Makprogres, Pelister, Tinex distribution…), the Central
      Register, news.
   3. **Nothing for MK → a distributor in the region**: Serbia, Croatia,
      Slovenia, Bosnia, Montenegro, Kosovo, Albania, Bulgaria or Greece,
      MK neighbours first.
   4. Nothing at all: `maker: "unknown"`, `distributor: "unknown"`, and
      say in `note` what you searched.

   When you find the maker and the MK distributor is easy to see too, give
   both.
3. **Check its products.** Most are fine. Act only on:
   - a listing that belongs to **another brand** (a shared word: "REA" on a
     pan, "МАКС" on food vs Max cosmetics), to **no brand** (the "brand" is
     a plain word: ДОМАШНО, КЛАСИК) or to a **new brand** → a `listing`
     line;
   - a gold product that **mixes different products** (flavours, sizes or
     two items under one name), or whose name or size is plainly wrong → a
     `gold` line.
4. Brand-level problems (two brands that are one, a wrong English name, a
   brand that is really a chain's own label) go in the brand's `note`.

## Decisions file

`decisions/batch-NN.jsonl` (same number as the batch), one JSON object a
line:

```jsonl
{"type":"brand","brand_id":"fe83f208-...","maker":"new:ilievski","maker_evidence_url":"https://...","distributor":"none"}
{"type":"brand","brand_id":"...","maker":"unknown","distributor":"<company id>","distributor_country":"MK","distributor_evidence_url":"https://...","note":"no maker named anywhere; Aktuel lists it"}
{"type":"brand","brand_id":"...","maker":"unknown","distributor":"new:delta-rs","distributor_country":"RS","distributor_evidence_url":"https://...","note":"no MK importer found; Delta Distribution sells it in Serbia"}
{"type":"brand","brand_id":"...","maker":"unknown","distributor":"unknown","note":"searched the brand, the pack text and MK/RS shops; nothing"}
{"type":"new_company","key":"ilievski","name":"Винарија Илиевски","name_en":"Ilievski Winery","country":"North Macedonia","kind":"manufacturer","website":"https://...","evidence_url":"https://..."}
{"type":"listing","silver_id":"435a3f5f-...","brand":"067c7fcc-...","why":"the raw text is a РЕКУК pan; REA is its model"}
{"type":"listing","silver_id":"...","brand":"none","why":"ДОМАШНО is a word, not a brand"}
{"type":"listing","silver_id":"...","brand":"new:tescoma","why":"Tescoma pan; no brand for it yet"}
{"type":"new_brand","key":"tescoma","name":"Тескома","name_en":"Tescoma","maker":"Tescoma","website":"https://www.tescoma.com/","evidence_url":"https://www.tescoma.com/..."}
{"type":"gold","gold_id":"...","issue":"mixed","why":"holds the 30 g white and the 30 g coconut flavour"}
```

- `type: "brand"`: **one per brand in the batch**.
  - `maker`: a company `id`, `"new:<key>"` or `"unknown"`, with
    `maker_evidence_url` when you give one.
  - `distributor`: a company `id`, `"new:<key>"`, `"none"` (made and sold
    here by its maker) or `"unknown"`. With a company, also
    `distributor_country` (MK, RS, HR, SI, BA, ME, XK, AL, BG, GR) and
    `distributor_evidence_url`.
  - `note`: required when both are `unknown` (what you searched); optional
    otherwise.
- `type: "new_company"`: once per new company, with the `key` the brand
  lines use. `name` (Cyrillic, how the company writes itself in
  Macedonian, else a transliteration), `name_en` (official name, no
  "d.o.o."/"DOOEL"), `country` (in English), `kind` (`manufacturer`,
  `brand_owner` or `distributor`), `evidence_url`; `website` when it has
  one. **Search `companies.jsonl` first**: a duplicate company is worse
  than a missing one. Reuse your key on every brand of that company in the
  batch.
- `type: "listing"`: one per listing that needs a different brand:
  `brand` is an `id` from `brands.jsonl`, `"new:<key>"` or `"none"`;
  `unsure: true` when you can't tell. Always `why`.
- `type: "new_brand"`: a brand that doesn't exist yet, once, with a `key`;
  `name` (Cyrillic, the brand's own spelling), `name_en` (official, title
  case), `evidence_url` required. Search `brands.jsonl` well first.
- `type: "gold"`: `issue` is `mixed`, `name`, `size` or `other`; always
  `why`. The owner fixes these by hand.

Before pushing, run the checker until it says OK:

```
python3 review/brand-makers/check_decisions.py review/brand-makers/decisions/batch-NN.jsonl
git add review/brand-makers/decisions/batch-NN.jsonl
git commit -m "Brand makers: batch NN"
git push origin HEAD:review-brand-makers
```

(If the push is refused, `git pull --rebase origin review-brand-makers` and
push again: other sessions push other batches.)

## Rules

- **Evidence or nothing.** Every maker, distributor, new company and new
  brand has a URL that shows it. A guess goes in `note`.
- **Judge from the product, never the name alone.** Same word, different
  maker is common in chains' texts.
- **A product line is its own brand** whose maker is the line's maker
  (Activia → Danone, Eurokrem → Swisslion-Takovo). Don't move a line's
  listings to the parent brand; give the line brand the parent's maker.
- **Local producers** (a winery, a dairy, a bakery, a butcher) are makers:
  `country: "North Macedonia"`, `distributor: "none"`.
- **Store brands** are left out of this export.
- **Don't** suggest renaming, merging or deleting brands in listing lines;
  put it in the brand's `note`.
- Write everything in English except Cyrillic `name` fields.

## What happens next

The owner applies each file with a script: new companies after checking
the evidence, makers and distributors per brand, listing moves only while
the listing still has the brand it had in this export, gold lines and notes
by hand. Re-exports replace `cases/` when the data moves on; a batch already
done keeps its decisions file.
