import { sql } from 'drizzle-orm';
import {
  AnyPgColumn,
  bigint,
  boolean,
  char,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import {
  BarcodeSourceEnum,
  BrandMatchStatusEnum,
  CompanyKindEnum,
  CategoryReviewProductTableEnum,
  LocaleEnum,
  MergeCandidateSourceEnum,
  MergeCandidateStatusEnum,
  ProductAliasSourceEnum,
  ProductDataSourceEnum,
  ProductUnitTypeEnum,
  ReceiptParseStatusEnum,
  ReportStatusEnum,
  ReportTargetEnum,
  SaleTypeEnum,
  UserRoleEnum,
  VatClassEnum,
} from '@smetka/shared-types';

export const reportTargetEnum = pgEnum(
  'report_target',
  Object.values(ReportTargetEnum) as [ReportTargetEnum, ...ReportTargetEnum[]],
);
export const reportStatusEnum = pgEnum(
  'report_status',
  Object.values(ReportStatusEnum) as [ReportStatusEnum, ...ReportStatusEnum[]],
);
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
export const localeEnum = pgEnum(
  'locale',
  Object.values(LocaleEnum) as [LocaleEnum, ...LocaleEnum[]],
);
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
export const barcodeSourceEnum = pgEnum(
  'barcode_source',
  Object.values(BarcodeSourceEnum) as [BarcodeSourceEnum, ...BarcodeSourceEnum[]],
);
export const productDataSourceEnum = pgEnum(
  'product_data_source',
  Object.values(ProductDataSourceEnum) as [ProductDataSourceEnum, ...ProductDataSourceEnum[]],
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

// row-insert time only, for tables written once. No createdBy: almost every
// write here is system-authored; attribution lives in actorProvenance below.
const createdAt = {
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
};

// Who created / last changed a row, and with which LLM provider and model
// (silver tables). createdBy/updatedBy point at an app_users row: an admin,
// or a seeded system user (SYSTEM_USER_IDS) for automated writes. The
// stamp_row_actor() trigger (migration 0036) fills them from the connection's
// smetka.actor_* settings; the API sets updatedBy explicitly per request.
// updatedAt/updatedBy stay NULL until the first real change.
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
  // light or white ink on transparency: shown on a dark plate (migration 0069)
  logoOnDark: boolean('logo_on_dark').notNull().default(false),
  imageUrl: varchar('image_url', { length: 512 }),
  // admin switch for showing this chain in the app; doesn't affect ingest
  enabled: boolean('enabled').notNull().default(true),
  // the home hero's paid places 1-3 (unique; labelled promoted on the site),
  // null = the built-in order (migration 0075)
  heroPosition: smallint('hero_position'),
  // the chain's own colour, #rrggbb lowercase, for the hero slide's accent
  brandColor: varchar('brand_color', { length: 7 }),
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
    // where lat/lng came from: 'feed' (the chain's data), 'nominatim' or
    // 'google' (local development only: Google's terms allow its coordinates
    // only on a Google map); migration 0070
    geocodeSource: varchar('geocode_source', { length: 16 }),
    googlePlaceId: varchar('google_place_id', { length: 128 }),
    // the town the chain page groups by (a Cyrillic North Macedonian town, null
    // when unknown): set once by services/ingest's set_store_towns.py or by a
    // person; the daily store upsert never overwrites it (migration 0079)
    town: varchar('town', { length: 60 }),
    // Google Places' businessStatus for the matched place: OPERATIONAL,
    // CLOSED_TEMPORARILY or CLOSED_PERMANENTLY, with when it was fetched
    businessStatus: varchar('business_status', { length: 24 }),
    businessStatusCheckedAt: timestamp('business_status_checked_at', { withTimezone: true }),
    // set by a person on the admin's chain page: the Google scripts leave
    // business_status alone (migration 0100)
    businessStatusManual: boolean('business_status_manual').notNull().default(false),
    // a branch of a chain priced nationally (dm, Eurofarm): shown on the
    // chain page's map, matched by receipts, never given prices (those stay
    // on the chain's one synthetic store); migration 0071
    locatorOnly: boolean('locator_only').notNull().default(false),
    // in a shopping mall, which may open on Sundays and public holidays; used
    // where the store's own hours don't say (shop-hours.helpers.ts). Set by a
    // person on the admin's chain page (migration 0130)
    inMall: boolean('in_mall').notNull().default(false),
    // small number for the narrow price tables (priceStores, storeDays);
    // migration 0046. The uuid stays the key other tables reference.
    storeNo: integer('store_no').notNull().generatedAlwaysAsIdentity(),
    // stores kept in the archive but left out of store-level comparisons
    // (rankings, highlights, "cheapest store"): Vero's Џамбо stores sell
    // toys and household goods, not groceries (migration 0048)
    excludedFromComparison: boolean('excluded_from_comparison').notNull().default(false),
    ...createdAt,
  },
  (table) => [
    uniqueIndex('stores_chain_id_external_id_idx').on(
      table.chainId,
      table.externalId,
    ),
    uniqueIndex('stores_store_no_idx').on(table.storeNo),
  ],
);

// Opening hours per store, weekday (ISO 1 Monday .. 7 Sunday) and source:
// 'site' (the chain's own data), 'google' (Places regularOpeningHours) or
// 'manual'. One row per opening period (a lunch break makes two); a closed
// day is one row with opens/closes NULL; no row = unknown. Written by
// services/ingest's store_hours.py (migration 0100).
export const storeOpeningHours = pgTable(
  'store_opening_hours',
  {
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    source: varchar('source', { length: 16 }).notNull(),
    weekday: smallint('weekday').notNull(),
    period: smallint('period').notNull().default(0),
    opens: time('opens'),
    closes: time('closes'),
    // the text the hours were read from
    raw: text('raw'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.storeId, table.source, table.weekday, table.period] }),
    check('store_opening_hours_weekday_check', sql`${table.weekday} BETWEEN 1 AND 7`),
    check('store_opening_hours_source_check', sql`${table.source} IN ('site', 'google', 'manual')`),
    check('store_opening_hours_times_check', sql`(${table.opens} IS NULL) = (${table.closes} IS NULL)`),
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

// The seller's 13-digit tax number printed on receipts ("ДАН.БРОЈ" / "ДДВ
// БРОЈ", without "MK") -> chain, for receipts from a fiscal device we don't
// know yet. A chain can print two (KAM: company and VAT number). Migration 0047.
export const chainTaxNumbers = pgTable(
  'chain_tax_numbers',
  {
    taxNumber: varchar('tax_number', { length: 13 }).primaryKey(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    // where the number was read, for checking it later
    source: varchar('source', { length: 200 }),
    ...createdAt,
  },
  (table) => [index('chain_tax_numbers_chain_id_idx').on(table.chainId)],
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
    // null = main department, set = subcategory under it. Two levels in
    // practice; not enforced by the schema.
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id),
    ...createdAt,
  },
  (table) => [index('categories_parent_id_idx').on(table.parentId)],
);

// one chain's raw category string (price_observations.description, not the
// product's raw_string) -> canonical category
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

// the company that makes a brand, kept out of `brands` on purpose: many makers
// aren't brands a shopper sees (Mondelez behind Milka), and `brands` is the
// list the ingest brand matcher trusts. A company that is also a brand
// (Podravka) has a row in each table. gs1Prefix (barcode start) is for later
// lookups via gs1katalog.mk.
export const manufacturers = pgTable('manufacturers', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 160 }).notNull().unique(),
  nameEn: varchar('name_en', { length: 160 }),
  country: varchar('country', { length: 60 }),
  websiteUrl: varchar('website_url', { length: 512 }),
  logoUrl: varchar('logo_url', { length: 512 }),
  // light or white ink on transparency: shown on a dark plate (migration 0069)
  logoOnDark: boolean('logo_on_dark').notNull().default(false),
  // CompanyKindEnum: manufacturer, brand_owner, distributor (Adrijus imports
  // "Zogi" chicken under its own brand) or both; null until reviewed (migration 0092)
  kind: varchar('kind', { length: 20 }).$type<CompanyKindEnum>(),
  gs1Prefix: varchar('gs1_prefix', { length: 12 }),
  // public description for the brand page; LLM-written from the maker's own
  // site, like brands.description (migration 0064, filled by a later run)
  description: text('description'),
  notes: text('notes'),
  ...createdAt,
});

export const brands = pgTable('brands', {
  id: uuid('id').primaryKey().defaultRandom(),
  canonicalName: varchar('canonical_name', { length: 120 }).notNull().unique(),
  canonicalNameEn: varchar('canonical_name_en', { length: 120 }),
  // an external URL (automated scripts) or a relative /uploads/ path (admin
  // upload); null rather than a wrong guess
  // the clean brand mark/icon — a favicon-style image, small and iconic
  logoUrl: varchar('logo_url', { length: 512 }),
  // light or white ink on transparency: shown on a dark plate (migration 0069)
  logoOnDark: boolean('logo_on_dark').notNull().default(false),
  // a broader representative image (product photo, og:image), separate from
  // the clean brand mark in logoUrl
  imageUrl: varchar('image_url', { length: 512 }),
  // where a logo was found but couldn't be fetched or used (403s, icon-only
  // files; logoUrl may hold a favicon stand-in meanwhile): the admin Brands
  // page's "Logo to upload" filter lists brands with this set and links
  // here; uploading a logo clears it
  logoSourceUrl: varchar('logo_source_url', { length: 1024 }),
  // manual admin entry (catalog-admin's new Brands page) — the brand's
  // real official site, distinct from logoUrl/imageUrl's own source (an
  // automated favicon/og:image guess); nullable, same "don't guess"
  // discipline as those two.
  websiteUrl: varchar('website_url', { length: 512 }),
  // admin triage flag: "some products under this brand look wrong"; filters
  // listBrands(), changes nothing by itself
  checkRelatedProducts: boolean('check_related_products').notNull().default(false),
  // LLM-written from the brand's own website + sample products
  // (generate_brand_descriptions.py); only for brands with websiteUrl
  description: text('description'),
  // human-written findings (e.g. "real brand, no website exists"), so a later
  // pass doesn't re-investigate; never LLM-generated
  notes: text('notes'),
  // who makes this brand — nullable, most brands don't have one recorded
  // yet; filled by hand on the admin Brands page (see manufacturers above)
  manufacturerId: uuid('manufacturer_id').references(() => manufacturers.id, { onDelete: 'set null' }),
  // the chain whose own label this is (Spar's "Despar"). Set only from the
  // chain's own statements, never from "sold at one chain only";
  // manufacturerId stays null (the contract producer is unknown).
  privateLabelChainId: uuid('private_label_chain_id').references(() => chains.id, { onDelete: 'set null' }),
  ...createdAt,
});

