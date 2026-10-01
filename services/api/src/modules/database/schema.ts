import { sql } from 'drizzle-orm';
import {
  AnyPgColumn,
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import {
  BrandMatchStatusEnum,
  CategoryReviewProductTableEnum,
  MergeCandidateSourceEnum,
  MergeCandidateStatusEnum,
  ProductAliasSourceEnum,
  ProductUnitTypeEnum,
  ReceiptParseStatusEnum,
  SaleTypeEnum,
  UserRoleEnum,
  VatClassEnum,
} from '@smetka/shared-types';

export const productUnitTypeEnum = pgEnum(
  'product_unit_type',
  Object.values(ProductUnitTypeEnum) as [
    ProductUnitTypeEnum,
    ...ProductUnitTypeEnum[],
  ],
);
export const userRoleEnum = pgEnum(
  'app_user_role',
  Object.values(UserRoleEnum) as [UserRoleEnum, ...UserRoleEnum[]],
);
export const mergeCandidateSourceEnum = pgEnum(
  'merge_candidate_source',
  Object.values(MergeCandidateSourceEnum) as [
    MergeCandidateSourceEnum,
    ...MergeCandidateSourceEnum[],
  ],
);
export const mergeCandidateStatusEnum = pgEnum(
  'merge_candidate_status',
  Object.values(MergeCandidateStatusEnum) as [
    MergeCandidateStatusEnum,
    ...MergeCandidateStatusEnum[],
  ],
);
// which structured-catalog table a category_review_candidates row's
// productId points into — see that table's own comment for why there's
// no single FK possible.
export const categoryReviewProductTableEnum = pgEnum(
  'category_review_product_table',
  Object.values(CategoryReviewProductTableEnum) as [
    CategoryReviewProductTableEnum,
    ...CategoryReviewProductTableEnum[],
  ],
);
// silverProducts.brandStatus — see BrandMatchStatusEnum's own comment for
// why brandId alone (null vs set) can't carry this distinction.
export const brandMatchStatusEnum = pgEnum(
  'brand_match_status',
  Object.values(BrandMatchStatusEnum) as [
    BrandMatchStatusEnum,
    ...BrandMatchStatusEnum[],
  ],
);
// silverProducts.saleType — see SaleTypeEnum's own comment; orthogonal to
// categoryId, not a replacement for it.
export const saleTypeEnum = pgEnum(
  'sale_type',
  Object.values(SaleTypeEnum) as [SaleTypeEnum, ...SaleTypeEnum[]],
);
export const productAliasSourceEnum = pgEnum(
  'product_alias_source',
  Object.values(ProductAliasSourceEnum) as [
    ProductAliasSourceEnum,
    ...ProductAliasSourceEnum[],
  ],
);
export const receiptParseStatusEnum = pgEnum(
  'receipt_parse_status',
  Object.values(ReceiptParseStatusEnum) as [
    ReceiptParseStatusEnum,
    ...ReceiptParseStatusEnum[],
  ],
);
export const vatClassEnum = pgEnum(
  'vat_class',
  Object.values(VatClassEnum) as [VatClassEnum, ...VatClassEnum[]],
);

// row-insert bookkeeping only — for tables that are genuinely re-mutated
// over time (need to know staleness). Most tables just want createdAt below.
const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// row-insert time only, no updatedAt — for tables that are written once and
// never mutated in place (or whose "last changed" isn't meaningful yet).
// Deliberately not createdBy/updatedBy: almost every write in this schema is
// system-authored (parsers, matching, recompute jobs), not a user action, so
// a "who" column would be nullable-everywhere noise. The one place
// attribution will matter — product_aliases, once the review-queue feature
// exists — gets it added there specifically, not here.
const createdAt = {
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
};

// Who created / last changed a row, and with which LLM provider — added
// 2026-09-24 at the user's request, silver tables first (gold + brands
// next). createdBy/updatedBy always point at a real app_users row: an admin
// for UI edits, or a seeded system user (SYSTEM_USER_IDS in
// @smetka/shared-types — Claude Code, or the ingest scheduler) for
// automated writes, following preprop's "real seeded system-user row, not a
// nullable column" pattern. *_by_provider is the LLM provider behind an
// automated write (null for human edits). A Postgres trigger
// (stamp_row_actor(), migration 0036) fills these from the connection's
// session settings when the writer doesn't set them explicitly, so every
// services/ingest script — and ad-hoc SQL — is attributed without each one
// having to remember; the API sets updatedBy explicitly per request instead.
// updatedAt/updatedBy stay NULL until the row's first real change.
const actorProvenance = {
  createdBy: uuid('created_by')
    .notNull()
    .references(() => appUsers.id),
  createdByProvider: varchar('created_by_provider', { length: 20 }),
  // the concrete model behind that provider (e.g. 'z-ai/glm-5.2:free') —
  // added 2026-09-25, one provider serves models of very different quality
  createdByModel: varchar('created_by_model', { length: 100 }),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
  updatedBy: uuid('updated_by').references(() => appUsers.id),
  updatedByProvider: varchar('updated_by_provider', { length: 20 }),
  updatedByModel: varchar('updated_by_model', { length: 100 }),
};

export const chains = pgTable('chains', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 60 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  // manual admin entry, added 2026-09-15 — same "don't guess" discipline
  // as brands.websiteUrl: nullable, only ever set by a human.
  websiteUrl: varchar('website_url', { length: 512 }),
  // same logo/image split as brands: logoUrl is the clean chain mark
  // (favicon-style), imageUrl a broader representative photo — not one
  // field doing double duty, same reasoning as brands' own split.
  logoUrl: varchar('logo_url', { length: 512 }),
  imageUrl: varchar('image_url', { length: 512 }),
  // admin on/off switch for surfacing this chain's data in the app —
  // does NOT stop services/ingest from archiving/parsing/matching this
  // chain's data (that's a separate, unrelated pipeline this flag has no
  // wiring into yet); it only gates admin-facing/user-facing display.
  // Defaults true so every existing chain stays visible until an admin
  // deliberately turns one off.
  enabled: boolean('enabled').notNull().default(true),
  ...createdAt,
});

export const stores = pgTable(
  'stores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    // the chain's own id for this store in its price list, e.g. Vero "89", KAM "31" — not globally unique, only unique per chain
    externalId: varchar('external_id', { length: 60 }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    address: varchar('address', { length: 240 }).notNull(),
    city: varchar('city', { length: 120 }).notNull(),
    lat: numeric('lat', { precision: 9, scale: 6 }),
    lng: numeric('lng', { precision: 9, scale: 6 }),
    geocodeConfidence: numeric('geocode_confidence', {
      precision: 3,
      scale: 2,
    }),
    ...createdAt,
  },
  (table) => [
    uniqueIndex('stores_chain_id_external_id_idx').on(
      table.chainId,
      table.externalId,
    ),
  ],
);

