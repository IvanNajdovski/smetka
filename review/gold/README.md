# Gold review (Step 1): how to do it

A **gold product** is one exact product across chains (`gold_products`). Its
**silver members** are the chains' listings of it (`silver_products`, linked
through `silver_products_gold_product`), and each silver row comes from a
**raw** listing text (`silver_products.raw_string`, exactly as the chain
prints it). You check that the three agree, fix what's wrong, and find
images. Same way of working as the brand review: you edit your own local
database and publish it as a release; the owner compares it with the base
and applies your changes on the main database.

## Setup

**From step 1c on, start from the new baseline** `db-2026-11-21`
(`smetka-mk-shared-20261121.dump`). It holds everything the owner applied
from your releases up to 1b2, plus the owner's own work since (below), and
your 1c changes are compared against it. Snapshot your current database
first if you want to keep it, then restore (this drops everything in it):

```
pnpm db:snapshot -- "reviewer db after 1b2"
gh release download db-2026-11-21 --repo IvanNajdovski/smetka
pnpm db:restore -- smetka-mk-shared-20261121.dump
```

The admin login is blanked in it. Keep working on this restored database
for every later step (1c1, 1c2, 1d...) without restoring again, the way you
did for the brands. (Steps 1a–1b2 were compared against `review-brands-0l`.)

```
git fetch && git checkout review-gold && git pull
```

SQL: `docker exec smetka-postgres-1 sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB'`.
The brand rules in `review/brands/README.md` (on the review-brands branch)
and `REVIEW-NOTES-20261114.md` (in the `db-2026-11-14` release) still apply.

## Which gold products

Most-shared first. Make each step's list yourself with this query (it's
stable on your database because nothing else writes to it; put the step's
numbers in for `:min`, `:max`, `:n` and `:skip`):

```sql
with g as (
  select l.gold_product_id id, count(distinct s.chain_id) chains, count(*) members
  from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
  group by 1)
select gp.id, g.chains, g.members, gp.canonical_name, gp.canonical_name_en
from g join gold_products gp on gp.id = g.id
where g.chains between :min and :max
order by g.chains desc, gp.canonical_name
limit :n offset :skip;
```

| Step | Chains | About | Release |
|---|---|---|---|
| 1a | 7–12 | 690 | `review-gold-1a` |
| 1b | 5–6 | 2,420 (two halves: 1b1 offset 0, 1b2 offset 1,210) | `review-gold-1b1`, `-1b2` |
| 1c | 4 | 2,750 (two halves: 1c1 offset 0, 1c2 offset 1,375) | `review-gold-1c1`, `-1c2` |
| 1d | 3 | 4,670 (1d1–1d4 of ~1,170) | … |
| 1e | 2 | 11,140 (1e1–1e9 of ~1,240) | … |

One step per release; stop after each step. One-chain gold (84,000) comes
later, if at all.

## For each gold product

```sql
select gp.canonical_name, gp.canonical_name_en, b.canonical_name brand, c.name category,
       gp.size_value, gp.size_unit, gp.unit_type, gp.variant, gp.bonus_value, gp.set_kind
from gold_products gp left join brands b on b.id = gp.brand_id left join categories c on c.id = gp.category_id
where gp.id = '<gold id>';
select ch.slug, s.id, s.raw_string, s.canonical_name, s.size_value, s.size_unit, b.canonical_name brand, c.name category
from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
join chains ch on ch.id = s.chain_id left join brands b on b.id = s.brand_id left join categories c on c.id = s.category_id
where l.gold_product_id = '<gold id>' order by ch.slug;
select position, url, source from gold_product_images where gold_product_id = '<gold id>' order by position;
```

Check, in this order:

1. **Every member is this exact product** (read the raw text, not only the
   silver name): same brand, same size, same variant. A different scent,
   flavour, colour, fat %, sparkling vs still, or size is a **different
   product**. A bonus pack ("500+250МЛ") or a set ("+ПОДАРОК ЧАША", two
   different products at one price) is its own product, never the plain one.