// who distributes a brand in a country (migration 0092): North Macedonia
// first, a regional distributor (RS, HR, SI, BA, ME, XK, AL, BG, GR) when no
// MK one is known. A distributor's own brand ("Zogi") has the distributor as
// brands.manufacturerId and no row here. The public pages use MK rows only.
export const brandDistributors = pgTable(
  'brand_distributors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    brandId: uuid('brand_id').notNull().references(() => brands.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id').notNull().references(() => manufacturers.id, { onDelete: 'cascade' }),
    country: char('country', { length: 2 }).notNull(),
    // the evidence: the distributor's brand list, the label, a news item
    sourceUrl: varchar('source_url', { length: 512 }),
    ...createdAt,
  },
  (table) => [
    uniqueIndex('brand_distributors_brand_company_country_idx').on(table.brandId, table.companyId, table.country),
    index('brand_distributors_company_id_idx').on(table.companyId),
  ],
);

// maps one raw brand string (any source) to a canonical brands row —
// same (rawText) -> canonical-row shape as categoryAliases, but rawText
// alone is the unique lookup key here (not scoped per chain) since the
// same brand spelling means the same brand regardless of which chain
// produced it.
// Display text per locale for brands, manufacturers, chains (migration 0066)
// and categories (0067; categories.name is mk, name_en is en). The base columns stay the source for matching and for what they
// already hold: brands.canonical_name (mk), canonical_name_en (en) and
// description (en); manufacturers.name / name_en / description; chains.name.
// A row here overrides or adds a locale; resolve with LOCALE_FALLBACK
// (requested locale, then en, then mk). A null field falls back, it never
// means "empty". Never change canonical_name to translate it.
const translationColumns = {
  locale: localeEnum('locale').notNull(),
  name: varchar('name', { length: 160 }),
  description: text('description'),
  ...actorProvenance,
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
};

export const brandTranslations = pgTable(
  'brand_translations',
  {
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    ...translationColumns,
  },
  (table) => [primaryKey({ columns: [table.brandId, table.locale] })],
);

export const manufacturerTranslations = pgTable(
  'manufacturer_translations',
  {
    manufacturerId: uuid('manufacturer_id')
      .notNull()
      .references(() => manufacturers.id, { onDelete: 'cascade' }),
    ...translationColumns,
  },
  (table) => [primaryKey({ columns: [table.manufacturerId, table.locale] })],
);

export const chainTranslations = pgTable(
  'chain_translations',
  {
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id, { onDelete: 'cascade' }),
    ...translationColumns,
  },
  (table) => [primaryKey({ columns: [table.chainId, table.locale] })],
);

export const categoryTranslations = pgTable(
  'category_translations',
  {
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    ...translationColumns,
  },
  (table) => [primaryKey({ columns: [table.categoryId, table.locale] })],
);

// A gold product's name in another locale (migration 0074). Rows with a
// `source` other than null are a shop's own listing name kept as found
// (cosmetics-market.com's Serbian-Latin names, source 'cosmetics_market'),
// raw material for a later translation, not a display name yet.
export const goldProductTranslations = pgTable(
  'gold_product_translations',
  {
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    name: varchar('name', { length: 300 }),
    description: text('description'),
    source: varchar('source', { length: 40 }),
    sourceUrl: varchar('source_url', { length: 1024 }),
    ...actorProvenance,
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.goldProductId, table.locale] })],
);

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

// SILVER: validated per-chain data, one row per (chainId, rawString), no
// prices (those stay in price_observations). Brand and category are resolved
// here; matching across chains is GOLD's job (goldProducts).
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
    // the extracted brand text, kept so a later pass can re-resolve the
    // brand without re-extracting
    brandRaw: varchar('brand_raw', { length: 120 }),
    // matched / unbranded (confirmed no brand) / undetermined (not resolved
    // yet); brandId alone can't tell the last two apart. Never guessed.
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
    // a bonus pack's free extra, in size_unit; sizeValue is the total
    // ("500мл + 250мл" = 750 + bonus 250). From services/ingest/bonus_values.py.
    bonusValue: numeric('bonus_value', { precision: 12, scale: 3 }),
    // 'gift' | 'bundle' | null, from services/ingest/set_values.py (sets.py)
    setKind: varchar('set_kind', { length: 16 }),
    // 'pending' | 'checked' | 'flagged' | 'legacy' (0057) | 'out_of_scope'
    // (unlinked, out-of-scope department; set by release_gold.py): a row linked to
    // gold is checked against its raw text and gold product by
    // services/ingest/release_gold.py; the app shows only legacy/checked rows
    checkStatus: varchar('check_status', { length: 16 }).notNull().default('pending'),
    checkBlockers: text('check_blockers').array(),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    sizeUnit: varchar('size_unit', { length: 16 }),
    unitType: productUnitTypeEnum('unit_type'),
    packageSize: integer('package_size').notNull().default(1),
    categoryId: uuid('category_id').references(() => categories.id),
    // the chain's own raw category/description text, when it has one —
    // same audit-trail split products.category/categoryId already uses
    categoryRaw: varchar('category_raw', { length: 200 }),
    canonicalName: varchar('canonical_name', { length: 400 }).notNull(),
    canonicalNameEn: varchar('canonical_name_en', { length: 400 }),
    // how sure translate_silver_names.py is of canonicalNameEn (0-1), and
    // why a row needs a person's review (NULL = no review needed). Set by
    // the translation pass; a person's edit clears the reason. 2026-10-08.
    canonicalNameEnConfidence: numeric('canonical_name_en_confidence', { precision: 3, scale: 2 }),
    canonicalNameEnReview: varchar('canonical_name_en_review', { length: 200 }),
    // why a person should check canonicalName (NULL = no review needed):
    // add_product_words.py sets it when it inserts words from the raw
    // listing; a person's edit clears it. 2026-10-13.
    canonicalNameReview: varchar('canonical_name_review', { length: 200 }),
    // why a person should check the brand (To review > Brand doubts, migration
    // 0076): outside the brand's usual department, raw text never names it
    brandReview: varchar('brand_review', { length: 200 }),
    barcode: varchar('barcode', { length: 20 }),
    imageUrl: varchar('image_url', { length: 512 }),
    // createdByProvider (was `source_provider`, renamed 2026-09-24): which
    // LLM provider produced this row's extraction/classify/brand-resolve at
    // creation. Added 2026-09-22 so a bad row can be correlated with the
    // provider behind it. NULL for rows imported before that column existed
    // (Vero+KAM, most of ramstore+spar) — not recoverable retroactively.
    ...actorProvenance,
    ...createdAt,
    // the silver run that built the row (migration 0051, stamped by a
    // trigger from the writer's session); null before 0051 and for rows
    // built outside a run. References silverRuns, declared further down.
    silverRunId: uuid('silver_run_id').references((): AnyPgColumn => silverRuns.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('silver_products_silver_run_id_idx').on(table.silverRunId),
    uniqueIndex('silver_products_chain_id_raw_string_idx').on(table.chainId, table.rawString),
    // mirrors product_aliases' own (chainId, chainSku) unique index — needed
    // for receipts.service.ts's chainSku-learning lookup (see that module's
    // own comment) to detect a collision the same way the old table did.
    uniqueIndex('silver_products_chain_id_chain_sku_idx').on(table.chainId, table.chainSku),
    index('silver_products_brand_id_idx').on(table.brandId),
    index('silver_products_category_id_idx').on(table.categoryId),
    index('silver_products_brand_status_idx').on(table.brandStatus),
    index('silver_products_check_status_idx').on(table.checkStatus).where(sql`${table.checkStatus} in ('pending', 'flagged')`),
    index('silver_products_sale_type_idx').on(table.saleType),
    index('silver_products_created_by_idx').on(table.createdBy),
    index('silver_products_updated_by_idx').on(table.updatedBy),
  ],
);

// STAGING copy of silverProducts for new chains: checked by
// promote_silver_staging.py (grounding audit) before rows reach the real
// table. Same columns, so promotion is a straight copy; a separate table (not
// a flag) so a bad run can be truncated and nothing links to it until
// promotion. No brandStatus/saleType (set by later passes).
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

// STAGING copy of brandAliases: aliases resolved during a staging run reach
// the shared cache only when their row is promoted (and the text isn't cached
// yet). known_brand_id() checks brandAliases first, then this table.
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

