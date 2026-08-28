# Сметка — scaffolding brief

Give this to Claude Code as the initial task. It describes structure and
contracts only. Do not implement business logic yet — scaffold, then build in
the order given in §8.

---

## 1. What this is

Mobile-first grocery spending tracker for North Macedonia.

Users photograph fiscal receipts. The app extracts line items, shows what they
actually spend, computes their personal inflation, and notifies them when
products they buy regularly go on promotion at a store they use.

Retail price lists are published daily by law (Consumer Protection Law
amendments, in force 18 April 2025) — per store, updated by 10:00, including
regular price, unit price, promotional price, discount %, and promotion dates.
We archive these daily.

**Differentiator:** existing competitors (pazarluk.mk, najdicena.mk) are
anonymous, stateless, web-only. They cannot personalise. This can.

---

## 2. Monorepo

pnpm workspaces + Turborepo for the TS side. Python services are standalone
(uv or poetry), not part of the pnpm workspace.

```
smetka/
├── apps/
│   ├── mobile/              Expo (React Native, TypeScript)
│   └── web/                 Next.js — landing page only for v1
├── services/
│   ├── api/                 NestJS
│   └── ingest/              Python: archiver + parsers  (NOT in pnpm workspace)
├── packages/
│   ├── shared/              TS types + zod schemas shared by api/mobile/web
│   └── config/              eslint, tsconfig, prettier base configs
├── infra/
│   ├── docker/              Dockerfiles + compose for local dev
│   └── migrations/          SQL migrations (source of truth for schema)
├── docs/
│   ├── SPEC.md
│   └── receipt-format.md    parsed layout of MK fiscal receipts (see §6)
├── turbo.json
├── pnpm-workspace.yaml
└── README.md
```

---

## 3. Stack

| Layer | Choice | Notes |
|---|---|---|
| Mobile | Expo (managed), TypeScript | expo-camera, expo-notifications |
| OCR | on-device: ML Kit (Android) / Vision (iOS) | **receipt images never leave the phone** |
| QR | expo-barcode-scanner | must read **raw bytes**, not decoded string |
| API | NestJS + Fastify adapter | |
| ORM | Prisma | raw SQL via `$queryRaw` for `pg_trgm` matching |
| DB | PostgreSQL 16 + `pg_trgm` | |
| Ingest | Python 3.12: httpx, pdfplumber, pandas, lxml, rapidfuzz | |
| Web | Next.js (App Router) | landing only; product pages later |
| Auth | email magic link | no passwords |
| Push | Expo Push | |
| Hosting | ingest + archive on Synology (Docker); API + Postgres on VPS | |

---

## 4. Database schema

`infra/migrations/` is the source of truth. Prisma schema is generated to match.

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

chain(id, slug UNIQUE, name)

store(
  id, chain_id → chain, external_id, name, address, city,
  lat, lng, geocode_confidence,
  UNIQUE(chain_id, external_id)
)
-- external_id = the chain's own id in its price list (Vero "89", KAM "31")

fiscal_device(
  id, serial UNIQUE, store_id → store, first_seen_at
)
-- from receipt QR; several tills per store. Maps a scan to a store with
-- certainty, no OCR needed.

product(
  id, brand, canonical_name,
  size_value, size_unit,          -- normalised to g / ml / count
  unit_type,                       -- 'weight' | 'volume' | 'count'
  category, image_url
)

product_alias(
  id, chain_id → chain,
  raw_string,                      -- catalogue name OR receipt name
  chain_sku,                       -- e.g. Vero "J6301170" — nullable
  product_id → product,
  confidence, source,              -- 'auto' | 'manual' | 'user_correction'
  created_at,
  UNIQUE(chain_id, raw_string)
)
CREATE INDEX ON product_alias (chain_id, chain_sku);

price_observation(
  id, store_id → store, raw_string, product_id → product NULL,
  price, unit_price,
  is_promo, regular_price, discount_pct, promo_start, promo_end,
  in_stock, observed_on,
  UNIQUE(store_id, raw_string, observed_on)
)

app_user(id, email, home_city, push_token, created_at)

receipt(
  id, user_id → app_user, store_id → store NULL,
  device_serial, receipt_number,   -- from QR
  purchased_at, total, vat_total,
  parse_status,                    -- 'ok' | 'total_mismatch' | 'manual'
  UNIQUE(device_serial, receipt_number)   -- deduplication
)

receipt_line(
  id, receipt_id → receipt, chain_sku, raw_string,
  qty, unit_price, line_total, vat_class, product_id → product NULL
)

user_product_stat(
  user_id, product_id, purchase_count, avg_interval_days,
  last_purchased_at, avg_price_paid, muted,
  PRIMARY KEY (user_id, product_id)
)