2. **Each silver row matches its raw text**: brand, size (`size_value`,
   `size_unit` g/ml/piece), category, and both names.
3. **The gold product's own fields**: `canonical_name` (Macedonian, fully
   Cyrillic), `canonical_name_en` (English), brand, category, size, variant.
4. **Images** (below).

Then record a verdict for the gold product (next section).

### What you may change directly

- `gold_products`: `canonical_name`, `canonical_name_en`, `brand_id`,
  `category_id`, `size_value`, `size_unit`, `unit_type`, `variant`.
- `silver_products`: the same columns, when the row disagrees with its raw
  text.
- `gold_product_images`: add rows (below).

### What you only note (the owner applies it)

Don't touch `silver_products_gold_product`, and don't create, merge or
delete gold products. Write a `quality_reviews` row instead:

- **A member that doesn't belong**: on the silver row,
  `layer 'silver'`, `verdict 'wrong'`, note `REVIEW: not this gold — <why>`,
  plus `; belongs in <gold id>` when you found its real gold product.
- **Two gold products that are the same product**: on the one that should
  go, `layer 'gold'`, `verdict 'unsure'`, note
  `REVIEW: same product as <gold id> — <why>`.
- **Out of scope in gold** (clothing, toys, office, kitchen & yard,
  automotive, furniture, "Other"): `layer 'gold'`, `verdict 'wrong'`, note
  `REVIEW: out of scope`.

### Verdict for each gold product you reviewed

```sql
insert into quality_reviews (layer, product_id, verdict, note, reviewed_by, model)
values ('gold', '<gold id>', 'ok', null, '00000000-0000-0000-0000-00000000c1a1', '<your model id>');
```

`ok` = members, fields and names are right (after your fixes). `wrong` =
something you couldn't fix with the columns above (say what in `note`).
`unsure` = you can't tell (say why). One row per gold product per step.

## Names

Display form: brand first in capitals, every other word capitalized, size
and codes as written with lowercase units, pack count by the size:
`РИО КАФЕ Екстра 4x200г`, `DOVE Original Deodorant Spray 150ml`.
Macedonian names use Cyrillic units (г, кг, мл, л, см, ком); English names
use g, kg, ml, l, cm. The brand word is the brand's own name
(`brands.canonical_name` upper-cased; `canonical_name_en` upper-cased in
English). The name must say what the product is: "ЛЕБ БЕЛ СЕЧЕН" not
"Бел Сечен". No doubled words ("СЕЛЕКТИВ ПРОФЕШНАЛ Професионал").

## Images

- Insert the image's **direct URL** (jpg/png/webp, at least ~400 px, no
  watermark), with the page you found it on:
  ```sql
  insert into gold_product_images (gold_product_id, url, position, source, source_url)
  values ('<gold id>', '<direct image url>', <next position>, 'review', '<page url>');
  ```
  Don't upload through the admin UI (uploads don't travel in a dump). The
  owner downloads, checks and stores them.
- **A wrong image is worse than none.** Open it and look: same brand, same
  variant, same size or pack. Not a different flavour's photo, not a
  "similar product".
- Best sources: the brand's or maker's own site, the GS1 registry
  katalog.mk (search the barcode), the chain's own online shop.
- **Fruit & vegetables, meat, and bakery**: mostly loose, unbranded goods
  with no barcode, so nobody else will find these. A representative photo
  of the item itself is fine when the product is generic (a tomato, pork
  neck, a white loaf). A packaged or branded one needs its own photo.
- `curl -sI <url>` should answer 200 with an image content type, without
  cookies.
- Products that already have a good image: leave them. Replace one only if
  it's wrong (verdict `wrong`, note `REVIEW: wrong image <url>`, then add the
  right one).

## What the owner did after 1a–1b2 (leave these alone)