// GOLD: one row per real product across chains, what users compare prices
// on ("Кожувчанка 1.5л" at Vero and "KOЖUVЧANKA 1.5L" at KAM). Built by
// services/ingest/build_gold_products.py; one exact variant per row.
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
    // a bonus pack's free extra, in size_unit; sizeValue is the total
    // ("500мл + 250мл" = 750 + bonus 250). From services/ingest/bonus_values.py.
    bonusValue: numeric('bonus_value', { precision: 12, scale: 3 }),
    // 'gift' | 'bundle' | null, from services/ingest/set_values.py (sets.py)
    setKind: varchar('set_kind', { length: 16 }),
    sizeUnit: varchar('size_unit', { length: 16 }),
    unitType: productUnitTypeEnum('unit_type'),
    packageSize: integer('package_size').notNull().default(1),
    // inherited from its members' own saleType when they agree — see
    // SaleTypeEnum's own comment. Stored here too (not just derivable via
    // a member join) for the same query-convenience reason categoryId/
    // brandId are denormalized onto silverProducts rather than left as a
    // join-only fact.
    saleType: saleTypeEnum('sale_type').notNull().default(SaleTypeEnum.Undetermined),
    // priced per kg, so a shopping list counts it in kilograms; filled daily
    // by services/ingest/sold_by_weight.py (sale_type is too coarse for it)
    soldByWeight: boolean('sold_by_weight').notNull().default(false),
    canonicalName: varchar('canonical_name', { length: 400 }).notNull(),
    canonicalNameEn: varchar('canonical_name_en', { length: 400 }),
    barcode: varchar('barcode', { length: 20 }).unique(),
    imageUrl: varchar('image_url', { length: 512 }),
    // 'pending' until services/ingest/release_gold.py finds every property
    // set, an image, and members that agree with it and with their raw text;
    // then 'released'. Only released products show outside /admin (0056).
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    // why release_gold.py is holding a pending product back
    releaseBlockers: text('release_blockers').array(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    ...createdAt,
    // the gold run that created it (migration 0051, stamped by a trigger)
    goldRunId: uuid('gold_run_id').references((): AnyPgColumn => goldRuns.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('gold_products_gold_run_id_idx').on(table.goldRunId),
    index('gold_products_status_idx').on(table.status).where(sql`${table.status} <> 'released'`),
    index('gold_products_brand_id_idx').on(table.brandId),
    index('gold_products_category_id_idx').on(table.categoryId),
    // GiST, not GIN: backs the `<->` KNN "similar products" search; GIN only
    // serves `%` filtering
    index('gold_products_canonical_name_trgm_idx').using('gist', sql`${table.canonicalName} gist_trgm_ops`),
  ],
);

// silver -> gold links, as a relation table (with confidence/source) like the
// alias tables. Unique on silverProductId: a silver row is in at most one
// gold product; a gold product has one member per chain.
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
    // set by the silver_products_gold_product_moved trigger when a merge or
    // split re-points the link (migration 0049); no FK on the previous id:
    // a merge deletes the gold product it merged away
    movedAt: timestamp('moved_at', { withTimezone: true }),
    previousGoldProductId: uuid('previous_gold_product_id'),
    // the gold runs that made / last moved the link (migration 0051,
    // stamped by triggers from the writer's session); null before 0051 and
    // for API (admin) writes. References goldRuns, declared further down.
    goldRunId: uuid('gold_run_id').references((): AnyPgColumn => goldRuns.id, { onDelete: 'set null' }),
    movedByGoldRunId: uuid('moved_by_gold_run_id').references((): AnyPgColumn => goldRuns.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('silver_products_gold_product_gold_run_id_idx').on(table.goldRunId),
    index('silver_products_gold_product_moved_by_gold_run_id_idx').on(table.movedByGoldRunId),
    uniqueIndex('silver_products_gold_product_silver_product_id_idx').on(table.silverProductId),
    index('silver_products_gold_product_gold_product_id_idx').on(table.goldProductId),
  ],
);

// a gold product's barcodes (GTINs). Several per product (country packs,
// promo packs, repackaging); one product per barcode, so a barcode that
// would join two products marks a wrong merge. gold_products.barcode stays
// the primary one (shown, used for the image), filled from here. No MK chain
// publishes barcodes: they are matched from rs/hr_price_observations or the
// MK GS1 registry (docs/barcodes-and-product-data.md).
export const goldProductBarcodes = pgTable(
  'gold_product_barcodes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id),
    barcode: varchar('barcode', { length: 20 }).notNull().unique(),
    source: barcodeSourceEnum('source').notNull(),
    // the RS/HR listing or registry entry it was matched from (provenance)
    matchedFrom: varchar('matched_from', { length: 400 }),
    // matcher score, 0-1; 1 for manual
    confidence: numeric('confidence', { precision: 4, scale: 3 }),
    ...createdAt,
  },
  (table) => [index('gold_product_barcodes_gold_product_id_idx').on(table.goldProductId)],
);

// every barcode we find, where, and what it seemed to belong to (migration
// 0114): evidence for gold_product_barcodes, which only
// services/ingest/barcode_sightings.py's promotion rule fills from here.
// `gtin14` is the code zero-padded, so one code matches however written.
export const barcodeSightings = pgTable(
  'barcode_sightings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    barcode: varchar('barcode', { length: 14 }).notNull(),
    gtin14: char('gtin14', { length: 14 }).notNull(),
    checksumOk: boolean('checksum_ok').notNull(),
    // chain_feed, retailer_page, maker_site, gs1_mk, label, regional,
    // open_food_facts, image_read, search_index, manual
    kind: varchar('kind', { length: 20 }).notNull(),
    source: varchar('source', { length: 60 }).notNull(),
    sourceUrl: varchar('source_url', { length: 1000 }),
    productText: varchar('product_text', { length: 400 }),
    silverProductId: uuid('silver_product_id').references(() => silverProducts.id, { onDelete: 'set null' }),
    goldProductId: uuid('gold_product_id').references(() => goldProducts.id, { onDelete: 'set null' }),
    // lead, confirmed, rejected, conflict
    status: varchar('status', { length: 12 }).notNull().default('lead'),
    confidence: numeric('confidence', { precision: 4, scale: 3 }),
    note: varchar('note', { length: 400 }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('barcode_sightings_key').on(
      table.gtin14,
      table.source,
      sql`coalesce(${table.sourceUrl}, '')`,
      sql`coalesce(${table.silverProductId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
    index('barcode_sightings_gold_product_id_idx').on(table.goldProductId),
    index('barcode_sightings_silver_product_id_idx').on(table.silverProductId),
  ],
);

// several images per gold product, in display order. gold_products.image_url
// stays as the primary (position 0) and is kept in sync with this table by
// the API and services/ingest/gold_images.py. `source`: legacy (before this
// table), upload, url (added by URL on /admin), search, montenegro,
// brand_site, off. `sourceUrl` is the page or file it came from.
export const goldProductImages = pgTable(
  'gold_product_images',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    url: varchar('url', { length: 512 }).notNull(),
    position: smallint('position').notNull().default(0),
    source: varchar('source', { length: 30 }).notNull(),
    sourceUrl: varchar('source_url', { length: 1024 }),
    // staged for replacing (copyright doubt, watermark): To review > Copyright
    replaceReason: varchar('replace_reason', { length: 255 }),
    // the listing the photo was found for (chain-site photo, a search for one
    // listing); null when the search used the gold name. Migration 0110.
    foundForSilverProductId: uuid('found_for_silver_product_id').references(() => silverProducts.id, {
      onDelete: 'set null',
    }),
    // what the pack shows (brand, product, variant, size): a photo review's
    // reading, or the found page's product title until one (migration 0111)
    shows: varchar('shows', { length: 300 }),
    // a review or the uploader confirmed `shows`; only those are alt text,
    // the rest wait for the next photo-review export (migration 0112)
    showsReviewed: boolean('shows_reviewed').notNull().default(false),
    // another size of the same pack: kept, flagged for an exact-size photo
    sizeDiffers: boolean('size_differs').notNull().default(false),
    createdBy: uuid('created_by').references(() => appUsers.id),
    ...createdAt,
  },
  (table) => [
    unique('gold_product_images_gold_product_id_url_unique').on(table.goldProductId, table.url),
    index('gold_product_images_replace_reason_idx')
      .on(table.goldProductId)
      .where(sql`${table.replaceReason} is not null`),
    index('gold_product_images_gold_product_id_idx').on(table.goldProductId),
    index('gold_product_images_created_by_idx').on(table.createdBy),
    index('gold_product_images_found_for_idx')
      .on(table.foundForSilverProductId)
      .where(sql`${table.foundForSilverProductId} is not null`),
  ],
);

// To review > Photo checks (migration 0110): a listing left a gold product
// that keeps other listings (split, unlink, move; never a merge), and a photo
// on that product may be the listing's: found for it, or added while it was
// there with another brand. Queued by the trigger
// queue_image_checks_on_listing_leave() on silver_products_gold_product, so
// Python and API paths alike. Rows stay as the record of what was decided.
export const goldImageChecks = pgTable(
  'gold_image_checks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // null once the image is gone
    goldImageId: uuid('gold_image_id').references(() => goldProductImages.id, { onDelete: 'set null' }),
    imageUrl: varchar('image_url', { length: 512 }).notNull(),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    // the listing that left; where it is now is read live
    silverProductId: uuid('silver_product_id').references(() => silverProducts.id, { onDelete: 'set null' }),
    // found_for_listing | brand_left
    reason: varchar('reason', { length: 30 }).notNull(),
    // pending | kept | removed | moved
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    decidedBy: uuid('decided_by').references(() => appUsers.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    ...createdAt,
  },
  (table) => [
    unique('gold_image_checks_image_listing_unique').on(table.goldImageId, table.silverProductId),
    index('gold_image_checks_pending_idx')
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending'`),
    index('gold_image_checks_gold_product_id_idx').on(table.goldProductId),
    index('gold_image_checks_silver_product_id_idx').on(table.silverProductId),
    index('gold_image_checks_decided_by_idx').on(table.decidedBy),
  ],
);

// images a search found but a person hasn't confirmed: the file is kept
// locally (data/uploads/suggestions/<file_name>, never sent to R2) until
// an admin accepts it on To review > Images, which stores it as a product
// image (and R2 copy) the same way an upload does; rejecting deletes the
// file. Rows stay as the record of what was decided.
export const goldImageSuggestions = pgTable(
  'gold_image_suggestions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    sourceUrl: varchar('source_url', { length: 1024 }).notNull(),
    note: varchar('note', { length: 255 }),
    // pending | accepted | rejected
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    decidedBy: uuid('decided_by').references(() => appUsers.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    // carried onto the image when accepted (migration 0110)
    foundForSilverProductId: uuid('found_for_silver_product_id').references(() => silverProducts.id, {
      onDelete: 'set null',
    }),
    // the product title of the page it was found on; the image's unreviewed
    // `shows` once accepted (migration 0112)
    shows: varchar('shows', { length: 300 }),
    ...createdAt,
  },
  (table) => [
    index('gold_image_suggestions_found_for_idx')
      .on(table.foundForSilverProductId)
      .where(sql`${table.foundForSilverProductId} is not null`),
    unique('gold_image_suggestions_gold_product_id_source_url_unique').on(table.goldProductId, table.sourceUrl),
    index('gold_image_suggestions_gold_product_id_idx').on(table.goldProductId),
    index('gold_image_suggestions_status_idx').on(table.status),
    index('gold_image_suggestions_decided_by_idx').on(table.decidedBy),
  ],
);

