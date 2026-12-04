# Merge review: gold products that may hold two products

Smetka is a price comparison for North Macedonia: chains' price lists →
`silver` listings (one per chain and listing text) → `gold` products (one
real product across chains, so its prices can be compared). A gold product
is **one exact variant**: a different flavour, scent, colour, fat %, size,
pack count, or sparkling vs still is a different product. A wrong merge puts
two products on one page and compares their prices as if they were one.
**Your job: for each gold product in your batch, say whether its listings
are all the same product, and if not, how to split them.**

You don't need the database. Everything is in this folder, plus the web.

## Files

`cases/batch-NN.jsonl`: one gold product a line, most chains first:

- `gold_id`, our `name` / `name_en`, `size`, `brand`, `category`,
  `image_url` (the photo on the site; the product the page shows), `status`.
- `reasons`, why it is here:
  - `guards`: our merge rules, re-run today, would split it; `guard_split`
    is how (lists of `"Chain: raw text"`, first = stays). The rules are
    right about 3 times in 4, so judge it, don't copy it.
  - `price N.Nx`: its chains' regular prices are N times apart. Chains
    really do price one product 2x apart sometimes (a clearance, a cheap
    chain), so a price gap alone is not proof.
- `listings`: every member: `silver_id`, `chain`, `raw` (the chain's own
  text, **the evidence**), our `name`, `size`, `brand`, `chain_price` (that
  chain's median regular price, denars; null when not priced that day),
  `manual` (a person linked it; split it only when clearly wrong).

## How to work

Do **one batch per session**: the one named in your task. For each gold product:

1. Read every listing's `raw` text. Chains abbreviate and misspell
   ("ДЕО" = deodorant, "ЈАБ." = јаболко, Spar types Macedonian in Latin
   with `^`=Ч, `[`=Ш, `@`=Ж). Find what each listing really is: brand,
   product, variant, size.
2. Look at the photo and the prices. A listing at a third of the others'
   price is often a smaller pack or a different product.
3. When unsure what a text means, search the web (the brand's site, a shop
   page with the pack).
4. Decide:
   - all the same product → `ok`;
   - two or more products → `split`, grouping the listings by product;
   - can't tell → `unsure` with `why`.

## Decisions file

`decisions/batch-NN.jsonl` (same number as the batch), **one line per gold
product in the batch**:

```jsonl
{"type":"gold","gold_id":"25802e66-...","verdict":"ok","why":"same Pico holder; Zegin's price is the pharmacy's"}
{"type":"gold","gold_id":"021bc54e-...","verdict":"split","groups":[["<silver id>","<silver id>"],["<silver id>"],["<silver id>"]],"why":"Derma Control Defend (men) vs Sensitive Skin vs Invisible: three deodorants"}
{"type":"gold","gold_id":"...","verdict":"unsure","why":"the text names no flavour; could be either"}
```

- `split`: `groups` holds **every** listing's `silver_id` exactly once, in
  two or more groups, one group per product. **The first group stays on
  this gold product**: the one its name and photo describe (when the photo
  is missing or matches none, the group with the most chains). Each other
  group becomes a new gold product.
- `why`: always, one line, naming the evidence ("Vero's text says 0.5L,
  the others 1.5L").
- Don't move a listing to another existing gold product here, and don't
  rename anything; put that in `why`.

Before pushing, run the checker until it says OK:

```
python3 review/merges/check_decisions.py review/merges/decisions/batch-NN.jsonl
git add review/merges/decisions/batch-NN.jsonl
git commit -m "Merges: batch NN"
git push origin HEAD:review-merges
```

(If the push is refused, `git pull --rebase origin review-merges` and push
again: other sessions push other batches.)

## Rules

- **Same product, different words is fine**: "ГЕЛ ЗА ТУШИРАЊЕ" and "ТУШ
  ГЕЛ", Latin vs Cyrillic, word order, a promo word ("АКЦИЈА", "-20%").
- **Different variant is a split**: flavour, scent, colour, shade number,
  fat %, gender line (Nivea vs Nivea Men), size or pack count (1 l vs
  1.5 l, single vs 6-pack), a gift set vs the plain product, a bonus pack
  ("500+250ML") vs the plain one.
- A listing with no size beside sized ones is fine unless the price says
  otherwise.
- Loose goods: "КГ", "1КГ", "РЕФУС" and no unit are one product (sold by
  the kilo).
- Write everything in English.

## What happens next

The owner applies each file with a script: a split runs only while the gold
product still has exactly the listings it had in this export; each new
group becomes its own gold product, and the pair is remembered so the
nightly merge never joins them again. `unsure` lines go to the owner.
