# Task: brand, manufacturer, chain and category text in Macedonian, English and Albanian

Written 2026-11-22 for the second account, working on branch
`claude/translations`. Delete this file and `docs/tasks/translations/` once
the branch merges.

The public site shows brands, manufacturers and chains. Their text sits in
the base columns: `brands.canonical_name` (Macedonian), `canonical_name_en`,
`description` (English); `manufacturers.name`, `name_en` (often empty),
`description` (English); `chains.name`. Migration
`services/api/drizzle/0066_translations.sql` adds `brand_translations`,
`manufacturer_translations` and `chain_translations`, and migration
`0067_category_translations.sql` adds `category_translations`
(`categories.name` is Macedonian, `name_en` English): one row per entity
and locale (`mk`, `en`, `sq`) with `name` and `description`, both nullable.
A null falls back, in the order requested locale, then English, then
Macedonian (`LOCALE_FALLBACK` in `packages/shared-types/src/translation.ts`).
Never edit `canonical_name` to translate it: matching depends on it.

There are two parts. Do part 1 first; part 2 can follow in the same branch.

## Part 1: the translations (no database needed)

Inputs, in `docs/tasks/translations/input/` (from
`services/ingest/translations_offline.py export`):

- `brands.jsonl`: `id`, `name_mk`, `name_en`, `description_en`, `maker`,
  `website`, `translated` (locales already done). About 7,760 rows.
- `manufacturers.jsonl`: `id`, `name`, `name_en`, `description_en`,
  `country`, `website`. 861 rows; 813 have no `name_en`.
- `chains.jsonl`: `id`, `name`, `website`. 17 rows.
- `categories.jsonl`: `id`, `name_mk`, `name_en`, `department_en` (the
  parent; null for the 26 departments). 497 rows.

Translate them yourself, reading each one. Don't call an LLM API and don't
write code that produces the translations (no word-for-word dictionaries or
machine translation libraries). Scripts are fine for reading and writing the
files.

Write answer lines to `docs/tasks/translations/output/<entity>_<locale>_NN.jsonl`
(about 500 lines per file, `NN` from 01), one JSON object per line:

```
{"entity": "brand", "id": "<uuid>", "locale": "sq", "description": "..."}
{"entity": "brand", "id": "<uuid>", "locale": "sq", "name": "...", "description": "..."}
{"entity": "manufacturer", "id": "<uuid>", "locale": "en", "name": "Eta Kamnik"}
```

What to write:

| Entity | `mk` | `sq` | `en` |
|---|---|---|---|
| brand | description | description; name only if it differs from `name_en` | nothing (base columns hold it) |
| manufacturer | description | description; name only if it differs from the English name | name, only where `name_en` is empty |
| chain | nothing | name only if the chain uses a different name in Albanian | name, only if it differs from `name` |
| category | nothing | name, always | nothing |

Rules:

- **Names are the brand's own.** A brand or company name is not translated.
  Albanian uses the brand's Latin name ("Natureta", not a translation of it),
  and a company's legal form stays as written (DOOEL, d.o.o., Sh.p.k.). The
  English manufacturer name is the company's own Latin spelling, from its
  website when the input has one; transliterate a Macedonian name only when
  no official spelling is known (Цермат -> Cermat).
- **Translate the meaning, keep the facts.** Same facts as the English
  description, nothing added, nothing dropped: no new claims about origin,
  ingredients, health, allergens or pork. Keep numbers, units and product
  names as they are.
- **Macedonian:** standard literary Macedonian in Cyrillic. Brand names inside
  the text keep their Macedonian spelling from `name_mk` where there is one.
- **Albanian:** standard Albanian (the literary standard used in North
  Macedonia and Albania), with ë and ç, in Latin script, no Cyrillic. Brand
  names stay in Latin, as in `name_en`.
- **Category names** are short shop-shelf labels: the usual Albanian word a
  supermarket in North Macedonia or Albania would put on the shelf or the
  web shop ("Qumësht dhe produkte qumështi"), first word capitalised like the
  Macedonian name, consistent across siblings in one department.
- About as long as the source (the import rejects under half or over twice
  its length).
- When you can't tell what a description means, skip that row and list its
  id in `docs/tasks/translations/output/skipped.md` with the reason.

Start with categories and chains, then manufacturers, then brands in input order. Commit and
push each finished file to `claude/translations` so the owner can import as
you go. The owner runs, locally:

```
cd services/ingest
uv run translations_offline.py import ../../docs/tasks/translations/output/<file>.jsonl            # dry run: lists rejected lines
uv run translations_offline.py import ../../docs/tasks/translations/output/<file>.jsonl --apply --model <model>
```

The checks are `_check()` in `translations_offline.py`
(`tests/test_translations_offline.py`): known id and locale, no Cyrillic in
`sq`/`en`, Cyrillic in `mk` descriptions, length, and the brand's Latin name
kept in Albanian descriptions. Run `uv run pytest -q tests/test_translations_offline.py`
if you change them.

## Part 2: show them (code)

Follow the root `CLAUDE.md` and each module's `CLAUDE.md`. In short:

1. **API** (`services/api`, landing module): a `locale` query parameter
   (`mk` | `en` | `sq`, default `mk`) on the landing endpoints that return
   brands, manufacturers, chains or categories (department filters, brand
   category chips, product facts) (hero, chain page, brand page, product
   page, deals and compare lists, brand ribbon, sitemap as needed). Resolve
   name and description in SQL or a helper in `landing.helpers.ts` with a
   spec: translation row for the locale, then the base column for that
   locale, then the fallback order. Keep the response shapes; only the text
   changes. Zod schema in `packages/validation`, client methods in
   `packages/api-client`, types in `packages/shared-types`, all in the same
   change; rebuild the packages.
2. **Admin** (`apps/web` `/admin`): a Translations section on the brand,
   manufacturer and chain cards and the category admin: per locale, name and description, saved
   through new admin endpoints that set `updated_by` from the request.
3. **Web locale** (`apps/web`): read the locale from the URL (`/sq/...`,
   `/en/...`, Macedonian unprefixed), pass it to the queries, add `hreflang`
   alternates and a language switch in the header. Read the Next.js docs in
   `apps/web/node_modules/next/dist/docs/` first; this version differs from
   what you know. The site's own interface text (buttons, headings) is a
   separate task; leave it in place.

**Not in this task:** the search-result descriptions (`productDescription()`
and the brand and chain page descriptions in
`apps/web/src/utils/helpers/seo.helpers.ts`) stay English for now. They
describe the page, so they get localised once every page's content is
final; the owner decides when.

Update `services/api/CLAUDE.md`, `apps/web/CLAUDE.md` and
`.claude/rules/ui-components.md` in the same commits. This branch starts from `claude/storefront-pages` (the landing pages it
changes live there); open its PR to `master` after that branch merges, once
part 2 works; part 1's files can go in it and are deleted after import.