// A logo or brand image a search found that a person hasn't confirmed
// (To review > Brand images), the brand twin of gold_image_suggestions.
// The file waits in data/uploads/suggestions/; accepting stores it the way
// an admin upload does and replaces the brand's current logo or image.
export const brandImageSuggestions = pgTable(
  'brand_image_suggestions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    // logo | image
    kind: varchar('kind', { length: 10 }).notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    sourceUrl: varchar('source_url', { length: 1024 }).notNull(),
    note: varchar('note', { length: 255 }),
    // pending | accepted | rejected
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    decidedBy: uuid('decided_by').references(() => appUsers.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    ...createdAt,
  },
  (table) => [
    unique('brand_image_suggestions_brand_kind_source_unique').on(table.brandId, table.kind, table.sourceUrl),
    index('brand_image_suggestions_brand_id_idx').on(table.brandId),
    index('brand_image_suggestions_status_idx').on(table.status),
    index('brand_image_suggestions_decided_by_idx').on(table.decidedBy),
  ],
);

// label data as a source published it, one row per (barcode, source):
// gs1_mk (gs1katalog.mk), paket, manufacturer, off, shop, photo. found=false
// records a barcode the source doesn't have, so it isn't fetched again. A
// source that publishes no barcode (a maker's own site) names the gold
// product instead (0098): barcode, gold product or both, one row per
// (gold product, source). Never edited by hand; the derived facts live on
// gold_product_dietary.
export const productLabelData = pgTable(
  'product_label_data',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    barcode: varchar('barcode', { length: 14 }),
    goldProductId: uuid('gold_product_id').references(() => goldProducts.id, { onDelete: 'cascade' }),
    source: varchar('source', { length: 30 }).notNull(),
    sourceUrl: varchar('source_url', { length: 1024 }),
    found: boolean('found').notNull(),
    ingredientsText: text('ingredients_text'),
    ingredientsLang: varchar('ingredients_lang', { length: 8 }),
    // allergens as the source declares them (its own wording)
    allergensText: text('allergens_text'),
    // per 100 g/ml: {energy_kcal, fat, saturated_fat, carbs, sugars, fibre, protein, salt}
    nutrition: jsonb('nutrition'),
    // every field the page had, for re-parsing without a refetch
    fields: jsonb('fields'),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('product_label_data_barcode_source_unique').on(table.barcode, table.source),
    index('product_label_data_barcode_idx').on(table.barcode),
    uniqueIndex('product_label_data_gold_source_unique')
      .on(table.goldProductId, table.source)
      .where(sql`${table.goldProductId} is not null`),
    check('product_label_data_barcode_or_gold_check', sql`${table.barcode} is not null or ${table.goldProductId} is not null`),
  ],
);

// what a pack holds (migration 0101): one row per contents line as the
// seller printed it ("Milka Alpine 80 г"), linked to the item's gold product
// once found. The rows go with the pack; a deleted item only clears the
// link. A gold merge moves both sides to the keeper.
export const goldPackItems = pgTable(
  'gold_pack_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    packGoldProductId: uuid('pack_gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    itemGoldProductId: uuid('item_gold_product_id').references(() => goldProducts.id, { onDelete: 'set null' }),
    label: varchar('label', { length: 200 }).notNull(),
    quantity: smallint('quantity').notNull().default(1),
    position: smallint('position').notNull().default(0),
    // the page the contents were read from
    sourceUrl: varchar('source_url', { length: 1024 }),
    createdBy: uuid('created_by').references(() => appUsers.id),
    ...createdAt,
  },
  (table) => [
    index('gold_pack_items_pack_gold_product_id_idx').on(table.packGoldProductId, table.position),
    index('gold_pack_items_item_gold_product_id_idx').on(table.itemGoldProductId),
    index('gold_pack_items_created_by_idx').on(table.createdBy),
    check('gold_pack_items_quantity_check', sql`${table.quantity} BETWEEN 1 AND 99`),
    check(
      'gold_pack_items_not_self_check',
      sql`${table.itemGoldProductId} IS NULL OR ${table.itemGoldProductId} <> ${table.packGoldProductId}`,
    ),
  ],
);

// diet, allergen and processing facts per gold product. Every flag is
// three-state: null = unknown, never read as "no". `sources` maps each field to
// where its value came from (category_rule:<rule>, gs1_mk, off, llm:<model>,
// manual). Posno is derived, not stored: strict = no meat, fish, dairy, egg,
// oil; with fish and oil = no meat, dairy, egg. halal_certified is only set
// from a certificate, never inferred from contains_pork.
export const goldProductDietary = pgTable(
  'gold_product_dietary',
  {
    goldProductId: uuid('gold_product_id')
      .primaryKey()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    containsMeat: boolean('contains_meat'),
    containsPork: boolean('contains_pork'),
    containsFish: boolean('contains_fish'),
    containsDairy: boolean('contains_dairy'),
    containsEgg: boolean('contains_egg'),
    containsOil: boolean('contains_oil'),
    containsAlcohol: boolean('contains_alcohol'),
    halalCertified: boolean('halal_certified'),
    // like halal: only from a certificate, never inferred (0064)
    kosherCertified: boolean('kosher_certified'),
    // stored, not derived: honey, gelatin, carmine (E120) aren't in the flags above
    isVegan: boolean('is_vegan'),
    isVegetarian: boolean('is_vegetarian'),
    // EU-14 keys: gluten, milk, eggs, peanuts, tree_nuts, soy, fish,
    // crustaceans, molluscs, sesame, celery, mustard, sulphites, lupin.
    // null = unknown; complete=true means the list is the full declaration
    allergens: text('allergens').array(),
    allergensComplete: boolean('allergens_complete').notNull().default(false),
    allergenTraces: text('allergen_traces').array(),
    // E-numbers, e.g. {E330,E471}
    additives: text('additives').array(),
    novaGroup: smallint('nova_group'),
    nutriScore: varchar('nutri_score', { length: 1 }),
    sources: jsonb('sources').notNull().default(sql`'{}'::jsonb`),
    labelDataId: uuid('label_data_id').references(() => productLabelData.id, { onDelete: 'set null' }),
    updatedBy: uuid('updated_by').references(() => appUsers.id),
    ...timestamps,
  },
  (table) => [
    index('gold_product_dietary_label_data_id_idx').on(table.labelDataId),
    index('gold_product_dietary_updated_by_idx').on(table.updatedBy),
    check('gold_product_dietary_nova_group_check', sql`${table.novaGroup} between 1 and 4`),
    check('gold_product_dietary_nutri_score_check', sql`${table.nutriScore} in ('A','B','C','D','E')`),
  ],
);

// product data (nutrition, processing level, allergens, image) per barcode
// and source, stored rather than fetched live: basket scores must be fast
// and not depend on an outside service. Joined by barcode, no FK to gold, so
// data can be fetched before a barcode is matched and every barcode of a
// product shares it. Nutrients are per 100 g/ml. `raw` keeps the full
// record so scores can be recomputed without re-fetching. Open Food Facts
// data is ODbL: credit it wherever a score built from it is shown.
export const productData = pgTable(
  'product_data',
  {
    barcode: varchar('barcode', { length: 20 }).notNull(),
    source: productDataSourceEnum('source').notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
    // the source's own last-change time (OFF last_modified_t), for refreshes
    sourceLastModified: timestamp('source_last_modified', { withTimezone: true }),
    // as the source names it, to check a match
    productName: varchar('product_name', { length: 400 }),
    brands: varchar('brands', { length: 400 }),
    quantity: varchar('quantity', { length: 100 }),
    energyKcal: numeric('energy_kcal', { precision: 8, scale: 2 }),
    fat: numeric('fat', { precision: 7, scale: 3 }),
    saturatedFat: numeric('saturated_fat', { precision: 7, scale: 3 }),
    carbohydrates: numeric('carbohydrates', { precision: 7, scale: 3 }),
    sugars: numeric('sugars', { precision: 7, scale: 3 }),
    fiber: numeric('fiber', { precision: 7, scale: 3 }),
    proteins: numeric('proteins', { precision: 7, scale: 3 }),
    salt: numeric('salt', { precision: 7, scale: 3 }),
    // NOVA processing group 1-4
    novaGroup: smallint('nova_group'),
    nutriscoreGrade: varchar('nutriscore_grade', { length: 1 }),
    allergens: text('allergens').array(),
    ingredientsText: text('ingredients_text'),
    imageUrl: varchar('image_url', { length: 512 }),
    raw: jsonb('raw'),
  },
  (table) => [primaryKey({ columns: [table.barcode, table.source] })],
);

