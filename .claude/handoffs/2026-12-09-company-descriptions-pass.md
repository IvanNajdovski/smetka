# Company pages + descriptions pass — handoff 2026-12-09

## Goal
1. Company pages public, company directory cards with brands + filters.
2. Go through every company in batches: rewrite each maker's description and
   its brands' descriptions (EN, MK, SQ), check country of origin, check that
   brand → maker links are right. Anything that doesn't add up: research it
   (different queries, local languages, stored websites, shop labels) and log
   what stays unconfirmed.

## Where things are
- Branch: `claude/maker-cards` (this commit). No PR yet.
- Code changes API + `@smetka/shared-types` + `@smetka/validation` + web:
  deploy together; no migration.
- Data work is written straight to the NAS DB (not in git). Logs and revert
  files: `data/logs/descriptions_*`, `maker_*_20261209.json`,
  `brand_conflict_fixes_20261209T*.json`, `brand_fixes_resana_petit_kiki_20261209.json`,
  `silver_names_*`, `gold_names_resana_petit_20261209.json` (local only, `data/` isn't committed).
- Running list of unconfirmed facts: `data/logs/descriptions_unconfirmed.md`.

## Done
- Company pages public: `apps/web/src/app/[locale]/companies/**`, header/mobile
  nav links ungated, sitemap includes companies. Directory: department and
  country filters (`landing.service.ts` `companyDirectory`/`companyDirectoryFacets`),
  cards with description + brand logo tiles. `tsc --noEmit` passes for web and api.
- Batch 1 (companies 1–20) and batch 2 (21–45): makers + ~300 brands, 3 languages.
- Link fixes (all researched, sources in the unconfirmed log): Herba candies split
  to Šumi; Vinobran unlinked; C Minas back to Atlantic (Ramstore label), dead
  website removed; Strumka → Grozd; Gorsko website fixed; Kekec → Atlantic (Osem);
  Scholl unlinked (Yellow Wood); Apetit → new maker Apetit Group (Kosovo);
  Resana split (Eko Resana pastries, Milka Choco Jaffa, Favoria, Chokoland);
  Petit Beurre rows moved to their bakers, rest generic; Kiki peanut butter →
  new brand Kiki Puter / maker Beyond (Serbia).

## Next steps
1. Batch 3 = companies 46–70:
   `cd services/ingest && PYTHONPATH=. uv run python descriptions_export.py 45 25 > /tmp/b03.txt`
   (`## M` maker lines, `- B` brand lines; skip `DISTRIBUTED` brands, they're
   written under their own maker).
2. Draft JSON `{"makers":[{id,en,mk,sq,country?}],"brands":[{id,en,mk,sq}]}`,
   save as `data/logs/descriptions_batch03_*.json`, apply with
   `PYTHONPATH=. uv run python descriptions_apply.py <file>` (prints
   "written N of N", writes `<file>_revert.json`).
3. Before writing, check every doubtful brand → maker link (read listings'
   raw names first; they often name the maker, e.g. "ГРОЗД", "МАРБО").
   Fix links with `brand_fix_ops.py` (gold step takes minutes over the NAS:
   no short timeout). Rebuild names with `rebuild_silver_names.py --ids`,
   never `--stale` (it would rename 688 unrelated rows, many worse).
   Gold names don't follow; fix them by hand.
4. Continue until all ~1,050 companies are done; then open a PR for this branch.

## Decisions (user's)
- Process by batch, include related brands, country of origin, richer text.
- "Dig deeper, use different queries" and record what stays unconfirmed.
- Nelt = Serbia; Malena = MK (МИКОМ-98, Kočani).
- Brands have no country column; origin goes in the text.

## Still open
- Eko Resana's maker (likely the Resana pastry shop in Strumica, unconfirmed).
- Stokomak "Ресана … прелиена со чоколадо 135гр" rows: maker unknown, left under Resana.
- Herba alias follow-up in `brand_rules.py` (main checkout has uncommitted work there).
- Optional brand country column (asked, no answer).

## Verify on resume
- `PYTHONPATH=. uv run python descriptions_export.py 20 2` — first maker PepsiCo with the new text.
