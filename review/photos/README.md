# Photo review: does each product photo show this product?

Smetka is a price comparison for North Macedonia: chains' price lists →
`silver` listings (one per chain and listing text) → `gold` products (one
real product across chains). A gold product is **one exact variant**: a
different brand, flavour, scent, colour, fat %, size or pack count is a
different product. Each gold product has photos; the first is the one the
site shows.

Photos go wrong mostly through merges: when two products were wrongly put
together, a photo search could find the *other* product's photo, and it
stayed after the split. The products here are the riskiest kind left: **one
chain lists them under two or more names**, which is how a wrong merge
looks. (213 riskier photos were already checked by hand; about 3% were
wrong.)

**Your job: for every photo in your batch, say whether it shows this
product, and write down what the pack shows.**

You don't need the database. Everything is in this folder, plus the web.

## Files

`cases/batch-NN.jsonl`: one gold product a line, most chains first:

- `gold_id`, our `name` / `name_en`, `brand`, `category`, `size`, `chains`.
- `photos`: `image_id`, `url` (open it), `position` (0 = the one the site
  shows), `source` (`search`, `upload`, `chain_site`, `legacy`, ...),
  `source_url` (the page it came from, when known).
- `listings`: every member: `silver_id`, `chain`, `raw` (the chain's own
  text, **the evidence**), our `name`, `brand`, `barcode`, `price` (median
  price over time, denars).

## How to work

Do **one batch per session**: the one named in your task. For each product:

1. Read every listing's `raw` text and find what the product really is:
   brand, product, variant, size. Chains abbreviate and misspell ("ДЕО" =
   deodorant, "ЈАБ." = јаболко; Spar types Macedonian in Latin with
   `^`=Ч, `[`=Ш, `@`=Ж).
2. Open each photo. Read the pack: brand, product, variant (flavour, scent,
   colour, fat %), size.
3. Compare. When unsure what a pack or a text means, search the web (the
   brand's site, a shop page, a barcode lookup).
4. Decide per photo:
   - `ok`: it shows this product. **A different size of the same pack is
     `ok`** (Toblerone 50 g for the 100 g bar, a 400 ml bottle for 330 ml):
     the photo still shows the product. Add `"size_differs": true` and the
     size you see in `shows`. An older pack design of the same product is
     fine too;
   - `wrong`: it shows another product: another brand or variant (flavour,
     scent, colour, shade, diaper size, 48h vs 72h line), a different pack
     type (can vs bottle, tin vs bag, single sachet vs multipack, squeeze
     bottle vs jar), a different product type, a gift set vs a plain pack.
     Never for size alone. If it matches one of
     the listings (the merge is wrong) put that listing in `belongs_to`;
   - `unsure`: can't tell, say why.
5. If the product's listings themselves look like two products, say so in
   the product's `note` line (see below). Don't decide splits here.

## Decisions file

`decisions/batch-NN.jsonl` (same number as the batch), **one line per
photo** in the batch, plus at most one `note` line per product:

```jsonl
{"type":"photo","gold_id":"…","image_id":"…","verdict":"ok","shows":"Nivea Men Deep deodorant spray 150 ml"}
{"type":"photo","gold_id":"…","image_id":"…","verdict":"ok","size_differs":true,"shows":"Toblerone white chocolate 50 g"}
{"type":"photo","gold_id":"…","image_id":"…","verdict":"wrong","shows":"Milka Oreo 100 g bar","belongs_to":"<silver id>","why":"product is the 300 g bar, photo is 100 g"}
{"type":"photo","gold_id":"…","image_id":"…","verdict":"unsure","shows":"red bottle, label unreadable","why":"too small to read the variant"}
{"type":"note","gold_id":"…","why":"Vero's listing is the 1.5 l bottle, the others 0.5 l: looks like a wrong merge"}
```

- `shows`: always, in English: brand + product + variant + size as printed
  on the pack ("Royal Fish white trout fresh cleaned"). Write only what you
  can read; leave out what you can't.
- `why`: required for `wrong` and `unsure`, one line naming the evidence.
- `belongs_to`: optional, a `silver_id` from that product's own listings.

Before pushing, run the checker until it says OK:

```
python3 review/photos/check_decisions.py review/photos/decisions/batch-NN.jsonl
git add review/photos/decisions/batch-NN.jsonl
git commit -m "Photos: batch NN"
git push origin HEAD:review-photos
```

(If the push is refused, `git pull --rebase origin review-photos` and push
again: other sessions push other batches.)

## Rules

- A wrong photo is worse than none: when the pack's variant differs from
  every listing, it's `wrong`. Size alone never makes it wrong (`size_differs`).
- Same product, other words is fine: Latin vs Cyrillic, word order, promo
  words ("АКЦИЈА", "-20%").
- A pack from another country's market is fine if it's the same product.
- Loose goods (sold by the kilo, "КГ", "РЕФУС") have generic photos; those
  aren't in this review.
- Write everything in English.

## What happens next

The owner applies each file with a script. A `wrong` photo is taken off
the product (and offered to the `belongs_to` listing's product in the
admin's To review), but only while the photo is still on that product.
`unsure` lines and `note` lines go to the owner. `shows` is kept as the
photo's label.