// Price storage (migration 0046, docs/price-storage.md): rawProducts,
// storeDays, prices and priceStores. They replaced price_observations
// (dropped in migration 0050); the price_observations_v view reads them in
// its old row shape.
// One row per listing a chain publishes: the text is stored once here
// instead of on every price row, and so is the silver link.
export const rawProducts = pgTable(
  'raw_products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    rawString: varchar('raw_string', { length: 400 }).notNull(),
    // latest seen: a listing's description and codes can change day to day
    description: varchar('description', { length: 200 }),
    barcode: varchar('barcode', { length: 20 }),
    chainSku: varchar('chain_sku', { length: 60 }),
    silverProductId: uuid('silver_product_id').references(() => silverProducts.id),
    firstSeen: date('first_seen', { mode: 'string' }).notNull(),
    lastSeen: date('last_seen', { mode: 'string' }).notNull(),
    // second-class produce by the chain's own text ("2 КЛАСА", "НАМАЛЕН…",
    // Zito's trailing "Б"): set by a trigger (migration 0072), never by hand
    secondClass: boolean('second_class').notNull().default(false),
    // the grade the text names: 0 екстра, 1, 2 (= second_class), 3; null for
    // none. Same trigger (migration 0082)
    produceGrade: smallint('produce_grade'),
    // stock near its best-before date by the chain's own text (Vero's
    // "(КРАТОК РОК)", Zegin's leading "ROK 03.2027"), and the month it names
    // (its first day). Same trigger (migration 0117)
    shortDated: boolean('short_dated').notNull().default(false),
    bestBefore: date('best_before', { mode: 'string' }),
    // listed a second time at a cut price, by the text (Zito's trailing
    // "-50%", Spar's "-30%", Tinex's "50% НАМАЛУВАЊЕ",
    // Stokomak's leading "акција"). Same trigger (migrations 0118, 0119)
    reduced: boolean('reduced').notNull().default(false),
    ...createdAt,
    // the ingest run that first saw the listing (migration 0051, set by
    // price_store.py's insert from the session)
    ingestRunId: uuid('ingest_run_id').references((): AnyPgColumn => ingestRuns.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('raw_products_ingest_run_id_idx').on(table.ingestRunId),
    uniqueIndex('raw_products_chain_raw_string_idx').on(table.chainId, table.rawString),
    index('raw_products_silver_product_id_idx').on(table.silverProductId),
    index('raw_products_raw_string_trgm_idx').using('gin', sql`${table.rawString} gin_trgm_ops`),
  ],
);

// Every store file the parser read, even an empty one: tells "price
// unchanged" from "not archived that day".
export const storeDays = pgTable(
  'store_days',
  {
    storeNo: integer('store_no')
      .notNull()
      .references(() => stores.storeNo),
    day: date('day', { mode: 'string' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.storeNo, table.day] })],
);

// Each distinct price of a listing, once: shared by every store and period
// that had exactly these values.
export const prices = pgTable(
  'prices',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    rawProductId: uuid('raw_product_id')
      .notNull()
      .references(() => rawProducts.id),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    price: numeric('price', { precision: 10, scale: 2 }).notNull(),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }),
    regularPrice: numeric('regular_price', { precision: 10, scale: 2 }),
    discountPct: numeric('discount_pct', { precision: 5, scale: 2 }),
    isPromo: boolean('is_promo').notNull().default(false),
    promoStart: timestamp('promo_start', { withTimezone: true }),
    promoEnd: timestamp('promo_end', { withTimezone: true }),
    inStock: boolean('in_stock').notNull().default(true),
  },
  (table) => [
    unique('prices_listing_values_key')
      .on(
        table.rawProductId,
        table.price,
        table.unitPrice,
        table.regularPrice,
        table.discountPct,
        table.isPromo,
        table.promoStart,
        table.promoEnd,
        table.inStock,
      )
      .nullsNotDistinct(),
    index('prices_chain_id_idx').on(table.chainId),
  ],
);

// A span: the store listed this price on every storeDays day from
// firstSeen to lastSeen. A day the listing was missing ends the span; the
// price on day D is the span with firstSeen <= D <= lastSeen.
export const priceStores = pgTable(
  'price_stores',
  {
    priceId: integer('price_id')
      .notNull()
      .references(() => prices.id),
    storeNo: integer('store_no')
      .notNull()
      .references(() => stores.storeNo),
    firstSeen: date('first_seen', { mode: 'string' }).notNull(),
    lastSeen: date('last_seen', { mode: 'string' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.priceId, table.storeNo, table.firstSeen] }),
    index('price_stores_store_last_seen_idx').on(table.storeNo, table.lastSeen),
    check('price_stores_span_order', sql`${table.firstSeen} <= ${table.lastSeen}`),
  ],
);

// Serbia (RS): separate from the MK tables on purpose (no shared country
// column). No per-store data: traderFormat is a price-list tier ("IDEA MARKETI
// _ Cenovnik I0"), so there's no stores table. Real EAN barcodes on rows.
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
    // Identity = (trader, traderFormat, barcode, observedOn), matching
    // parse_rs.py's in-memory dedup key exactly (one trader lists the same
    // barcode under several tiers; productName is not identity). traderFormat
    // and barcode are coalesced to '' because Postgres never treats two NULLs
    // as equal in a unique index (that let duplicates pile up).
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

// Croatia (HR): separate tables like RS. HR's law (NN 75/2025) requires brand
// and barcode, and both are filled on most rows. Flat (chain/storeLabel as
// text) since nothing needs per-store HR features yet.
export const hrPriceObservations = pgTable(
  'hr_price_observations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // 'konzum' | 'lidl_hr' | 'dm_hr' — not an enum on purpose, same
    // reasoning as rs_price_observations.trader: a 4th/5th chain
    // shouldn't need a migration to add.
    chain: varchar('chain', { length: 40 }).notNull(),
    // per-store label from the source filename; null for dm.hr (one national
    // price list)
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
    // COALESCE for NULL-safety, as in rs_price_observations. barcode is in the
    // key because Lidl reuses one sku across products; its "sort." rows (one
    // sku+barcode, several variants) are deduped by parse_hr.py.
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
  /** the language push notifications are written in (mk/en/sq), sent with the token (migration 0091) */
  pushLocale: varchar('push_locale', { length: 2 }),
  emailVerified: boolean('email_verified').notNull().default(false),
  verificationToken: varchar('verification_token', { length: 255 }),
  // gates the admin API (AdminGuard). Stamped into the JWT at sign-in, but
  // JwtAuthGuard reads the current value from this row on every request, so
  // a change applies at once.
  role: userRoleEnum('role').notNull().default(UserRoleEnum.User),
  /** stamped into each login (JWT "tv"); bumped by a password change or
   *  reset and by disabling, which ends every earlier login (migration 0096) */
  tokenVersion: integer('token_version').notNull().default(0),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  /** set by an admin: no login, and earlier logins stop working */
  disabledAt: timestamp('disabled_at', { withTimezone: true }),
  disabledReason: varchar('disabled_reason', { length: 300 }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Single-use tokens from account emails: "reset your password" (1 hour),
// "confirm your email" (7 days) and "confirm your new email" (1 day). Only the sha256 of the token is stored, so
// a database copy can't be used to take over an account. Rows go with the
// user (migration 0096).
export const authTokens = pgTable(
  'auth_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id, { onDelete: 'cascade' }),
    // 'reset' | 'verify' | 'email' (change the address to newEmail)
    purpose: varchar('purpose', { length: 20 }).notNull(),
    newEmail: varchar('new_email', { length: 255 }),
    /** the language the request came in, for any follow-up email */
    locale: varchar('locale', { length: 2 }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    ...createdAt,
  },
  (table) => [
    uniqueIndex('auth_tokens_token_hash_idx').on(table.tokenHash),
    index('auth_tokens_user_id_idx').on(table.userId),
  ],
);

// One signed-in device (migration 0099). The client trades its refresh token
// at POST /auth/refresh for a 15-minute access token and a new refresh token;
// only hashes are stored. previousHash is the token just replaced: seeing it
// again means a copy is in use, and the session ends. Access tokens carry the
// session id (`sid`), and JwtAuthGuard refuses one whose session has ended.
/** each turning on or sign-in that registered a phone for push, or was turned
 *  off before it could: an attempt registers once (migration 0116) */
export const pushAttempts = pgTable(
  'push_attempts',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id, { onDelete: 'cascade' }),
    /** made up by the phone */
    attemptId: varchar('attempt_id', { length: 64 }).notNull(),
    ...createdAt,
  },
  (table) => [primaryKey({ columns: [table.userId, table.attemptId] })],
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id, { onDelete: 'cascade' }),
    refreshHash: varchar('refresh_hash', { length: 64 }).notNull(),
    previousHash: varchar('previous_hash', { length: 64 }),
    /** the browser or phone, from its User-Agent, for a future "your devices" list */
    device: varchar('device', { length: 200 }),
    /** 60 days after the last refresh, never past a year from sign-in */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ...createdAt,
  },
  (table) => [
    uniqueIndex('auth_sessions_refresh_hash_idx').on(table.refreshHash),
    index('auth_sessions_previous_hash_idx').on(table.previousHash),
    index('auth_sessions_user_id_idx').on(table.userId),
  ],
);

// Groups of goldProducts suspected to be one product, queued for an admin to
// merge or reject (merge-review module; written by find_exact_duplicates.py /
// find_fuzzy_duplicates.py, and by recorded rejections that stop re-merging).
// keeperGoldProductId/reviewedBy/reviewedAt are set at review time only.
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
    // set null, not cascade: a keeper can later be merged away itself, and
    // the audit row should survive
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
    // cascade: a merge deletes the losing gold product; the real trail is
    // silverProductsGoldProduct (reassigned, not deleted)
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