notification_log(id, user_id, product_id, store_id, sent_at, acted_on)
```

`price_observation` is the irreplaceable asset. Everything else is derived.

---

## 5. Service responsibilities — keep these separate

**`services/ingest` (Python, on Synology, cron via DSM Task Scheduler)**

Two stages, deliberately decoupled:

1. `archiver.py` — fetch raw files from every chain, store content-addressed by
   sha256 under `/volume1/smetka/archive/blobs/`, write
   `manifests/{date}.json`. **No parsing.** Runs 10:35 daily.
2. `parse.py` — read blobs from the archive, produce `price_observation` rows,
   write to Postgres. Idempotent and re-runnable over any date range, so a
   parser fix in November can be replayed over August.

One adapter module per chain. Adapters return URL lists (archiver) or parse a
blob to rows (parser). They contain no business logic.

Chains: vero (static HTML, `/{store}_{page}.html`), kam (dated PDFs,
`/{YYYY}/{MM}/{DD}/{store}.pdf`), then tinex, kipper, stokomak, ramstore, zito,
kitgo — formats TBD.

**`services/api` (NestJS, VPS)**

Never touches the archive or a PDF. Reads/writes Postgres only.

Modules: `auth`, `receipts`, `products`, `prices`, `matching`, `notifications`,
`admin`.

**`apps/mobile` (Expo)**

Camera → QR + photo → on-device OCR → POST parsed lines. Never uploads images.

---

## 6. Fiscal receipt format (verified, Vero)

Header: shop name, address, tax number, store label.

Item block, two lines per item:

```
J6301170                 1 x 79,00
SAPUN ZA PRAVEWE BAL        79,00 A
```

- Line 1: `chain_sku` (letter + 7 digits), qty, ` x `, unit price
- Line 2: product name (truncated, mixed Cyrillic/Latin transliteration),
  line total, VAT class letter
- VAT classes: `A`=18%, `Б`=5%, `В`=10%, `Г`=0%

Footer: `ВКУПЕН ПРОМЕТ` (total), VAT breakdown, `ДАТУМ dd-mm-yyyy hh:mm:ss`,
device serial `ACnnnnnnnnn`.

QR payload: `AC{serial}AC{serial}AC{receipt_no}` + trailing non-UTF8 bytes.
**Read as bytes.** Gives store identity and deduplication; no items, no total.

**Validation gate:** `sum(line_total) == ВКУПЕН ПРОМЕТ`. On mismatch, set
`parse_status='total_mismatch'` and ask the user to retake. Never silently
store a bad parse.

**Key consequence:** `chain_sku` makes within-chain matching a dictionary
lookup, not fuzzy matching. Personal history and personal inflation need no
string matching at all.

---

## 7. Matching pipeline (`services/api/matching`)

Only needed for cross-chain comparison, not for personal history.

1. Normalise: uppercase, strip punctuation, transliterate Cyrillic→Latin.
2. Parse: size regex (`270ГР`, `0.75Л`, `5Х75Г`, `76/1`) → base units;
   brand from a brand list; remainder = descriptor.
3. Block: candidates must share normalised size + category.
4. Score: `token_set_ratio` on descriptor.
5. Decide: auto-accept / new product / review queue.
6. Write `product_alias`; never recompute that string.
7. Sanity check: unit price differing >3× across chains ⇒ flag, don't publish.

---

## 8. Build order

Scaffold everything in §2, then implement strictly in this order:

0. **Archiver.** Time-critical — every unarchived day is history that cannot be
   recovered. Ship this before anything else. Also backfill KAM by walking
   `/{YYYY}/{MM}/{DD}/` back to 2025-04-18.
1. Parsers → `price_observation`.
2. Receipt capture (QR + OCR) → `receipt`, `receipt_line`; spending screens.
   Within-chain only. Useful with one user and zero mapping.
3. Personal inflation: their own basket, now vs 3/6/12 months ago.
4. Product mapping: ~300 staples by hand, then demand-driven from real receipts.
5. Cross-chain comparison + push notifications.
6. Public product pages with price history (only once several months of
   archive exist — no history means competing head-on with pazarluk and losing).

---

## 9. Privacy — build these in from the start

- Receipt images never leave the device; OCR is on-device.
- Store purchases, not identity. No names, no card numbers, no loyalty IDs.
- One-tap export and hard delete.
- No third-party analytics SDK that can see purchase data. **No Meta pixel.**
- Aggregate data may be published/licensed only anonymised, only for cohorts
  ≥100 users. Never individual data.
- Notifications are opt-in and never paid placements.
- Build to GDPR standards (MK law mirrors it; also covers a future Serbia
  launch).

---

## 10. Out of scope for v1

Serbia and other markets · product images · social features · gamification ·
web app beyond a landing page · in-app shopping lists · fuel prices ·
requiring login before the user has scanned a receipt.

---

## 11. First task for Claude Code

Scaffold §2 with working toolchains and nothing else:

- pnpm workspace + Turborepo, shared eslint/tsconfig/prettier in
  `packages/config`
- `apps/mobile`: Expo TS app that builds and runs
- `apps/web`: Next.js App Router, one static page
- `services/api`: NestJS + Fastify, `/health` endpoint, Prisma connected
- `services/ingest`: Python project (uv), `archiver.py` skeleton with the
  adapter interface and the vero + kam adapters, Dockerfile for Synology
- `infra/migrations`: first migration creating §4, with `pg_trgm`
- `infra/docker`: compose with Postgres 16 for local dev
- `packages/shared`: types generated from the Prisma schema
- README with setup steps

Do not implement parsing, OCR, matching, or notifications yet.
