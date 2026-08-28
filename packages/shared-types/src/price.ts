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
  isPromo: boolean;
  regularPrice?: number;
  discountPct?: number;
  promoStart?: string;
  promoEnd?: string;
  /** Vero's "Достапност во продажен објект" (Да/Не) — never recommend an out-of-stock item */
  inStock: boolean;
  observedOn: string;
}