// from a receipt QR (device serial ACnnnnnnnnn). Several tills per store —
// maps a scan to a store with certainty, no OCR needed.
export const fiscalDevices = pgTable(
  'fiscal_devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    serial: varchar('serial', { length: 40 }).notNull().unique(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('fiscal_devices_store_id_idx').on(table.storeId)],
);

// canonical grocery category (e.g. "Fresh Fruit", "Instant Coffee") — NOT a
// fixed enum, deliberately: same design as `products` itself, an LLM
// clustering pass discovers and names these from real per-chain category
// strings rather than a taxonomy hand-guessed in advance. See
// services/ingest/categorize.py and services/ingest/CLAUDE.md.
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // native-language (Macedonian Cyrillic) name — same never-translate
    // rule as products.canonicalName, see services/ingest/categorize.py
    name: varchar('name', { length: 120 }).notNull(),
    // English rendering, nullable, added alongside name not instead of it
    // — same pattern as products.canonicalNameEn
    nameEn: varchar('name_en', { length: 120 }),
    // nullable self-reference: null means this IS a main/top-level
    // category (e.g. "Alcoholic Drinks"); non-null means this is a
    // subcategory under that main one (e.g. "Vodka"). Two levels in
    // practice (a subcategory's own parent is never itself a
    // subcategory), not enforced at the schema level — see
    // services/ingest/categorize.py's assign_category_parents().
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id),
    ...createdAt,
  },
  (table) => [index('categories_parent_id_idx').on(table.parentId)],
);

// maps one chain's raw category/description string to a canonical category
// — same (chainId, rawString) -> canonical-row shape as productAliases,
// deliberately: it's the identical clustering problem at a much smaller
// scale (thousands of distinct strings, not 100k+), no reason to invent a
// different mapping shape. rawString here is price_observations.description
// (or products.category, same text), NOT the product's own raw_string.
export const categoryAliases = pgTable(
  'category_aliases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    rawString: varchar('raw_string', { length: 200 }).notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    confidence: numeric('confidence', { precision: 4, scale: 3 }).notNull(),
    source: productAliasSourceEnum('source').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('category_aliases_chain_id_raw_string_idx').on(
      table.chainId,
      table.rawString,
    ),
    index('category_aliases_category_id_idx').on(table.categoryId),
  ],
);

// Real entity + alias table for brands, same shape as categories/
// categoryAliases — deliberately NOT a free-text column like the
// existing products.brand, which has no dedup mechanism at all (two rows
// for the same real brand can carry different spelling/casing/script
// with nothing tying them together, confirmed live 2026-09-02/03). Part
// of the structured silverProducts model below, not used by the old
// products table.
// the company that MAKES a brand (added 2026-09-27, user decision) — kept
// out of `brands` on purpose: many makers aren't brands a shopper sees
// (Pomurske mlekarne behind "Livada", Mondelez behind "Milka"), and brands
// is the list services/ingest's brand matcher trusts, so company rows there
// would become wrong answers it can pick. A company that is also a
// consumer brand (Podravka) appears once in each table — two roles, not a
// duplicate. gs1Prefix is the GS1 company prefix (barcode start), for
// looking makers up from barcodes later (gs1katalog.mk).
export const manufacturers = pgTable('manufacturers', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 160 }).notNull().unique(),
  nameEn: varchar('name_en', { length: 160 }),
  country: varchar('country', { length: 60 }),
  websiteUrl: varchar('website_url', { length: 512 }),
  logoUrl: varchar('logo_url', { length: 512 }),
  gs1Prefix: varchar('gs1_prefix', { length: 12 }),
  notes: text('notes'),
  ...createdAt,
});

export const brands = pgTable('brands', {
  id: uuid('id').primaryKey().defaultRandom(),
  canonicalName: varchar('canonical_name', { length: 120 }).notNull().unique(),
  canonicalNameEn: varchar('canonical_name_en', { length: 120 }),
  // populated by services/ingest/brand_logos.py — an LLM-guessed real
  // domain per brand, checked against Google's favicon service (a
  // live-derived placeholder fingerprint distinguishes a real logo from
  // Google's generic no-favicon-found globe icon; see that script's own
  // CLAUDE.md section). Stores the live favicon URL directly, not a
  // downloaded copy. Nullable — many brands won't resolve to a real logo
  // (private-label/generic names, or ones the model isn't confident
  // guessing a domain for) and are deliberately left null rather than
  // storing a wrong guess.
  // the clean brand mark/icon — a favicon-style image, small and iconic
  logoUrl: varchar('logo_url', { length: 512 }),
  // a broader representative image (a product photo, hero banner, a
  // site's own og:image) — deliberately a SEPARATE field from logoUrl,
  // not the same slot: an og:image is often marketing photography, not
  // the clean brand mark logoUrl is meant to hold. Added 2026-09-04
  // alongside logoUrl, at the user's own request to keep the two
  // distinct rather than one field doing double duty.
  imageUrl: varchar('image_url', { length: 512 }),
  // manual admin entry (catalog-admin's new Brands page) — the brand's
  // real official site, distinct from logoUrl/imageUrl's own source (an
  // automated favicon/og:image guess); nullable, same "don't guess"
  // discipline as those two.
  websiteUrl: varchar('website_url', { length: 512 }),
  // manual admin flag, added 2026-09-05 — while attaching a website/image
  // by hand, an admin can notice a product linked to this brand looks
  // like it doesn't actually belong (a wrong cross-chain merge, or a
  // brand-resolution mistake upstream in services/ingest — see
  // audit_brand_consistency.py's own note on this exact failure class).
  // This just marks the brand for a later look via
  // getBrandProducts()/listBrands()'s filter — it doesn't itself move or
  // unmerge anything.
  checkRelatedProducts: boolean('check_related_products').notNull().default(false),
  // LLM-generated (services/ingest/generate_brand_descriptions.py), from
  // the brand's own websiteUrl content plus a sample of its real catalog
  // products — only ever populated for brands that already have
  // websiteUrl set (no domain-guessing here, same "don't guess" policy
  // as logoUrl/imageUrl). Nullable; a brand can also have a websiteUrl
  // with no description yet if the script hasn't reached it.
  description: text('description'),
  // free-form manual admin annotation — added 2026-09-12 for cases the
  // structured fields above can't capture: e.g. "confirmed real brand,
  // no official website exists" (Alfol), or any other finding worth
  // recording so a later pass doesn't re-investigate the same brand from
  // scratch. Deliberately separate from `description` (which is always
  // LLM-generated from a real websiteUrl) — this is always human-written.
  notes: text('notes'),
  // who makes this brand — nullable, most brands don't have one recorded
  // yet; filled by hand on the admin Brands page (see manufacturers above)
  manufacturerId: uuid('manufacturer_id').references(() => manufacturers.id, { onDelete: 'set null' }),
  // store brand: the retail chain this brand is the own label of (KAM's
  // "Spirit One", Spar's "Despar"). Added 2026-09-27. Only set when the chain
  // itself says so (its site / press) — NOT inferred from a brand being sold
  // at one chain only: plenty of real brands are exclusive to one chain and
  // still aren't its own label. manufacturerId stays null for these (the
  // real contract producer is unknown).
  privateLabelChainId: uuid('private_label_chain_id').references(() => chains.id, { onDelete: 'set null' }),
  ...createdAt,
});