// One "move this product to that category" suggestion for human review,
// written by the ingest category detectors (generate_category_suggestions.py,
// audit_category_words.py, second_opinion_categories.py). Only approval
// (category-review module) changes the product.
export const categoryReviewCandidates = pgTable(
  'category_review_candidates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // no FK: productTable names the table (old rows may say catalog_products,
    // now dropped). Approval re-checks the row exists.
    productTable: categoryReviewProductTableEnum('product_table').notNull(),
    productId: uuid('product_id').notNull(),
    // the listing text at suggestion time, so it still reads if the row
    // changes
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

// The models' answer for a gold product whose silver members sit in
// different subcategories, written by services/ingest/align_gold_categories.py
// when it can't settle the product itself (the two models disagree, they go
// against a clear majority, or pick a gift-set category for a plain
// product). The conflict itself is live (members' categories); this only
// adds the suggestion and why it wasn't applied. /admin/to-review reads it.
export const goldCategoryHints = pgTable('gold_category_hints', {
  goldProductId: uuid('gold_product_id')
    .primaryKey()
    .references(() => goldProducts.id, { onDelete: 'cascade' }),
  suggestedCategoryId: uuid('suggested_category_id').references(() => categories.id),
  secondCategoryId: uuid('second_category_id').references(() => categories.id),
  reason: varchar('reason', { length: 40 }).notNull(),
  ...createdAt,
}, (table) => [
  index('gold_category_hints_suggested_category_id_idx').on(table.suggestedCategoryId),
  index('gold_category_hints_second_category_id_idx').on(table.secondCategoryId),
]);

// A gold product whose name states a different size than its size columns
// (or still says "24/1"), written by services/ingest/flag_gold_sizes.py.
// `options` are the readings to choose from on the /admin/to-review Sizes
// tab: [{value, unit, packageSize, source: 'stored'|'name'|'parser'}],
// value in g/ml/count per piece. Settling one stamps resolved_at/by; the
// flagger skips it until the gold size or name changes from what it saw
// (seen_size "value unit xpack", seen_name).
// "Report a problem" on the public product and brand pages (migration 0077):
// the reasons a visitor ticked (ProductReportReasonEnum / BrandReportReasonEnum
// values), their note and, for a price or chain problem, the chain. No user,
// IP or other personal data. The id goes null when the product or brand is
// merged away or deleted; targetName keeps what it was called.
export const siteReports = pgTable(
  'site_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    target: reportTargetEnum('target').notNull(),
    goldProductId: uuid('gold_product_id').references(() => goldProducts.id, { onDelete: 'set null' }),
    brandId: uuid('brand_id').references(() => brands.id, { onDelete: 'set null' }),
    targetName: varchar('target_name', { length: 400 }).notNull(),
    reasons: text('reasons').array().notNull(),
    message: varchar('message', { length: 1000 }),
    /** a chain request's town (migration 0078) */
    town: varchar('town', { length: 100 }),
    /** a chain request's contact, email or phone (migration 0078) */
    contact: varchar('contact', { length: 200 }),
    storeCount: integer('store_count'),
    /** a chain request's sender: shopper or owner (migration 0078) */
    requester: varchar('requester', { length: 10 }),
    chainId: uuid('chain_id').references(() => chains.id, { onDelete: 'set null' }),
    locale: varchar('locale', { length: 5 }).notNull().default('mk'),
    status: reportStatusEnum('status').notNull().default(ReportStatusEnum.Open),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => appUsers.id),
    ...createdAt,
  },
  (table) => [
    index('site_reports_gold_product_id_idx').on(table.goldProductId),
    index('site_reports_brand_id_idx').on(table.brandId),
    index('site_reports_chain_id_idx').on(table.chainId),
    index('site_reports_resolved_by_idx').on(table.resolvedBy),
    index('site_reports_target_status_created_idx').on(table.target, table.status, table.createdAt.desc()),
  ],
);

// possible wrong matches and duplicate products, found each night by
// services/ingest/audit_gold_findings.py (migration 0094). One row per
// (kind, fingerprint): the fingerprint hashes the listings the check saw, so a
// 'correct' verdict holds until those listings change, and a split or merge
// closes the row as 'fixed' the next night. The ids are set null when a merge
// deletes a product.
export const goldAuditFindings = pgTable(
  'gold_audit_findings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // audit_gold_findings.py's kinds (GoldAuditKindEnum); line_split is about two brands
    kind: varchar('kind', { length: 40 }).notNull(),
    goldProductId: uuid('gold_product_id').references(() => goldProducts.id, { onDelete: 'set null' }),
    // the second product of a duplicate pair
    otherGoldProductId: uuid('other_gold_product_id').references(() => goldProducts.id, { onDelete: 'set null' }),
    fingerprint: varchar('fingerprint', { length: 32 }).notNull(),
    evidence: jsonb('evidence').notNull(),
    score: doublePrecision('score').notNull(),
    // open | correct (a person) | fixed (listings changed) | gone (condition cleared)
    status: varchar('status', { length: 20 }).notNull().default('open'),
    firstSeenDay: date('first_seen_day', { mode: 'string' }).notNull(),
    lastSeenDay: date('last_seen_day', { mode: 'string' }).notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => appUsers.id),
    ...createdAt,
  },
  (table) => [
    uniqueIndex('gold_audit_findings_kind_fingerprint_idx').on(table.kind, table.fingerprint),
    index('gold_audit_findings_open_idx').on(table.score.desc()).where(sql`${table.status} = 'open'`),
    index('gold_audit_findings_gold_idx').on(table.goldProductId),
    index('gold_audit_findings_other_gold_idx').on(table.otherGoldProductId),
    index('gold_audit_findings_resolved_by_idx').on(table.resolvedBy),
    check('gold_audit_findings_status', sql`${table.status} in ('open', 'correct', 'fixed', 'gone')`),
  ],
);

export const goldSizeReviews = pgTable('gold_size_reviews', {
  goldProductId: uuid('gold_product_id')
    .primaryKey()
    .references(() => goldProducts.id, { onDelete: 'cascade' }),
  reason: varchar('reason', { length: 40 }).notNull(),
  options: jsonb('options').notNull(),
  seenSize: varchar('seen_size', { length: 60 }).notNull(),
  seenName: varchar('seen_name', { length: 400 }).notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedBy: uuid('resolved_by').references(() => appUsers.id),
  ...createdAt,
}, (table) => [
  index('gold_size_reviews_resolved_by_idx').on(table.resolvedBy),
]);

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
    verdict: varchar('verdict', { length: 16 }).notNull(), // 'ok' | 'wrong' | 'unsure'
    note: varchar('note', { length: 400 }),
    // the model behind an AI review (reviewed_by = reviewer-claude); null = a person
    model: varchar('model', { length: 64 }),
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
    // resolved via fiscalDevices.serial -> store, else from the header
    // address; null until one of them succeeds
    storeId: uuid('store_id').references(() => stores.id),
    // the store's chain, or the chain of the tax number printed on the
    // receipt when the store isn't known (migration 0047)
    chainId: uuid('chain_id').references(() => chains.id),
    deviceSerial: varchar('device_serial', { length: 40 }).notNull(),
    receiptNumber: varchar('receipt_number', { length: 60 }).notNull(),
    purchasedAt: timestamp('purchased_at', { withTimezone: true }).notNull(),
    total: numeric('total', { precision: 10, scale: 2 }).notNull(),
    vatTotal: numeric('vat_total', { precision: 10, scale: 2 }).notNull(),
    // total_mismatch means sum(receiptLine.lineTotal) != total — never silently store a bad parse, ask the user to retake
    parseStatus: receiptParseStatusEnum('parse_status').notNull(),
    // false while a website scan is still being reviewed (a draft): not
    // listed, not in spending or stats, until POST /receipts/:id/save
    saved: boolean('saved').notNull().default(true),
    // when this row was inserted — distinct from purchasedAt (the date on the
    // receipt itself); useful for support/debugging ("when did the upload
    // actually happen" vs. "when was the shopping trip")
    ...createdAt,
  },
  (table) => [
    // one saved row per paper receipt, and one draft beside it while it's
    // scanned again (migration 0121)
    uniqueIndex('receipts_device_serial_receipt_number_saved_idx').on(
      table.deviceSerial,
      table.receiptNumber,
      table.saved,
    ),
    // a user's receipt list/history — the main query the receipts screen runs
    index('receipts_user_id_idx').on(table.userId),
    index('receipts_store_id_idx').on(table.storeId),
    index('receipts_chain_id_idx').on(table.chainId),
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
    // the chain's price around the purchase for a matched line (0088); the
    // printed unit_price/line_total are never changed
    listedPrice: numeric('listed_price', { precision: 10, scale: 2 }),
    // sold loose (0126): qty and the prices are single units (sachets) of the
    // product's pack, which has this many; null: whole packs
    packUnits: integer('pack_units'),
    vatClass: vatClassEnum('vat_class').notNull(),
    // resolved via chainSku/rawString against silverProducts, then
    // silverProductsGoldProduct to the cross-chain identity — personal
    // history/inflation need no string matching at all once this is set.
    // Gold, not silver: the same real product bought at two different
    // chains must count as the same product for a user's own stats.
    goldProductId: uuid('gold_product_id').references(() => goldProducts.id),
    // which automatic step found the product (ReceiptMatchStepEnum; null: not
    // tried, or scanned before migration 0122), and whether the user chose or
    // changed it: what scripts/receipt-matching-report.sql measures
    matchedBy: varchar('matched_by', { length: 20 }),
    handPicked: boolean('hand_picked').notNull().default(false),
  },
  (table) => [
    // fetching a receipt's line items — every receipt-detail view
    index('receipt_lines_receipt_id_idx').on(table.receiptId),
    // a user's purchase history for one product — personal spend/inflation queries
    index('receipt_lines_gold_product_id_idx').on(table.goldProductId),
  ],
);

// a signed-in user's saved shopping lists (the website's /list). The lines
// are one jsonb array, written whole by the web (at most 60 lines, see
// @smetka/validation's shoppingListItemSchema): id (gold product), qty,
// checked, addedAt, and the name/photo/department kept from when it was
// added, the same shape as the signed-out list in the browser.
export const shoppingLists = pgTable(
  'shopping_lists',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    icon: varchar('icon', { length: 32 }),
    accent: varchar('accent', { length: 7 }),
    budget: integer('budget'),
    pinned: boolean('pinned').notNull().default(false),
    archived: boolean('archived').notNull().default(false),
    tripSources: jsonb('trip_sources').$type<import('@smetka/shared-types').ITripSource[]>(),
    forKids: boolean('for_kids').notNull().default(false),
    preferredChainId: uuid('preferred_chain_id').references(() => chains.id, { onDelete: 'set null' }),
    weeklySavings: boolean('weekly_savings').notNull().default(false),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 60 }).notNull(),
    items: jsonb('items').notNull().default(sql`'[]'::jsonb`),
    // the read-only share link's code (/list/shared/<token>, migration 0095);
    // null when the list isn't shared
    shareToken: varchar('share_token', { length: 32 }),
    ...timestamps,
  },
  (table) => [
    // a user's lists, last changed first
    index('shopping_lists_user_id_idx').on(table.userId),
    uniqueIndex('shopping_lists_share_token_key').on(table.shareToken).where(sql`share_token is not null`),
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
    // the bell on My products (0089): may we notify about this product
    notify: boolean('notify').notNull().default(true),
    availabilityAlert: jsonb('availability_alert').$type<{ chain: string; stores: string[]; only: boolean }>(),
    alertTarget: integer('alert_target'),
    alertChain: uuid('alert_chain').references(() => chains.id),
    alertStore: uuid('alert_store').references(() => stores.id),
    alertWeekly: boolean('alert_weekly').notNull().default(false),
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

/**
 * Every push notification the daily sender made (migration 0091): what it said,
 * the products it was about, where a tap goes and what Expo answered. One row
 * per user and day: inserting it claims the day before sending, which is the
 * brief's "at most one a day".
 */
export const pushNotifications = pgTable(
  'push_notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    body: varchar('body', { length: 500 }).notNull(),
    items: jsonb('items').notNull(),
    url: varchar('url', { length: 200 }).notNull(),
    locale: varchar('locale', { length: 2 }).notNull(),
    /** pending (claimed, not sent yet), sent (Expo accepted it), failed */
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    expoTicketId: varchar('expo_ticket_id', { length: 100 }),
    error: varchar('error', { length: 500 }),
    ...createdAt,
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('push_notifications_user_id_day_idx').on(table.userId, table.day),
    index('push_notifications_day_idx').on(table.day),
  ],
);

