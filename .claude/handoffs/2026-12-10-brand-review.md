# Brand review — handoff 2026-12-10

## Goal
Review brands one at a time, most chains first (private labels excluded):
merge duplicate gold products, split or move wrong listings, rename, add
images, log it, commit and push. Open questions go to TO-CHECK on PR #190.

## Where things are
- Repo / branch: `smetka` / `review-brand` (pushed: yes). 146+ commits ahead of
  master, no PR (the user hasn't asked for one).
- TO-CHECK: `review/brand/TO-CHECK.md` on branch `brand-rules-review`
  (PR #190, open). User: "save items for me in this pr in a note file".
- Last commit: `Brand review: Fructis (083) …` + this note.
- Database: the NAS Postgres in `services/ingest/.env`. Latest snapshot
  `data/db-snapshots/smetka-20261210T221114Z.dump` ("through Fructis (083)").
- Uncommitted, on purpose: `services/ingest/brand_rules.py` (rules belong on
  `brand-rules-review`, never on review-brand) and `data/` (never committed).

## Done
- 001–083 in `review/brand/LOG.md`, ops in `review/brand/ops/`. This session:
  070 Maggi … 077 Labello, 078 Polimark, 079 Lino, 080 Finish, 081 Tikveš,
  082 Osogovski, 083 Fructis (one commit each, plus a TO-CHECK commit each).
- Helpers saved in `review/brand/helpers/` (were in a temp scratchpad), each
  smoke-tested on Fructis.

## Next steps
1. Confirm the order (see Blockers), then continue: Sensodyne, Chipsy, Gloss,
   Pedigree, Leona, Terea, Thomy, Vemilk, Barilla, Marlboro, Lucky Strike,
   Schogetten, Takovo, Eurokrem, Johnnie Walker … The full list comes from
   `review/brand/helpers/next_brands.sql`; drop names already in LOG.md headers.
2. Per brand (run from `services/ingest`, `H=../../review/brand/helpers`):
   - `PYTHONPATH=. uv run python ../../review/brand/brand_review.py dump "<Brand EN>" > /tmp/x.txt`
     Read the header (website, maker, aliases) and every gold with its listings:
     `awk '/^[0-9a-f]{8} /{split($0,a," \\| ");print "";print a[1]" | "a[3];next} /^    [0-9a-f]{8} /' /tmp/x.txt`
   - Write `../../review/brand/ops/0NN_<brand>.json` with `move` / `merge` /
     `split` (format in the `brand_review.py` docstring), then `apply` it.
     The apply order is move → merge → split; merging into a split's leftover
     needs a second ops file (`0NNb_…`). Every apply writes `_revert.json`.
   - Rename every gold: TSV `id8<TAB>mk<TAB>en` (without brand), then
     `PYTHONPATH=. uv run python $H/rename.py <tsv> "<Brand EN>" "<MK CAPS>" "<EN CAPS>"`.
     Check that "N of N renamed" matches the TSV's line count.
   - Images: run `$H/imageless.sql` with the brand into `<dir>/q.tsv` (2 tab
     columns), then from the repo root
     `PYTHONPATH=services/ingest timeout 2400 services/ingest/.venv/bin/python review/brand/image_sheet.py <dir>/q.tsv <dir>`,
     `services/ingest/.venv/bin/python review/brand/helpers/stack.py <dir> 6`, and Read each `allN.png`.
     Then `python3 review/brand/helpers/pick_images.py <dir> "<Brand EN>" review/brand/ops/0NNa_<brand>_images.json g8:frame …`
     and `apply` that file.
   - Append `## 0NN <Brand>, N chains` to LOG.md (what was merged, split,
     left alone and why, names, image count). Commit with the
     Co-Authored-By line and push.
   - TO-CHECK: `git worktree add <tmp> -B brand-rules-review origin/brand-rules-review`,
     insert a bullet before `\n## Kept apart on purpose`, commit
     "Brand review TO-CHECK: <Brand>", push, then remove the worktree.
3. Every ~6 brands, snapshot and keep 3 (command in LOG.md's header, then
   `ls -t data/db-snapshots/*.dump | tail -n +4 | while read f; do rm -f "$f" "${f%.dump}.info.txt"; done`).

## Decisions (user's, with reasons)
- Names start with the brand in capitals in MK and EN; maker words
  (Garnier, Podravka, Jogo Merkur) are dropped; never a chain name in a name.
- Two listings one chain sells side by side stay apart, except obvious dm
  OCR twins. Bonus packs (500+250), gift sets (+ glasses) and short-date
  ("КРАТОК РОК") listings stay on their own. Zegin's sizeless code listings
  are left alone.
- Merging two brands that have websites needs the user's OK ("ok-url").
- Images: exact pack only, copied to R2 (never hotlinked). No sets,
  other-market packs, watermarks, hands or shop badges; skip one when the
  size can't be told from the pack. Counter cheese gets none.
- Snapshots: at most 3 kept, not after every brand.

## Blockers / needs from the user
- Order: `next_brands.sql` ranks brands at 12–13 chains (Kraš, Schauma,
  BebiVita, Listerine, Gillette Blue, Jana, Nutella, Aquafresh, Parodontax,
  Kit Kat, Nesquik, Taft, Bref, Domestos, 7Days …) with no LOG section,
  ahead of the current 11-chain group. The earlier ranking probably counted
  chains differently (Amaro, Tinex and the pharmacies joined later). Ask the user
  whether to do those first.

## Verify on resume
- `git log --oneline -1 origin/review-brand`: expected "handoff: brand review"
- `grep -c '^## 0' review/brand/LOG.md`: expected 82