// maps one raw brand string (any source) to a canonical brands row —
// same (rawText) -> canonical-row shape as categoryAliases, but rawText
// alone is the unique lookup key here (not scoped per chain) since the
// same brand spelling means the same brand regardless of which chain
// produced it.
export const brandAliases = pgTable(
  'brand_aliases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id),
    rawText: varchar('raw_text', { length: 120 }).notNull().unique(),
    // provenance only (e.g. "vero", "kam", "dm_hr") — not part of identity
    sourceChain: varchar('source_chain', { length: 40 }),
    ...createdAt,
  },
  (table) => [index('brand_aliases_brand_id_idx').on(table.brandId)],
);

// SILVER layer (medallion-architecture terms, adopted 2026-09-04) —
// validated, PER-CHAIN structured data, one row per distinct
// (chainId, rawString) — same identity unit product_aliases already
// uses, deliberately NOT per-store/per-day (no price here at all, that
// stays in price_observations). Brand/category are resolved/classified
// HERE, not deferred to a later cross-chain step — brand recognition and
// category classification aren't cross-chain problems, they're "what is
// this real-world thing" problems that apply even within one chain's own
// data. Cross-chain MATCHING (deciding two chains' silver rows are the
// same real product) is deliberately NOT this table's job — that's GOLD,
// a separate, not-yet-built layer.
//
// This used to sit alongside an older, independently-populated
// `catalog_products` table (the original "gold"-style structured-product
// attempt, template-built canonicalName off brand/variant/size columns).
// Dropped 2026-09-15: it was scoped to Vero+KAM only, same as this table,
// never grew beyond that, its exact-tuple matching underperformed the
// LLM-clustering approach this table uses (94 vs 231 matches on the same
// chain pair), and the two tables sharing one `brands` registry had
// already caused real duplicate-brand-entity bugs (same real brand
// resolved twice under the two independent pipelines). See git history
// for the removed table's schema if it's ever needed for reference.
// services/ingest/match_image_search.py (2026-09-06) — real product
// image sourcing via translate+search+verify — currently writes
// silverProducts.imageUrl directly, one search per (chainId, rawString)
// row. That's the wrong granularity once GOLD exists: the same
// real-world product gets independently searched once per chain that
// sells it, wasting LLM/search budget and risking two chains' aliases
// for one product ending up with two different images. Re-scope that
// pipeline to target GOLD directly once it's built, per that file's own
// CLAUDE.md note, rather than backfilling gold from silver's images
// after the fact.
export const silverProducts = pgTable(
  'silver_products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    rawString: varchar('raw_string', { length: 400 }).notNull(),
    chainSku: varchar('chain_sku', { length: 60 }),
    brandId: uuid('brand_id').references(() => brands.id),
    // the raw extracted brand text, kept alongside the resolved id —
    // real need found live 2026-09-04: when brand extraction/resolution
    // is inconsistent (the "Ливада" cheese case — same real product,
    // brand landed as "Ливада" on one raw string and the actual
    // manufacturer "Помурска Млекара" on another), having the raw text
    // is what lets a later consolidation pass fix it without
    // re-running extraction from scratch.
    brandRaw: varchar('brand_raw', { length: 120 }),
    // added 2026-09-15 — see BrandMatchStatusEnum's own comment for why
    // brandId alone (null vs set) can't distinguish "confirmed no brand
    // applies" (a raw butcher cut) from "not resolved yet" (a real brand
    // name sitting in raw_string that extraction missed, e.g. "Перутнина").
    // Default undetermined; only a review/classification pass moves it to
    // matched or unbranded, never a guess.
    brandStatus: brandMatchStatusEnum('brand_status').notNull().default(BrandMatchStatusEnum.Undetermined),
    // added 2026-09-15 — see SaleTypeEnum's own comment: orthogonal to
    // categoryId, since one category can hold both a raw-bulk item and a
    // prepared/ready-to-eat one. Default undetermined, same discipline.
    saleType: saleTypeEnum('sale_type').notNull().default(SaleTypeEnum.Undetermined),
    variant: varchar('variant', { length: 200 }),
    // can | glass | plastic | tetra | null — kept separate from variant
    // (packaging material vs. flavor/edition text)
    packaging: varchar('packaging', { length: 20 }),
    sizeValue: numeric('size_value', { precision: 12, scale: 3 }),
    sizeUnit: varchar('size_unit', { length: 16 }),
    unitType: productUnitTypeEnum('unit_type'),
    packageSize: integer('package_size').notNull().default(1),
    categoryId: uuid('category_id').references(() => categories.id),
    // the chain's own raw category/description text, when it has one —
    // same audit-trail split products.category/categoryId already uses
    categoryRaw: varchar('category_raw', { length: 200 }),
    canonicalName: varchar('canonical_name', { length: 400 }).notNull(),
    canonicalNameEn: varchar('canonical_name_en', { length: 400 }),
    barcode: varchar('barcode', { length: 20 }),
    imageUrl: varchar('image_url', { length: 512 }),
    // createdByProvider (was `source_provider`, renamed 2026-09-24): which
    // LLM provider produced this row's extraction/classify/brand-resolve at
    // creation. Added 2026-09-22 so a bad row can be correlated with the
    // provider behind it. NULL for rows imported before that column existed
    // (Vero+KAM, most of ramstore+spar) — not recoverable retroactively.
    ...actorProvenance,
    ...createdAt,
  },
  (table) => [
    uniqueIndex('silver_products_chain_id_raw_string_idx').on(table.chainId, table.rawString),
    // mirrors product_aliases' own (chainId, chainSku) unique index — needed
    // for receipts.service.ts's chainSku-learning lookup (see that module's
    // own comment) to detect a collision the same way the old table did.
    uniqueIndex('silver_products_chain_id_chain_sku_idx').on(table.chainId, table.chainSku),
    index('silver_products_brand_id_idx').on(table.brandId),
    index('silver_products_category_id_idx').on(table.categoryId),
    index('silver_products_brand_status_idx').on(table.brandStatus),
    index('silver_products_sale_type_idx').on(table.saleType),
    index('silver_products_created_by_idx').on(table.createdBy),
    index('silver_products_updated_by_idx').on(table.updatedBy),
  ],
);