// Pipeline runs for the admin Runs page (migration 0049). IngestSchedulerService
// opens and closes ingest/gold runs and passes the id to the script as
// SMETKA_RUN_ID; services/ingest/run_log.py records what the script did.
// new_listings.py writes its own silver run, manual runs included. A run's
// silver rows and gold links are the ones created (links: or moved) between
// its startedAt and finishedAt; they aren't copied.
export const ingestRuns = pgTable(
  'ingest_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // poll_daily | run_daily | run_daily_slow | run_rs_daily | manual
    job: varchar('job', { length: 32 }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    // queued (manual, not started yet) | running | ok | failed | interrupted
    status: varchar('status', { length: 16 }).notNull().default('running'),
    exitCode: integer('exit_code'),
    // chains archived and parsed in this run
    ingestedCount: integer('ingested_count').notNull().default(0),
    logFile: text('log_file'),
    // job 'manual' (the admin's "Ingest now"): the chains asked for; the row
    // waits as 'queued' until the worker starts it (migration 0083)
    requestedChains: text('requested_chains').array(),
  },
  (table) => [
    index('ingest_runs_started_at_idx').on(table.startedAt.desc()),
    index('ingest_runs_queued_idx').on(table.startedAt).where(sql`status = 'queued'`),
  ],
);

// one row per chain an ingest run looked at: the probe, then the archive and
// parse stages, each pending | running | ok | failed | skipped
export const ingestRunChains = pgTable(
  'ingest_run_chains',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ingestRunId: uuid('ingest_run_id')
      .notNull()
      .references(() => ingestRuns.id, { onDelete: 'cascade' }),
    chain: varchar('chain', { length: 32 }).notNull(),
    // poll only: due | deadline | not_out | already | probe_failed
    probe: varchar('probe', { length: 16 }),
    asOf: text('as_of'),
    archiveStatus: varchar('archive_status', { length: 16 }).notNull().default('pending'),
    archiveStartedAt: timestamp('archive_started_at', { withTimezone: true }),
    archiveFinishedAt: timestamp('archive_finished_at', { withTimezone: true }),
    archiveFiles: integer('archive_files'),
    archiveNewFiles: integer('archive_new_files'),
    parseStatus: varchar('parse_status', { length: 16 }).notNull().default('pending'),
    parseStartedAt: timestamp('parse_started_at', { withTimezone: true }),
    parseFinishedAt: timestamp('parse_finished_at', { withTimezone: true }),
    parseRows: integer('parse_rows'),
    parseStores: integer('parse_stores'),
    newPrices: integer('new_prices'),
    // listings first seen that day
    newListings: integer('new_listings'),
    error: text('error'),
    // archiver.py while it downloads: { "<store external_id>": [done, total, failed] } pages (migration 0085)
    archiveProgress: jsonb('archive_progress').$type<Record<string, [number, number, number]>>(),
  },
  (table) => [unique('ingest_run_chains_run_chain_key').on(table.ingestRunId, table.chain)],
);

export const silverRuns = pgTable(
  'silver_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ingestRunId: uuid('ingest_run_id').references(() => ingestRuns.id, { onDelete: 'set null' }),
    day: date('day').notNull(),
    untilDay: date('until_day'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    // running | ok | quota | failed | interrupted
    status: varchar('status', { length: 16 }).notNull().default('running'),
    // ingest (new_listings.py inside an ingest run) | manual (a build run by hand)
    source: varchar('source', { length: 16 }).notNull().default('ingest'),
    listingsFound: integer('listings_found').notNull().default(0),
    silverCreated: integer('silver_created').notNull().default(0),
    pricesLinked: integer('prices_linked').notNull().default(0),
    stillWithout: integer('still_without').notNull().default(0),
    // chains a daily LLM quota 429 left for a later run
    chainsLeft: text('chains_left').array().notNull().default(sql`'{}'`),
    errors: text('errors').array().notNull().default(sql`'{}'`),
    reportFile: text('report_file'),
  },
  (table) => [
    index('silver_runs_started_at_idx').on(table.startedAt.desc()),
    index('silver_runs_ingest_run_id_idx').on(table.ingestRunId),
  ],
);

export const goldRuns = pgTable(
  'gold_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    // running | ok | failed | interrupted
    status: varchar('status', { length: 16 }).notNull().default('running'),
    exitCode: integer('exit_code'),
    // scheduler (run_gold_daily.sh) | manual (build_gold_products.py by hand)
    source: varchar('source', { length: 16 }).notNull().default('scheduler'),
    // [{step, startedAt}] in the order run_gold_daily.sh reached them
    steps: jsonb('steps').notNull().default(sql`'[]'::jsonb`),
    syncAborted: boolean('sync_aborted'),
    goldCreated: integer('gold_created'),
    silverLinked: integer('silver_linked'),
    silverMoved: integer('silver_moved'),
    // {"2": n, "3": n, ...}: gold products by number of chains
    multiChain: jsonb('multi_chain'),
    qualityReport: text('quality_report'),
    snapshotFile: text('snapshot_file'),
    logFile: text('log_file'),
  },
  (table) => [index('gold_runs_started_at_idx').on(table.startedAt.desc())],
);

// a chain's promotional flyer (леток/каталог) as published on its own site,
// archived by services/ingest's fetch_flyers.py. One row per distinct file
// (or, for flipbooks without a file, per distinct cover). `pdfUrl` is our
// archived copy (`/uploads/flyers/...`) when the chain publishes a PDF;
// `viewerUrl` is the chain's own page for it. Valid dates only when the
// chain prints them.
export const chainFlyers = pgTable(
  'chain_flyers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    title: varchar('title', { length: 240 }),
    viewerUrl: varchar('viewer_url', { length: 1024 }).notNull(),
    sourceUrl: varchar('source_url', { length: 1024 }),
    pdfUrl: varchar('pdf_url', { length: 512 }),
    coverUrl: varchar('cover_url', { length: 512 }),
    contentHash: varchar('content_hash', { length: 64 }).notNull(),
    validFrom: date('valid_from'),
    validTo: date('valid_to'),
    firstSeen: date('first_seen').notNull(),
    lastSeen: date('last_seen').notNull(),
    /** the order the chain's page lists its current flyers in, 0 = the main one */
    position: smallint('position').notNull().default(0),
    ...createdAt,
  },
  (table) => [
    unique('chain_flyers_chain_id_content_hash_unique').on(table.chainId, table.contentHash),
    index('chain_flyers_chain_id_last_seen_idx').on(table.chainId, table.lastSeen.desc()),
  ],
);

// per chain, department and day, written by services/ingest's
// chain_stats.py after each day's gold run. price_index compares identical
// gold products only: the chain's median price that day over the product's
// median across chains, averaged (0.92 = 8% below the market), over
// `productsCompared` products sold by 2+ chains. Null below the minimum
// overlap, so a chain can't win on a handful of items.
export const chainDepartmentStats = pgTable(
  'chain_department_stats',
  {
    day: date('day').notNull(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => categories.id),
    products: integer('products').notNull(),
    promos: integer('promos').notNull(),
    maxDiscountPct: numeric('max_discount_pct', { precision: 5, scale: 2 }),
    productsCompared: integer('products_compared').notNull(),
    priceIndex: numeric('price_index', { precision: 5, scale: 3 }),
    ...createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.day, table.chainId, table.departmentId] }),
    index('chain_department_stats_chain_id_idx').on(table.chainId),
    index('chain_department_stats_department_id_idx').on(table.departmentId),
  ],
);

/**
 * A chain's price on a day that the comparisons don't trust (services/ingest's
 * chain_stats.py): far under the other chains, not a promotion, and listed at
 * far fewer of the chain's stores than in the last 30 days (leftover stock or
 * a stale entry). Still shown on the product's offers, with the store counts;
 * left out of "cheapest", the price index and the highlights.
 */
export const unconfirmedPrices = pgTable(
  'unconfirmed_prices',
  {
    day: date('day').notNull(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    /** the chain's median price over its stores that day */
    price: numeric('price', { precision: 10, scale: 2 }).notNull(),
    /** the other chains' median that day */
    marketPrice: numeric('market_price', { precision: 10, scale: 2 }).notNull(),
    /** the chain's stores listing it that day, and in the 30 days before */
    stores: integer('stores').notNull(),
    stores30d: integer('stores_30d').notNull(),
    ...createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.day, table.chainId, table.goldProductId] }),
    index('unconfirmed_prices_chain_id_idx').on(table.chainId),
    index('unconfirmed_prices_gold_product_id_idx').on(table.goldProductId),
  ],
);

/** a chain's web shop: its link and delivery terms (migration 0128) */
export const onlineShops = pgTable('online_shops', {
  chainId: uuid('chain_id')
    .primaryKey()
    .references(() => chains.id),
  url: varchar('url', { length: 512 }).notNull(),
  /** denars; null = not known */
  freeDeliveryFrom: integer('free_delivery_from'),
  deliveryFee: integer('delivery_fee'),
  minOrder: integer('min_order'),
  deliveryDaysMin: smallint('delivery_days_min'),
  deliveryDaysMax: smallint('delivery_days_max'),
  termsUrl: varchar('terms_url', { length: 512 }),
  termsCheckedOn: date('terms_checked_on', { mode: 'string' }),
  ...createdAt,
});

