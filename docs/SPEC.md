# Сметка — technical spec

Receipt-based grocery spending tracker for North Macedonia. Users scan fiscal
receipts, see what they actually spend, get their personal inflation rate, and
receive notifications when products they regularly buy go on promotion nearby.

Differentiator: existing comparison sites (pazarluk.mk, najdicena.mk) are
anonymous and stateless. They cannot personalise. This can.

---

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Mobile | React Native + Expo | One codebase, camera, native push, ML Kit OCR |
| OCR | on-device (ML Kit / Vision) | free, fast, receipt images never leave the phone |
| API | Python + FastAPI | scrapers are Python; share the parsing code |
| DB | Postgres (+ `pg_trgm`) | relational matching work, trigram similarity in SQL |
| Scrapers | Python (httpx, pdfplumber, pandas, rapidfuzz) | one adapter per chain |
| Scheduler | cron on the VPS, or GitHub Actions | daily at 10:30 (mandate says updated by 10:00) |
| Raw archive | object storage (Cloudflare R2 / Backblaze) | cheap, append-only, never delete |
| Hosting | Hetzner VPS, EU region | ~€5/mo, close to MK |
| Auth | magic link (email) or phone OTP | no passwords; Supabase is the fast path |
| Push | Expo Push Notifications | works on both stores |

**Fast path if solo:** Supabase gives Postgres + auth + storage + row-level
security in one, which removes about a week of plumbing. Use plain Postgres if
you'd rather not depend on it.

**Repo layout**

```
/apps/mobile          Expo app
/services/api         FastAPI
/services/scrapers    one module per chain + shared normaliser
/packages/shared      product parsing rules used by both scraper and API
/data/archive         (gitignored) raw downloads
```

---

## 2. Schema (core)

```sql
chain(id, name, slug)

store(id, chain_id, external_id, name, address, city,
      lat, lng, geocode_confidence)
-- external_id is the id in that chain's price list (Vero "89", KAM "31")

product(id, brand, canonical_name, size_value, size_unit,
        unit_type, category, image_url)
-- size normalised to g / ml / count

product_alias(id, chain_id, raw_string, product_id,
              confidence, source, created_at)
-- source: 'auto' | 'manual' | 'user_correction'
-- UNIQUE(chain_id, raw_string) -- the lookup that makes this cheap

price_observation(id, store_id, raw_string, product_id,
                  price, unit_price, is_promo, regular_price,
                  discount_pct, promo_start, promo_end,
                  in_stock, observed_on)

app_user(id, created_at, home_city, push_token)

receipt(id, user_id, store_id, purchased_at, total, raw_source)
receipt_line(id, receipt_id, raw_string, product_id, qty, price)

user_product_stat(user_id, product_id, purchase_count,
                  avg_interval_days, last_purchased_at, muted)
-- recomputed after each receipt; drives notification timing

notification_log(id, user_id, product_id, store_id, sent_at, acted_on)
```

`price_observation` is the asset. Everything else is derived or can be rebuilt.

---

## 3. Build phases

### Phase 0 — Archiver (do this first, this week)
- One adapter per chain, writing raw files to `archive/{chain}/{date}/`.
- No parsing. No app. Just collect.
- Daily cron. Alert yourself if a chain returns nothing.
- **Irreversible if delayed.** Every day not archived is history you cannot buy.

### Phase 1 — Parse and store
- Parse archive into `price_observation` with `product_id` NULL.
- Per-chain parsers; keep the raw string always.
- Backfill from the archive whenever a parser improves.

### Phase 2 — Receipt scan → personal spending
- Camera → on-device OCR → line items → `receipt_line`.
- Within-chain matching only (easy: same naming convention).
- Screens: receipt list, monthly spend, spend by category.
- **Useful with one user and zero mapping.** Ship this to 10 people.

### Phase 3 — Personal inflation
- Same basket, now vs 3/6/12 months ago, from their own receipts.
- Still no cross-chain mapping required.
- This is the shareable number. Make the share card good.

### Phase 4 — Product mapping
- Seed ~300 staples by hand first.
- Then demand-driven: only resolve strings that appear in real receipts.
- Review queue UI for the ambiguous middle band.

### Phase 5 — Comparison + notifications
- "Your basket would cost X at Kipper."
- Push: exact matches only, stores in their history only, promo end date included.
- Default one digest/week. Measure whether the *next* receipt shows they bought it.

---

## 4. Matching pipeline

1. **Normalise** — uppercase, strip punctuation, transliterate Cyrillic→Latin.
2. **Parse** — size regex (`270ГР`, `0.75Л`, `5Х75Г`, `76/1`) → base units;
   brand from a growing brand list; remainder = descriptor.
3. **Block** — candidates must share normalised size and category.
4. **Score** — `rapidfuzz.token_set_ratio` on descriptor.
5. **Decide** — auto-accept / new product / review queue.
6. **Write alias** — never recompute that string again.
7. **Sanity check** — if unit prices differ >3x across chains, flag not publish.

Receipt strings are harder than catalogue strings (truncated, abbreviated) but
highly repetitive, so cost is per unique string per chain, not per receipt.

---

## 5. What's needed from you — location data

This is the part no code can do for you.

**Store list per chain.** Each chain publishes locations (e.g. KAM's
`kam-prodavnici.nspx`). Scrape name + address + city. ~500–700 stores total
across all chains.

**The hard bit: linking price-list IDs to physical stores.** Vero's price list
says store `89` = "ВЕРО 01". KAM's is `31.pdf`. Neither tells you the address.
You need `external_id → real store` for every chain. Expect this to be partly
manual — cross-reference store names, or open each price list and match against
the chain's own store list. Budget a few evenings. Do it once, store it, done.

**Geocoding.** Run addresses through Nominatim (free, rate-limited) or Google
Geocoding. Macedonian addresses geocode badly, so:
- store a `geocode_confidence`
- eyeball every result on a map before trusting it
- fix the worst by hand — you know Skopje, this is quick for you specifically

**User location — keep it minimal.**
- Ask for city at signup, nothing more.
- Infer their actual stores from their receipts (the receipt names the store).
- No background location tracking. No "near me" permission at signup.
- Only relax this later if a real feature needs it.

**Product availability per store** is already in the data — Vero publishes
`Достапност во продажен објект` (Да/Не), which the mandate requires. Store it;
never recommend an out-of-stock item.

---

## 6. Things to decide before writing much code

- [ ] Does your fiscal receipt have a QR code, and does it resolve to line items?
      (Decides: structured parse vs OCR. Big fork.)
- [ ] Basket test: 20 staples × 5 chains. Is the spread >10%?
      (If not, the comparison layer isn't worth building.)
- [ ] Ask 5 non-developers: would you photograph receipts for a month?
- [ ] Privacy policy — you're storing purchase history. Decide now what you will
      and won't do with aggregate data, and say it plainly in the app.

---

## 7. Deliberately out of scope for v1

Serbia and other markets · product images · social/sharing features ·
gamification · web app · in-app shopping lists · fuel prices ·
anything requiring a login before the user has scanned one receipt