// STAGING mirror of silverProducts, added 2026-09-23 at the user's own
// request after this session's grounding-audit incident (see
// services/ingest/CLAUDE.md's "Full-corpus quality audit + the
// brand_aliases cache-poisoning gotcha" section — a bad extraction run
// landed 1,204 cross-row-content-swapped rows directly in the real
// silver_products table, and poisoned brand_aliases in the process,
// before anyone looked at the data). Same exact column set as
// silverProducts (see that table's own comments for what each column
// means) so promotion is a straight column-for-column copy, no mapping
// logic to drift out of sync — deliberately NOT the same table with an
// `isStaging` flag: a genuinely separate table means a bad staging run
// can be wholesale truncated without any risk of an unindexed filter
// leaking a staging row into a real query, and it never touches
// priceObservations/silverProductsGoldProduct FKs at all until promotion
// (see below). No brandStatus/saleType columns — build_silver_products.py
// never sets those regardless of staging/non-staging, they're populated by
// a later review pass this table doesn't participate in.
export const silverProductsStaging = pgTable(
  'silver_products_staging',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    rawString: varchar('raw_string', { length: 400 }).notNull(),
    chainSku: varchar('chain_sku', { length: 60 }),
    brandId: uuid('brand_id').references(() => brands.id),
    brandRaw: varchar('brand_raw', { length: 120 }),
    variant: varchar('variant', { length: 200 }),
    packaging: varchar('packaging', { length: 20 }),
    sizeValue: numeric('size_value', { precision: 12, scale: 3 }),
    sizeUnit: varchar('size_unit', { length: 16 }),
    unitType: productUnitTypeEnum('unit_type'),
    packageSize: integer('package_size').notNull().default(1),
    categoryId: uuid('category_id').references(() => categories.id),
    categoryRaw: varchar('category_raw', { length: 200 }),
    canonicalName: varchar('canonical_name', { length: 400 }).notNull(),
    canonicalNameEn: varchar('canonical_name_en', { length: 400 }),
    barcode: varchar('barcode', { length: 20 }),
    imageUrl: varchar('image_url', { length: 512 }),
    ...actorProvenance,
    ...createdAt,
  },
  (table) => [
    uniqueIndex('silver_products_staging_chain_id_raw_string_idx').on(table.chainId, table.rawString),
    index('silver_products_staging_brand_id_idx').on(table.brandId),
    index('silver_products_staging_category_id_idx').on(table.categoryId),
    index('silver_products_staging_created_by_idx').on(table.createdBy),
    index('silver_products_staging_updated_by_idx').on(table.updatedBy),
  ],
);

// STAGING mirror of brandAliases, added alongside silverProductsStaging
// above for the exact same reason — a new brand-alias resolution written
// during a staging run must NOT reach the real, shared brand_aliases
// cache until the silver_products_staging row it was resolved for has
// actually passed the grounding audit. known_brand_id() in staging mode
// checks brandAliases (real, already-verified) first, then this table
// (this run's own not-yet-verified resolutions) — see
// services/ingest/promote_silver_staging.py for the promotion step that
// copies a surviving row's alias into the real table (only if raw_text
// isn't already cached there) and discards the rest by simply never
// copying them.
export const brandAliasesStaging = pgTable(
  'brand_aliases_staging',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id),
    rawText: varchar('raw_text', { length: 120 }).notNull().unique(),
    sourceChain: varchar('source_chain', { length: 40 }),
    ...createdAt,
  },
  (table) => [index('brand_aliases_staging_brand_id_idx').on(table.brandId)],
);

// GOLD layer (medallion architecture, added 2026-09-15) — the canonical
// cross-chain product silverProducts' own comment reserves this name for:
// silverProducts is validated PER-CHAIN data (one row per (chainId,
// rawString)), deliberately NOT cross-chain-matched. This table is what a
// user actually compares prices against — "Кожувчанка 1.5л" at Vero and
// "KOЖUVЧANKA 1.5L" at KAM converge on one goldProducts row so their
// prices are comparable at all.
//
// Matching algorithm ported from services/ingest/llm_match.py's own
// cross_chain_merge() — the ONE pass in that file proven to need
// category-gated blocking (unit_type + size + package_count alone was
// measured too loose once every category mixes together, e.g. 500g flour
// grouped with 500g cheese) — not its looser sync() pass. brandId is
// deliberately NOT a blocking key (only ~53% of silver_products currently
// has a resolved brandId — hard-requiring brand equality would silently
// miss real matches where only one chain's row is resolved), just
// informational context the LLM sees alongside category/size/unit.
export const goldProducts = pgTable(
  'gold_products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // nullable, same as silverProducts.brandId — private-label/unbranded
    // items are real, and brand resolution on the member silver rows may
    // itself still be incomplete.
    brandId: uuid('brand_id').references(() => brands.id),
    categoryId: uuid('category_id').references(() => categories.id),
    variant: varchar('variant', { length: 200 }),
    sizeValue: numeric('size_value', { precision: 12, scale: 3 }),
    sizeUnit: varchar('size_unit', { length: 16 }),
    unitType: productUnitTypeEnum('unit_type'),
    packageSize: integer('package_size').notNull().default(1),
    // inherited from its members' own saleType when they agree — see
    // SaleTypeEnum's own comment. Stored here too (not just derivable via
    // a member join) for the same query-convenience reason categoryId/
    // brandId are denormalized onto silverProducts rather than left as a
    // join-only fact.
    saleType: saleTypeEnum('sale_type').notNull().default(SaleTypeEnum.Undetermined),
    canonicalName: varchar('canonical_name', { length: 400 }).notNull(),
    canonicalNameEn: varchar('canonical_name_en', { length: 400 }),
    barcode: varchar('barcode', { length: 20 }).unique(),
    imageUrl: varchar('image_url', { length: 512 }),
    ...createdAt,
  },
  (table) => [
    index('gold_products_brand_id_idx').on(table.brandId),
    index('gold_products_category_id_idx').on(table.categoryId),
    // GiST, not GIN — this index backs the Catalog page's "similar
    // products" `<->` KNN trigram search (same shape
    // products_canonical_name_trgm_idx already serves for the old table).
    // GIN only supports the `%` bitmap-filter operator, not index-backed
    // `<->` ordering — see that index's own comment for the real
    // ~375ms-per-lookup regression this distinction caused live 2026-09-02
    // before it was caught with EXPLAIN ANALYZE.
    index('gold_products_canonical_name_trgm_idx').using('gist', sql`${table.canonicalName} gist_trgm_ops`),
  ],
);