/** what a web shop has in stock now, matched to the chain's listing by its
 *  text; replaced on every run of services/ingest's online_shops.py (0128) */
export const onlinePrices = pgTable(
  'online_prices',
  {
    chainId: uuid('chain_id')
      .notNull()
      .references(() => onlineShops.chainId, { onDelete: 'cascade' }),
    shopProductId: varchar('shop_product_id', { length: 255 }).notNull(),
    rawString: varchar('raw_string', { length: 400 }).notNull(),
    name: varchar('name', { length: 400 }).notNull(),
    url: varchar('url', { length: 1024 }).notNull(),
    price: doublePrecision('price').notNull(),
    regular: doublePrecision('regular'),
    seenOn: date('seen_on', { mode: 'string' }).notNull(),
    ...createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.shopProductId] }),
    index('online_prices_chain_id_raw_string_idx').on(table.chainId, table.rawString),
  ],
);

/**
 * Each chain's price for each gold product on a day (migration 0080), written by
 * services/ingest's chain_stats.py with that day's chainDepartmentStats. The
 * landing pages read it instead of recomputing medians over price_stores. The
 * median price over the chain's stores, and the median regular price of its live
 * promotions; split by `secondClass` (produce flagged second class, Fruit & Vegetables only) `shortDated` and `reduced`. Only listings the
 * app prices at compared stores; gold status/image and chain enabled are checked
 * when read. A week is kept.
 */
export const goldChainPrices = pgTable(
  'gold_chain_prices',
  {
    day: date('day').notNull(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    secondClass: boolean('second_class').notNull(),
    /** stock near its best-before date, any department (migration 0117) */
    shortDated: boolean('short_dated').notNull().default(false),
    /** its month (first day), when the listings agree and it isn't over */
    bestBefore: date('best_before', { mode: 'string' }),
    /** stock listed again at a cut price, any department (migration 0118) */
    reduced: boolean('reduced').notNull().default(false),
    price: doublePrecision('price').notNull(),
    regular: doublePrecision('regular'),
    /** set when the promotion's own old price isn't what the chain charged
     *  before (discount_check.py, 0132): that named price, the usual one
     *  (`regular` is it too, or null when the promotion is no cheaper) and
     *  the last day it was charged */
    claimedRegular: doublePrecision('claimed_regular'),
    usual: doublePrecision('usual'),
    usualUntil: date('usual_until', { mode: 'string' }),
    /** the chain's compared stores listing it that day (null on rows filled before 0081) */
    stores: integer('stores'),
    /** 10th and 90th percentile of its store prices (migration 0082) */
    priceLow: doublePrecision('price_low'),
    priceHigh: doublePrecision('price_high'),
    /** the listings' produce grade when they agree, Fruit & Vegetables only (0082) */
    grade: smallint('grade'),
    ...createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.day, table.chainId, table.goldProductId, table.secondClass, table.shortDated, table.reduced] }),
    index('gold_chain_prices_day_gold_product_id_idx').on(table.day, table.goldProductId),
    index('gold_chain_prices_gold_product_id_idx').on(table.goldProductId),
  ],
);

/** per chain and day: its compared stores with a price list that day (any
 *  product), the "of N stores" in "available at 23 of 40 stores".
 *  Written with gold_chain_prices by services/ingest's chain_stats.py; a
 *  chain with one national list (dm, Eurofarm) has 1 and shows no count */
export const chainDayStores = pgTable(
  'chain_day_stores',
  {
    day: date('day').notNull(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    stores: integer('stores').notNull(),
    ...createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.day, table.chainId] }),
    index('chain_day_stores_chain_id_idx').on(table.chainId),
  ],
);

/** each chain's median price per gold product over time, one row per run of
 *  days at the same price (migration 0131), for the price checks. Written
 *  nightly by services/ingest's price_history.py; ordinary first-class prices
 *  only, unconfirmed ones left out */
export const goldPriceHistory = pgTable(
  'gold_price_history',
  {
    goldProductId: uuid('gold_product_id')
      .notNull()
      .references(() => goldProducts.id, { onDelete: 'cascade' }),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    price: doublePrecision('price').notNull(),
    firstDay: date('first_day').notNull(),
    lastDay: date('last_day').notNull(),
  },
  (table) => [
    primaryKey({ name: 'gold_price_history_pk', columns: [table.goldProductId, table.chainId, table.firstDay] }),
    index('gold_price_history_chain_id_idx').on(table.chainId),
    index('gold_price_history_last_day_idx').on(table.lastDay),
  ],
);

/** how far a product's history was rebuilt from the store prices, and when: a
 *  listing that joins or leaves it later rebuilds it (price_history.py) */
export const goldPriceHistoryFills = pgTable('gold_price_history_fills', {
  goldProductId: uuid('gold_product_id')
    .primaryKey()
    .references(() => goldProducts.id, { onDelete: 'cascade' }),
  filledThrough: date('filled_through').notNull(),
  filledAt: timestamp('filled_at', { withTimezone: true }).notNull(),
});

// where a merged-away gold product's page now lives (migration 0090): the
// silver_products_gold_product_redirect trigger records every listing move,
// last move out of a product wins. No FKs: the old product is deleted by
// the merge, and the new one may be merged later (the lookup follows the
// chain). GET /landing/products/:id/redirect reads it for the web's 308.
export const goldProductRedirects = pgTable(
  'gold_product_redirects',
  {
    oldGoldProductId: uuid('old_gold_product_id').primaryKey(),
    newGoldProductId: uuid('new_gold_product_id').notNull(),
    ...createdAt,
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('gold_product_redirects_new_idx').on(t.newGoldProductId)],
);


export const webNotifications = pgTable('web_notifications', {
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid('user_id').notNull().references(() => appUsers.id, { onDelete: 'cascade' }),
  day: date('day').notNull(),
  kind: text('kind').notNull(),
  target: text('target').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }),
}, (t) => [
  unique().on(t.userId, t.day, t.kind, t.target),
  index('web_notifications_by_user').on(t.userId, t.id.desc()),
  index('web_notifications_unread').on(t.userId).where(sql`${t.readAt} is null`),
]);

export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id').primaryKey().references(() => appUsers.id, { onDelete: 'cascade' }),
  locale: text('locale').notNull(),
  muted: jsonb('muted').$type<string[]>().notNull().default([]),
  browserMuted: jsonb('browser_muted').$type<string[]>().notNull().default([]),
});

export const browserSubscriptions = pgTable('browser_subscriptions', {
  endpoint: text('endpoint').primaryKey(),
  userId: uuid('user_id').notNull().references(() => appUsers.id, { onDelete: 'cascade' }),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  locale: text('locale').notNull(),
}, (t) => [index('browser_subscriptions_by_user').on(t.userId)]);

// seasonal collections: the admin's corrections to a collection's rules
// (landing/collections.constants.ts), a product added or taken out (0106)
export const collectionProducts = pgTable('collection_products', {
  collectionSlug: varchar('collection_slug', { length: 40 }).notNull(),
  goldProductId: uuid('gold_product_id').notNull().references(() => goldProducts.id, { onDelete: 'cascade' }),
  included: boolean('included').notNull(),
  createdBy: uuid('created_by').references(() => appUsers.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.collectionSlug, t.goldProductId] }),
  index('collection_products_by_gold').on(t.goldProductId),
  index('collection_products_by_creator').on(t.createdBy),
]);

export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id').primaryKey().references(() => appUsers.id, { onDelete: 'cascade' }),
  town: text('town'),
  favoriteChainIds: jsonb('favorite_chain_ids').$type<string[]>().notNull().default([]),
  // where and how they shop (IShopPrefs, migration 0113)
  shopPrefs: jsonb('shop_prefs').$type<Record<string, unknown>>().notNull().default({}),
});

// Admin > Traffic (migration 0123): what each visitor of the public API took
// per UTC day, written by common/traffic/traffic-store.ts, kept 30 days
export const trafficVisitors = pgTable('traffic_visitors', {
  day: date('day').notNull(),
  // an IPv4 address or an IPv6 /64 (visitorOf() in daily-usage.helpers.ts)
  visitor: varchar('visitor', { length: 50 }).notNull(),
  requests: integer('requests').notNull().default(0),
  // answered 403 (blocked) or 429 (over a limit)
  refused: integer('refused').notNull().default(0),
  // what the daily limits count (DAILY_LIMITS)
  listing: integer('listing').notNull().default(0),
  product: integer('product').notNull().default(0),
  priceCheck: integer('price_check').notNull().default(0),
  barcode: integer('barcode').notNull().default(0),
  // the network's AS number, from Cloudflare (0124); null when not sent
  asn: integer('asn'),
  // requests per user agent, the 20 busiest: many of them means a shared IP
  browsers: jsonb('browsers').$type<Record<string, number>>().notNull().default({}),
  lastSeen: timestamp('last_seen', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.day, t.visitor] })]);

export const trafficRoutes = pgTable('traffic_routes', {
  day: date('day').notNull(),
  // method and route pattern, "GET /landing/products/:id"
  route: varchar('route', { length: 160 }).notNull(),
  requests: integer('requests').notNull().default(0),
  refused: integer('refused').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day, t.route] })]);

export const trafficBlocks = pgTable('traffic_blocks', {
  id: uuid('id').primaryKey().defaultRandom(),
  visitor: varchar('visitor', { length: 50 }).notNull(),
  // only this browser on that address (a shared IP); null blocks everyone on it
  userAgent: varchar('user_agent', { length: 120 }),
  note: text('note'),
  createdBy: uuid('created_by').references(() => appUsers.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // null: until unblocked
  expiresAt: timestamp('expires_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('traffic_blocks_target').on(t.visitor, sql`coalesce(${t.userAgent}, '')`),
  index('traffic_blocks_by_creator').on(t.createdBy),
]);
