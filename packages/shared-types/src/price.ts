/** one chain's published price for one item at one store on one day. UNIQUE(storeId, rawString, observedOn). This table is the irreplaceable asset — everything else is derived from or rebuildable against it. */
export interface IPriceObservation {
  id: string;
  storeId: string;
  rawString: string;
  /** null until the matching pipeline resolves it — see apps/api CLAUDE.md's matching module */
  productId?: string;
  price: number;
  /** nullable — the chain's own unit-price column is sometimes blank, and
   *  even when present is on an inconsistent basis (per-100g vs per-piece,
   *  or just wrong) — never trust it for comparison, see services/ingest */
  unitPrice?: number;
  /** raw passthrough of the chain's own "Опис на стока" column — a real
   *  category for most chains, but confirmed to actually be a reformatted
   *  product name (not a category) for KAM specifically */
  description?: string;
  isPromo: boolean;
  regularPrice?: number;
  discountPct?: number;
  promoStart?: string;
  promoEnd?: string;
  /** Vero's "Достапност во продажен објект" (Да/Не) — never recommend an out-of-stock item */
  inStock: boolean;
  observedOn: string;
}

/** Serbia's counterpart to IPriceObservation — deliberately not the same
 *  shape (separate table, `rs_price_observations`, no shared `country`
 *  column on the MK tables — a deliberate decision, not an oversight, see
 *  services/ingest/CLAUDE.md's RS section). Real structural differences
 *  confirmed live against data.gov.rs, not assumed:
 *  no storeId/outlet at all (`traderFormat` is a price-list format/tier
 *  label like "IDEA MARKETI _ Cenovnik I0", not a physical store — RS's
 *  national portal publishes at trader+format granularity, not per-store);
 *  real EAN `barcode` instead of MK's free-text `rawString` matching. */
export interface IRsPriceObservation {
  id: string;
  /** data.gov.rs org slug, e.g. "idea-marketi-doo" — not a foreign key, there's no rsTraders table */
  trader: string;
  traderFormat?: string;
  category?: string;
  categoryName?: string;
  productName: string;
  brand?: string;
  /** 13-digit EAN, kept as a string everywhere — never parsed as a number (a leading zero would silently corrupt it) */
  barcode?: string;
  unit?: string;
  regularPrice?: number;
  unitPrice?: number;
  promoPrice?: number;
  promoStart?: string;
  promoEnd?: string;
  vatRate?: number;
  /** the trader's own "Datum cenovnika" — when THEY say this list took effect, distinct from observedOn (when WE fetched it) */
  priceListDate?: string;
  observedOn: string;
  /** path under ARCHIVE_ROOT this row was parsed from — rs_fetch.py dedupes via etag/last-modified, not sha256 content-addressing like the MK side, so there's no blob hash to store */
  sourceFile?: string;
}