// the relation table connecting many silverProducts rows to one
// goldProducts row — deliberately NOT a bare goldProductId column on
// silverProducts, to match this codebase's own established "raw/per-scope
// thing -> canonical thing" convention (brandAliases, categoryAliases,
// productAliases all use a separate relation table with confidence/
// source, never a plain FK column on the raw side) — same reasoning, not
// a new one. The unique index on silverProductId is what makes this
// one-to-many rather than many-to-many: one silver row can belong to at
// most one gold product, but a gold product can (and should) have one
// member per chain that sells it.
export const silverProductsGoldProduct = pgTable(
  'silver_products_gold_product',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id),
    silverProductId: uuid('silver_product_id')
      .notNull()
      .references(() => silverProducts.id),
    // same 0-1 LLM-match confidence scale llm_match.py's apply_block()
    // already established (0.95 attached-to-existing, 0.9 new cluster,
    // 0.6 ambiguous, 0.4 blind-create-as-last-resort, 0.5 fuzzy-safety-net)
    confidence: numeric('confidence', { precision: 4, scale: 3 }).notNull(),
    source: productAliasSourceEnum('source').notNull(),
    ...createdAt,
  },
  (table) => [
    uniqueIndex('silver_products_gold_product_silver_product_id_idx').on(table.silverProductId),
    index('silver_products_gold_product_gold_product_id_idx').on(table.goldProductId),
  ],
);

// one chain's published price for one item at one store on one day. This
// table is the irreplaceable asset — everything else is derived from or
// rebuildable against it. See docs/SPEC.md §4.
export const priceObservations = pgTable(
  'price_observations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id),
    rawString: varchar('raw_string', { length: 400 }).notNull(),
    // the SILVER-layer pointer (see silverProducts' own comment above) —
    // null until services/ingest/build_silver_products.py has run for this
    // chain (currently Vero + KAM only, see that script's own docstring).
    silverProductId: uuid('silver_product_id').references(() => silverProducts.id),
    price: numeric('price', { precision: 10, scale: 2 }).notNull(),
    // nullable: confirmed against real archived Vero/KAM data that a chain's
    // own "unit price" column is sometimes blank outright, and even when
    // present is on an inconsistent basis (per-100g vs per-piece vs a
    // seemingly wrong value) — see services/ingest/parsers/*.py
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }),
    // raw passthrough of the chain's own "Опис на стока" column — a real
    // category for Vero/Ramstore/Stokomak/Kipper, but confirmed live to
    // actually be a reformatted product name (not a category) for KAM. Used
    // as services/ingest/match.py's blocking key. A proper canonical
    // category taxonomy (ProductCategoryEnum) is deferred — see
    // services/ingest/CLAUDE.md.
    description: varchar('description', { length: 200 }),
    isPromo: boolean('is_promo').notNull().default(false),
    regularPrice: numeric('regular_price', { precision: 10, scale: 2 }),
    discountPct: numeric('discount_pct', { precision: 5, scale: 2 }),
    promoStart: timestamp('promo_start', { withTimezone: true }),
    promoEnd: timestamp('promo_end', { withTimezone: true }),
    // Vero's "Достапност во продажен објект" (Да/Не) — never recommend an out-of-stock item
    inStock: boolean('in_stock').notNull().default(true),
    observedOn: timestamp('observed_on', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    ...createdAt,
  },
  (table) => [
    uniqueIndex('price_observations_store_raw_string_observed_on_idx').on(
      table.storeId,
      table.rawString,
      table.observedOn,
    ),
    // catalog-admin's "attach item" search (searchUnmatched) filters
    // raw_string with an ILIKE '%term%' pattern across all 2M+ rows here —
    // real live bug found 2026-09-03: with no index at all, that was a
    // parallel seq scan over the full table (confirmed via EXPLAIN ANALYZE,
    // ~1.5s+ per query, worse under concurrent background ingest load),
    // which read as the search box just not working from the UI. Unlike
    // products.canonical_name's trigram index above, this one only ever
    // needs the `%` pattern-match operator (no `<->` KNN ordering here) —
    // GIN's gin_trgm_ops is the right operator class for that, not GiST.
    index('price_observations_raw_string_trgm_idx').using(
      'gin',
      sql`${table.rawString} gin_trgm_ops`,
    ),
    // price history for a product across stores/time — the core comparison
    // query, now keyed on the silver-layer pointer since gold-level lookups
    // (watchlist, receipts stats) resolve a gold product's member
    // silverProductIds first, then filter this table by that set — see
    // watchlist.service.ts's cheapestStores().
    index('price_observations_silver_product_id_observed_on_idx').on(
      table.silverProductId,
      table.observedOn,
    ),
  ],
);

