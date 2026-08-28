import {
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import {
  ProductAliasSourceEnum,
  ProductUnitTypeEnum,
  ReceiptParseStatusEnum,
  VatClassEnum,
} from '@smetka/shared-types';

export const productUnitTypeEnum = pgEnum(
  'product_unit_type',
  Object.values(ProductUnitTypeEnum) as [
    ProductUnitTypeEnum,
    ...ProductUnitTypeEnum[],
  ],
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

export const chains = pgTable('chains', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 60 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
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

export const products = pgTable('products', {
  id: uuid('id').primaryKey().defaultRandom(),
  brand: varchar('brand', { length: 120 }),
  canonicalName: varchar('canonical_name', { length: 240 }).notNull(),
  // normalised to g / ml / count, per unitType
  sizeValue: numeric('size_value', { precision: 12, scale: 3 }).notNull(),
  sizeUnit: varchar('size_unit', { length: 16 }).notNull(),
  unitType: productUnitTypeEnum('unit_type').notNull(),
  category: varchar('category', { length: 120 }),
  imageUrl: varchar('image_url', { length: 512 }),
  ...createdAt,
});

// maps one chain's raw catalogue/receipt string to a canonical product.
// UNIQUE(chainId, rawString) is the lookup that makes matching cheap — never
// recompute a string once aliased. See services/api CLAUDE.md's matching module.
export const productAliases = pgTable(
  'product_aliases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chainId: uuid('chain_id')
      .notNull()
      .references(() => chains.id),
    rawString: varchar('raw_string', { length: 400 }).notNull(),
    // e.g. Vero "J6301170" — nullable, not every chain's raw string carries a SKU
    chainSku: varchar('chain_sku', { length: 40 }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    confidence: numeric('confidence', { precision: 4, scale: 3 }).notNull(),
    source: productAliasSourceEnum('source').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('product_aliases_chain_id_raw_string_idx').on(
      table.chainId,
      table.rawString,
    ),
    uniqueIndex('product_aliases_chain_id_chain_sku_idx').on(
      table.chainId,
      table.chainSku,
    ),
    index('product_aliases_product_id_idx').on(table.productId),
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
    // null until the matching pipeline resolves it
    productId: uuid('product_id').references(() => products.id),
    price: numeric('price', { precision: 10, scale: 2 }).notNull(),
    // nullable: confirmed against real archived Vero/KAM data that a chain's
    // own "unit price" column is sometimes blank outright, and even when
    // present is on an inconsistent basis (per-100g vs per-piece vs a
    // seemingly wrong value) — see services/ingest/parsers/*.py
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }),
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
    // price history for a product across stores/time — the core comparison query
    index('price_observations_product_id_observed_on_idx').on(
      table.productId,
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
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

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
    // resolved via chainSku against product_aliases; personal history/inflation need no string matching at all once this is set
    productId: uuid('product_id').references(() => products.id),
  },
  (table) => [
    // fetching a receipt's line items — every receipt-detail view
    index('receipt_lines_receipt_id_idx').on(table.receiptId),
    // a user's purchase history for one product — personal spend/inflation queries
    index('receipt_lines_product_id_idx').on(table.productId),
  ],
);

// recomputed after each receipt; drives notification timing
export const userProductStats = pgTable(
  'user_product_stats',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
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
    primaryKey({ columns: [table.userId, table.productId] }),
    // reverse lookup ("who buys this product") — the (userId, productId) PK
    // only serves userId-prefixed queries, not this direction
    index('user_product_stats_product_id_idx').on(table.productId),
  ],
);

export const notificationLog = pgTable(
  'notification_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUsers.id),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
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
    index('notification_log_user_id_product_id_store_id_idx').on(
      table.userId,
      table.productId,
      table.storeId,
    ),
  ],
);