- Applied: 897 gold and 88 silver edits, 1,972 verdicts, all 20 images
  (stored in R2). One edit kept ours: АЛЕКСАНДРИЈА Бело Вино stays on brand
  Александрија (its own brand since brand step 0h), not Тиквеш.
- The 5 `same product` pairs are merged into the gold your note named.
- Each of the 135 `not this gold` members is split into its own new gold
  product (pending, recorded as a rejected pair with the old one), so the
  sync can't put it back. Your `wrong` verdicts on the old gold stay as a
  record; you don't need to re-review them.
- `unsure` items stay as notes for the owner. Keep writing them.
- After 1b2: 632 gold and 59 silver edits, 1,192 verdicts, all 7 images
  applied (Александрија again kept on its own brand). The 3 `same product`
  pairs are merged. The 51 `not this gold` members are split out the same
  way; the 4 whose note named the right gold (`belongs in <id>`) went
  straight there. Keep naming the right gold when you know it.

## What the owner did after 1b2 (on the new baseline; leave these alone)

- **Images and logos are on R2 now**: every gold image, brand, chain and
  maker logo is a `https://pub-….r2.dev/...` URL. Don't replace one because
  of where it's hosted; only replace a wrong picture (Images, above).
- About 140 images added after checking each by eye (promo image search,
  and official packshots for **Elephant** from elephantpretzels.com).
- **Chipsy** (brand Чипси): same-chain duplicates merged, the classic,
  ribbed (Ребраст) and Домаќински lines separated, and all 65 renamed to one
  pattern: "ЧИПСИ Ребраст Чили 55г" / "CHIPSY Ribbed Chili 55g". Shrunk packs
  stay separate on purpose (55 vs 60 g, 85 vs 95 g, 130 vs 140 g). Review
  them like the rest, but keep the naming.
- Manufacturers: ~580 have a description now (written by a model from the
  maker's own site and its brands) and ~330 a logo. See the optional check
  below.
- The daily imports kept running, so there are new gold products and new
  members since your last base; that's expected.

## Optional side check: manufacturers

While you review, if a gold product's maker (`brands.manufacturer_id` →
`manufacturers`) has a description or logo that's wrong (wrong company,
wrong country, made-up facts, another company's logo), fix
`manufacturers.description` directly, or set `logo_url` to null and add a
note `REVIEW: wrong logo` to `manufacturers.notes`. Keep descriptions short
and factual, in English, from the maker's own site. Don't go looking for
makers to check; only the ones you meet.

## Rules (owner's decisions)

- Gold variants are separate products (above). Same-chain duplicate listings
  of one product still belong together.
- Prescription medicines stay in comparison; review them like anything else.
- **Montenegro** is the only chain with barcodes: a wrong Montenegro member
  brings a wrong barcode and a wrong GS1 photo. Check those members extra
  carefully.
- Dry seasoning sachets are spices, never sauces.
- Sizes: "161-180" on olives is the calibre (sold loose, 1 kg); weight
  ranges on fish, cured meat and wheel cheese ("ПРШУТ 400-700гр") are one
  piece sold by the kg; diapers are counted, never weighed; waste bags are
  counted.
- If you're not sure, don't change it: write a verdict `unsure` with a note.

## Publish a step

```
pnpm db:snapshot -- "gold review step 1a"
gh release create review-gold-1a data/db-snapshots/<the new .dump> \
  --repo IvanNajdovski/smetka --title "Gold review step 1a" \
  --notes "<counts: gold reviewed, ok/wrong/unsure, names fixed, silver rows fixed, members flagged, same-product pairs, images added; main problems found>"
```

Before publishing, blank the admin login (own `psql -c`, then check the dump
has no `$2b$`):

```
docker exec smetka-postgres-1 sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -c "update app_users set email = id::text || $$@blank$$, password_hash = $$!blank$$ where role <> $$system$$"'
```

Commit a short summary as `review/gold/step-1a.md` (same counts, plus the
products you were unsure about) and push this branch. Don't commit anything
else.