// Serbia (RS) — genuinely separate from the MK tables above, not a shared
// `country` column on `priceObservations`/`stores` (deliberate decision,
// not an oversight — see services/ingest/CLAUDE.md's RS section). Real
// structural differences drove this, confirmed live against data.gov.rs,
// not assumed from the original brief:
// - No store/outlet identity at all. `Naziv trgovca - formata` (traderFormat
//   below) is a price-list FORMAT/TIER label ("IDEA MARKETI _ Cenovnik I0"
//   vs "...Rplus"), not a physical store — RS's national portal publishes
//   at trader+format granularity, not per-store like every MK chain does.
//   So there's no `rsStores` table mirroring MK's `stores` — nothing real
//   to put in it.
// - Real EAN barcodes exist (`barcode` below) — MK's `rawString` free-text
//   matching pipeline has no equivalent here, and doesn't need one; barcode
//   is exact-match product identity for RS, once matching is ever built for
//   this side.
export const rsPriceObservations = pgTable(
  'rs_price_observations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // data.gov.rs org slug, e.g. "idea-marketi-doo" — not a FK, there's no
    // rsTraders table (see comment above the table)
    trader: varchar('trader', { length: 120 }).notNull(),
    // raw "Naziv trgovca - formata" column — a price-list format/tier
    // label, not a physical store (see comment above the table)
    traderFormat: varchar('trader_format', { length: 200 }),
    category: varchar('category', { length: 200 }),
    categoryName: varchar('category_name', { length: 200 }),
    productName: varchar('product_name', { length: 400 }).notNull(),
    brand: varchar('brand', { length: 120 }),
    // 13-digit EAN, deliberately varchar not numeric/integer — never
    // arithmetic, and a leading zero would silently corrupt it as a number
    barcode: varchar('barcode', { length: 20 }),
    unit: varchar('unit', { length: 20 }),
    regularPrice: numeric('regular_price', { precision: 10, scale: 2 }),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }),
    promoPrice: numeric('promo_price', { precision: 10, scale: 2 }),
    promoStart: timestamp('promo_start', { withTimezone: true, mode: 'date' }),
    promoEnd: timestamp('promo_end', { withTimezone: true, mode: 'date' }),
    vatRate: numeric('vat_rate', { precision: 5, scale: 2 }),
    // the trader's own "Datum cenovnika" — when THEY say this list took
    // effect, distinct from observedOn (when WE fetched it); a trader can
    // leave price_list_date unchanged across several of our own fetches
    priceListDate: timestamp('price_list_date', {
      withTimezone: true,
      mode: 'date',
    }),
    observedOn: timestamp('observed_on', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    // path under ARCHIVE_ROOT this row was parsed from — rs_fetch.py dedupes
    // via etag/last-modified, not sha256 content-addressing like the MK side
    // (see services/ingest/rs_fetch.py), so there's no blob hash to store
    sourceFile: varchar('source_file', { length: 400 }),
    ...createdAt,
  },
  (table) => [
    // traderFormat is part of identity, not just a descriptive column —
    // confirmed live 2026-08-30 that a real trader (IDEA) publishes the
    // SAME barcode+product under multiple format variants in one file
    // (I0/Iminus/Iplus/Rbase/Rplus — different store-format price tiers),
    // and a first cut of this index (without traderFormat) crashed the
    // upsert with "ON CONFLICT DO UPDATE command cannot affect row a
    // second time": all 5 rows collided as "the same row" within one
    // insert batch even though they can carry genuinely different real
    // prices per format. barcode/traderFormat can both be null (not every
    // row has one) — Postgres treats each NULL as distinct in a unique
    // index, so rows missing either fall back to uniqueness on whatever
    // columns remain automatically.
    // productName deliberately dropped from this index 2026-09-01 — real
    // bug confirmed live: parse_file()'s in-memory "last occurrence wins"
    // dedup (see services/ingest/CLAUDE.md's RS section) is keyed WITHOUT
    // priceListDate/productName, collapsing a file's weekly repeats down
    // to one row per (trader, traderFormat, barcode). With productName
    // still part of THIS index, two separate parse_rs.py runs picking
    // slightly different "latest" rows for the same identity (different
    // priceListDate, and often a slightly different productName that goes
    // with it) landed as two distinct rows instead of one being updated —
    // confirmed live: one Gomex barcode had 4 rows, same observedOn,
    // 4 different priceListDates, from repeated runs over time. 195,159
    // excess rows found and deleted the same day this was fixed. Matching
    // this index exactly to the in-memory dedup key means a later run's
    // differently-worded "latest" pick now correctly UPDATEs the existing
    // row via ON CONFLICT instead of inserting a duplicate.
    //
    // traderFormat/barcode wrapped in COALESCE(..., '') — real second bug
    // found live the SAME day, testing the fix above: Postgres never
    // treats two NULLs as equal in a plain unique index, so any trader
    // whose file has a null traderFormat (real: domaca-trgovina-doo,
    // bb-trade-doo, lidl, and others — 113,266 rows) bypassed uniqueness
    // entirely regardless of the fix above, and a live re-parse
    // immediately re-accumulated 49,317 fresh duplicates among exactly
    // those rows to prove it. COALESCE to '' makes every null collapse to
    // the same sentinel value, so two rows that are both missing a
    // traderFormat/barcode now correctly collide (and update) instead of
    // silently coexisting forever.
    uniqueIndex('rs_price_observations_identity_idx').on(
      table.trader,
      sql`coalesce(${table.traderFormat}, '')`,
      sql`coalesce(${table.barcode}, '')`,
      table.observedOn,
    ),
    index('rs_price_observations_barcode_idx').on(table.barcode),
    index('rs_price_observations_trader_observed_on_idx').on(
      table.trader,
      table.observedOn,
    ),
  ],
);

// Croatia (HR) — a third, genuinely separate country ingest, same
// "separate tables per country, not a shared country column" decision
// already made for rs_price_observations above (see that table's own
// comment). Unlike RS, HR's own price-transparency law (NN 75/2025,
// "Odluka o objavi cjenika...", effective 2026-05-15 — the same "Israeli
// model" mechanism MK's own law uses, just newer) mandates brand AND
// barcode as required fields on every published record — confirmed live
// 2026-09-03 against real Konzum/Lidl HR/dm.hr files, both are populated
// on the vast majority of rows, unlike RS where barcode is real but brand
// is often a garbage placeholder (Lidl RS: literally "Brend" on every
// row) and MK where neither exists in the source at all. Deliberately
// flat like rs_price_observations (chain/storeLabel as plain text, not
// FKs into a chains/stores table) rather than MK's fuller relational
// shape — Konzum/Lidl HR do have real per-store identity (unlike RS), but
// nothing in this product yet needs per-store HR features (a "cheapest
// store near me" for Croatia isn't in scope), so normalizing into real
// store rows would be speculative; revisit if that changes.
export const hrPriceObservations = pgTable(
  'hr_price_observations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // 'konzum' | 'lidl_hr' | 'dm_hr' — not an enum on purpose, same
    // reasoning as rs_price_observations.trader: a 4th/5th chain
    // shouldn't need a migration to add.
    chain: varchar('chain', { length: 40 }).notNull(),
    // raw per-store label straight from the source filename (Konzum:
    // "SUPERMARKET,ŽITNA 1A 10310 IVANIĆ GRAD,0204,92925"; Lidl HR:
    // "Supermarket 239_Ulica Poduzetnika_3_52470_Umag-Umago_1") — null for
    // dm.hr, which publishes ONE national price list, confirmed live
    // (dm's own page: "cijene ... primjenjuju se u svim dm prodavaonicama
    // ... cijene su jedinstvene u svim gradovima/mjestima").
    storeLabel: varchar('store_label', { length: 300 }),
    productName: varchar('product_name', { length: 400 }).notNull(),
    // the chain's own product code ("ŠIFRA"/"šifra") — not a barcode,
    // scoped per chain like MK's chainSku
    sku: varchar('sku', { length: 60 }),
    brand: varchar('brand', { length: 120 }),
    // 13-digit EAN, varchar for the same reason as rs_price_observations.barcode
    barcode: varchar('barcode', { length: 20 }),
    category: varchar('category', { length: 200 }),
    sizeValue: numeric('size_value', { precision: 12, scale: 3 }),
    sizeUnit: varchar('size_unit', { length: 16 }),
    price: numeric('price', { precision: 10, scale: 2 }),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }),
    // "MPC za vrijeme posebnog oblika prodaje" — the promo/clearance price;
    // confirmed live some rows carry ONLY this (regular `price` blank) —
    // same is_promo-without-a-regular-price shape MK's own data has
    promoPrice: numeric('promo_price', { precision: 10, scale: 2 }),
    lowest30DayPrice: numeric('lowest_30_day_price', { precision: 10, scale: 2 }),
    // "sidrena cijena" — the anchor price frozen at 2025-05-02 (this law's
    // own reference date), part of Croatia's shrinkflation-style
    // transparency requirement, not something MK's or RS's law asks for
    anchorPrice: numeric('anchor_price', { precision: 10, scale: 2 }),
    observedOn: timestamp('observed_on', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    sourceFile: varchar('source_file', { length: 400 }),
    ...createdAt,
  },
  (table) => [
    // same COALESCE-null lesson rs_price_observations_identity_idx already
    // documents learning the hard way — applied here from the start rather
    // than waiting to hit the same duplicate-rows bug again. sku is scoped
    // per (chain, storeLabel) per day, dm.hr included (storeLabel null for
    // every dm row, so its skus collide against each other correctly).
    // barcode included too — real gap found live 2026-09-03: Lidl HR
    // "sort." (assortment) SKUs list several flavor sub-variants under one
    // sku ("Nescafé Cappuccino sort.", 4 rows, same price, different
    // unit_price per variant's real weight) but ALSO reuse the same sku
    // across genuinely different products in rare cases — sku alone
    // wasn't a reliable per-row identity; sku+barcode together cover all
    // but the assortment case, which parse_hr.py's loader additionally
    // dedupes in-memory (last-occurrence-wins, same pattern already
    // proven for RS's own multi-row-per-identity quirk).
    uniqueIndex('hr_price_observations_identity_idx').on(
      table.chain,
      sql`coalesce(${table.storeLabel}, '')`,
      sql`coalesce(${table.sku}, '')`,
      sql`coalesce(${table.barcode}, '')`,
      table.observedOn,
    ),
    index('hr_price_observations_barcode_idx').on(table.barcode),
    index('hr_price_observations_chain_observed_on_idx').on(
      table.chain,
      table.observedOn,
    ),
  ],
);

