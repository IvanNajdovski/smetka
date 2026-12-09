# Brand review log (from 2026-12-10)

One brand at a time, brands sold at the most chains first (then most
released products). Per brand:

1. Brand page: names, website, logo (look at it), maker, EN/MK/SQ text.
2. Products: duplicates (one product split over several golds) → merge;
   wrong merges (a different product inside a gold) → move or split;
   names that are wrong → rename.
3. Product images for golds without one.

Tool: `brand_review.py` (`dump` to read, `apply ops/NNN_<brand>.json`, which
writes `_revert.json` beside it). Writes go to the database in
`services/ingest/.env` (the NAS). Snapshot after each brand:
`PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH SMETKA_DB_DIRECT=1 bash scripts/db-snapshot.sh "<desc>"`
with DATABASE_URL from `services/ingest/.env`; the server is Postgres 17,
and the Homebrew default pg_dump is 14.

Left alone on purpose: pharmacy Zegin's listings with stock codes and no size
("BECUTAN 9216 VITAMINSKA MAST"), unless their product is plain from the text.

## 001 Becutan (Alkaloid), 16 chains

Page: site becutan.mk, logo OK (real mark), maker Alkaloid. Text rewritten
EN/MK/SQ from becutan.mk: made in Skopje since 1978, "bebe + cutis", full
range incl. Sensitive and "Svetot na Bibi" lines.

Products: 322 → 237 golds (85 merged in, 29 listings moved, 2 dm listings
with no gold linked, 13 renamed). Ops: `ops/001_becutan.json`.
- Same product in 2–5 golds, mostly one chain's (Tinex, Vero, Viola, dm,
  Eurofarm) pending copy: vitamin cream/ointment, zinc cream 50/75, oil and
  body milk, softener 1 l (3 golds), 2-in-1 detergent, cotton buds (2 names:
  стапчиња/чепкалки), wipes, diapers, sun milks and creams, sun collections
  1/2/3 (Ramstore, Vero and Žito each had their own), teas, electrolytes.
- Wrong merges moved out: plain cream (крема 50/100) sitting in the almond
  and zinc golds; Spar "KREM 100ML" in the SPF30 sun cream; plain shampoo 400
  in the chamomile one; plain soap in the chamomile and lavender ones; plain
  wipes 72 in the almond 72; Eurofarm almond wipes x20 in the plain 20;
  Eurofarm bath 200 in the 2-in-1 200.
- "Svetot na Bibi" shampoo & bath 300 ml: one gold held both the Bibi and the
  Bibi Bubble versions. Bubble kept in 195b1e04, Bibi in 2a37003d.
- 2-in-1 classic is the aloe one (becutan.mk); Viola's "ALOE 400" rows
  merged into the classic and pump golds, names now say Aloe.
- Teas: becutan.mk sells "Чајчињата на Биби и Боби", 20 filter bags, good
  night and good morning. Chains' "Биби ноќ"/"филтер ... добра ноќ" rows
  joined into one night gold, "утро" rows into one morning gold. Gold sizes
  still say 1.5 g / 2 g per bag (chains disagree; the site says 2 g).

Not done (unclear from the text):
- Toothpaste 50 ml: strawberry (Spar/Viola "JAGODA") and bubble gum are mixed
  over 4 golds (cd01a9be, 992d73bc, 7d411640, 20176d7c).
- Liquid soap / hand foam 250 ml "Svetot na Bibi" (e359d8a0, 24234141, Žito's
  "ТЕЧЕН САПУН ... СВЕТОТ НА БИБИ").
- Wipes 24 Bibi vs Bibi Bubble (2d857f8b, 50146dea): Ramstore and Vero each
  have a row in both.
- Ramstore and Žito each have two rows for the 2-in-1 400 (c9a71e4e vs
  4de9e47d).

Images (`ops/001b_becutan_images.json`): photos from becutan.mk's category
pages (source `brand_site`), 58 added, then 15 taken off again because the
pack shows a count or size that isn't the gold's (chamomile wipes photo is
the 100-pack, almond/aqua show 48, toilet paper 60, the diaper photo shows
sizes 2 and 3). Their R2 files stay orphaned. 124 → 167 of 237 golds with an
image. Lesson: look at a site photo before using it for several sizes.
Still without: multipacks, gift sets and sun collections, Kids Vits, zegin
code-only rows, the wipes sizes above, liquid soap 250/750, toothpaste 50.