export const appUsers = pgTable('app_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  // auth-only column, deliberately absent from @smetka/shared-types' IAppUser
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  homeCity: varchar('home_city', { length: 120 }),
  pushToken: varchar('push_token', { length: 255 }),
  emailVerified: boolean('email_verified').notNull().default(false),
  verificationToken: varchar('verification_token', { length: 255 }),
  // gates the merge-review admin area (see modules/merge-review). Stamped
  // into the JWT at sign-in time (see auth.service.ts) rather than looked
  // up per-request — a role change needs re-login to take effect, an
  // accepted tradeoff for what's currently a single-admin internal tool.
  role: userRoleEnum('role').notNull().default(UserRoleEnum.User),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// A group of `goldProducts` rows suspected to be the same real product,
// queued for a human admin to approve (merge) or reject — see
// services/api/src/modules/merge-review and services/ingest/
// find_exact_duplicates.py/find_fuzzy_duplicates.py, the writers of this
// table. Gold-layer successor to the old `merge_candidates`/
// `merge_candidate_members` (products/productAliases-based, retired
// 2026-09-19 — see services/ingest/CLAUDE.md) — identical shape, just
// repointed at goldProducts, since the review workflow itself (a real bad
// 0.95-confidence auto-merge was found live earlier this project) is still
// exactly as necessary at the gold layer.
// keeperGoldProductId/reviewedBy/reviewedAt are deliberately nullable and
// only set at review time, not at candidate-creation time: the detector
// that creates a candidate has no basis to prefer one member over another,
// only the reviewing admin does.
export const goldMergeCandidates = pgTable(
  'gold_merge_candidates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    source: mergeCandidateSourceEnum('source').notNull(),
    reasoning: varchar('reasoning', { length: 2000 }),
    score: numeric('score', { precision: 5, scale: 2 }),
    status: mergeCandidateStatusEnum('status')
      .notNull()
      .default(MergeCandidateStatusEnum.Pending),
    // set null, not cascade — same reasoning the old mergeCandidates'
    // keeperProductId comment documented: a gold product that wins one
    // merge can later be absorbed into another, bigger merge itself: set
    // null keeps this audit row (reasoning/reviewedBy/reviewedAt intact)
    // and just drops the now-stale pointer to a keeper that's no longer a
    // real gold product.
    keeperGoldProductId: uuid('keeper_gold_product_id').references(
      () => goldProducts.id,
      { onDelete: 'set null' },
    ),
    reviewedBy: uuid('reviewed_by').references(() => appUsers.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    ...createdAt,
  },
  (table) => [
    index('gold_merge_candidates_status_idx').on(table.status),
    index('gold_merge_candidates_keeper_gold_product_id_idx').on(
      table.keeperGoldProductId,
    ),
    index('gold_merge_candidates_reviewed_by_idx').on(table.reviewedBy),
  ],
);

export const goldMergeCandidateMembers = pgTable(
  'gold_merge_candidate_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    mergeCandidateId: uuid('merge_candidate_id')
      .notNull()
      .references(() => goldMergeCandidates.id),
    // cascade: a merge deletes the losing gold product outright (see
    // MergeReviewService.approve()) — this row's only job was recording
    // which candidate that gold product belonged to, and the real audit
    // trail lives in silverProductsGoldProduct (reassigned onto the
    // survivor, not deleted), so losing this row when its gold product is
    // gone is correct, not a leak — same reasoning the old table's
    // productId column documented.
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex(
      'gold_merge_candidate_members_candidate_id_gold_product_id_idx',
    ).on(table.mergeCandidateId, table.goldProductId),
    // "does this gold product already have a pending/rejected candidate" —
    // the idempotency check find_exact_duplicates.py runs before inserting
    index('gold_merge_candidate_members_gold_product_id_idx').on(
      table.goldProductId,
    ),
  ],
);

// A single "this product is probably in the wrong category, move it here
// instead" suggestion, queued for human review — the category-audit
// counterpart to mergeCandidates above, added 2026-09-07 right after
// audit_categories.py's consistency audit gave the user a real number
// (457/1456 subcategories flagged) but no actionable next step: that
// audit only flags outlier RAW TEXT, it has no product row id and no idea
// what the correct category should be. services/ingest/
// generate_category_suggestions.py resolves each flagged outlier back to
// a real row and classifies it against the existing taxonomy
// (categorize.py's classify-products machinery), then writes one row here
// per accepted suggestion. Never applied automatically — approval (see
// services/api/src/modules/category-review) is what actually writes the
// product's categoryId.
export const categoryReviewCandidates = pgTable(
  'category_review_candidates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // no real FK here — productId historically could point into EITHER
    // silver_products OR catalog_products depending on productTable
    // (Postgres has no polymorphic-FK construct); catalog_products was
    // dropped 2026-09-15, so productTable's 'catalog_products' enum value
    // now only ever labels old, already-reviewed (approved/rejected) rows
    // — nothing queues new ones. Approval re-validates the row still
    // exists in the named table before reassigning its categoryId (see
    // CategoryReviewService.approve()) rather than relying
    // on referential integrity to catch a dangling reference.
    productTable: categoryReviewProductTableEnum('product_table').notNull(),
    productId: uuid('product_id').notNull(),
    // the raw listing text at suggestion-generation time, kept alongside
    // productId so the suggestion still reads meaningfully even if the
    // underlying row changes or disappears before review — same reasoning
    // mergeCandidates' member rows lean on IProductWithAliases hydration
    // for, just inlined here instead of a join since there's no separate
    // members table for a single-product suggestion.
    rawText: varchar('raw_text', { length: 400 }).notNull(),
    currentCategoryId: uuid('current_category_id')
      .notNull()
      .references(() => categories.id),
    suggestedCategoryId: uuid('suggested_category_id')
      .notNull()
      .references(() => categories.id),
    // reuses mergeCandidates' own pending/approved/rejected status enum —
    // identical review lifecycle, no reason to define a second one.
    status: mergeCandidateStatusEnum('status')
      .notNull()
      .default(MergeCandidateStatusEnum.Pending),
    reviewedBy: uuid('reviewed_by').references(() => appUsers.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    ...createdAt,
  },
  (table) => [
    index('category_review_candidates_current_category_id_idx').on(table.currentCategoryId),
    index('category_review_candidates_suggested_category_id_idx').on(table.suggestedCategoryId),
    // a reviewer filters by pending by default — see
    // CategoryReviewService.list()
    index('category_review_candidates_status_idx').on(table.status),
    index('category_review_candidates_product_id_idx').on(table.productId),
  ],
);

// an admin's spot-check verdict on one gold or silver product, from the
// /admin/review page (added 2026-09-30). One row per product — a re-review
// overwrites it. `layer` names the table productId points into (no real FK,
// same polymorphic reasoning as categoryReviewCandidates.productTable);
// reviewed products are left out of later review samples.
export const qualityReviews = pgTable(
  'quality_reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    layer: varchar('layer', { length: 10 }).notNull(), // 'gold' | 'silver'
    productId: uuid('product_id').notNull(),
    verdict: varchar('verdict', { length: 16 }).notNull(), // 'ok' | 'wrong'
    note: varchar('note', { length: 400 }),
    reviewedBy: uuid('reviewed_by').references(() => appUsers.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('quality_reviews_layer_product_id_idx').on(table.layer, table.productId)],
);

// UNIQUE(deviceSerial, receiptNumber), both from the receipt's QR payload, is the deduplication key
export const receipts = pgTable(
  'receipts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id),
    // resolved via fiscalDevices.serial -> store; null until that lookup succeeds
    storeId: uuid('store_id').references(() => stores.id),
    deviceSerial: varchar('device_serial', { length: 40 }).notNull(),
    receiptNumber: varchar('receipt_number', { length: 60 }).notNull(),
    purchasedAt: timestamp('purchased_at', { withTimezone: true }).notNull(),
    total: numeric('total', { precision: 10, scale: 2 }).notNull(),
    vatTotal: numeric('vat_total', { precision: 10, scale: 2 }).notNull(),
    // total_mismatch means sum(receiptLine.lineTotal) != total — never silently store a bad parse, ask the user to retake
    parseStatus: receiptParseStatusEnum('parse_status').notNull(),
    // when this row was inserted — distinct from purchasedAt (the date on the
    // receipt itself); useful for support/debugging ("when did the upload
    // actually happen" vs. "when was the shopping trip")
    ...createdAt,
  },
  (table) => [
    uniqueIndex('receipts_device_serial_receipt_number_idx').on(
      table.deviceSerial,
      table.receiptNumber,
    ),
    // a user's receipt list/history — the main query the receipts screen runs
    index('receipts_user_id_idx').on(table.userId),
    index('receipts_store_id_idx').on(table.storeId),
  ],
);

export const receiptLines = pgTable(
  'receipt_lines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    receiptId: uuid('receipt_id')
      .notNull()
      .references(() => receipts.id),
    // letter + 7 digits, e.g. "J6301170" — makes within-chain matching a dictionary lookup, no fuzzy matching needed
    chainSku: varchar('chain_sku', { length: 40 }),
    rawString: varchar('raw_string', { length: 400 }).notNull(),
    qty: numeric('qty', { precision: 10, scale: 3 }).notNull(),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 10, scale: 2 }).notNull(),
    vatClass: vatClassEnum('vat_class').notNull(),
    // resolved via chainSku/rawString against silverProducts, then
    // silverProductsGoldProduct to the cross-chain identity — personal
    // history/inflation need no string matching at all once this is set.
    // Gold, not silver: the same real product bought at two different
    // chains must count as the same product for a user's own stats.
    goldProductId: uuid('gold_product_id').references(() => goldProducts.id),
  },
  (table) => [
    // fetching a receipt's line items — every receipt-detail view
    index('receipt_lines_receipt_id_idx').on(table.receiptId),
    // a user's purchase history for one product — personal spend/inflation queries
    index('receipt_lines_gold_product_id_idx').on(table.goldProductId),
  ],
);

// recomputed after each receipt; drives notification timing
export const userProductStats = pgTable(
  'user_product_stats',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id),
    purchaseCount: integer('purchase_count').notNull().default(0),
    avgIntervalDays: numeric('avg_interval_days', { precision: 8, scale: 2 }),
    lastPurchasedAt: timestamp('last_purchased_at', { withTimezone: true }),
    avgPricePaid: numeric('avg_price_paid', { precision: 10, scale: 2 }),
    muted: boolean('muted').notNull().default(false),
    // unlike most tables here, this one is genuinely re-mutated (recomputed
    // after every receipt) — updatedAt has real value for spotting a stats
    // row that stopped recomputing
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.goldProductId] }),
    // reverse lookup ("who buys this product") — the (userId, goldProductId)
    // PK only serves userId-prefixed queries, not this direction
    index('user_product_stats_gold_product_id_idx').on(table.goldProductId),
  ],
);

export const notificationLog = pgTable(
  'notification_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id),
    sentAt: timestamp('sent_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    actedOn: boolean('acted_on'),
  },
  (table) => [
    // dedup check before sending — "have I already notified this user about this product/store"
    index('notification_log_user_id_gold_product_id_store_id_idx').on(
      table.userId,
      table.goldProductId,
      table.storeId,
    ),
  ],
);
