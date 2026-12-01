export interface IChain {
  id: string;
  slug: string;
  name: string;
  /** manual admin entry only — services/ingest never guesses this, same
   *  discipline as IBrand.websiteUrl. */
  websiteUrl?: string;
  /** the clean chain mark/icon (favicon-style, small/iconic). */
  logoUrl?: string;
  /** light ink on transparency: show it on the dark logo plate */
  logoOnDark?: boolean;
  /** admin on/off switch for surfacing this chain's data in the app.
   *  Does NOT affect services/ingest's own archive/parse/match pipeline —
   *  see schema.ts's own comment on this column. */
  enabled: boolean;
  /** the home hero's paid place 1-3 (shown first and labelled promoted) */
  heroPosition?: number;
  /** the chain's own colour (#rrggbb) for the hero slide's accent */
  brandColor?: string;
}

export interface IStore {
  id: string;
  chainId: string;
  /** the chain's own id for this store in its price list, e.g. Vero "89", KAM "31" — not globally unique, only unique per chain */
  externalId: string;
  name: string;
  address: string;
  city: string;
  lat?: number;
  lng?: number;
  geocodeConfidence?: number;
}

/** fiscal till serial parsed from a receipt QR (ACnnnnnnnnn). Several tills per store — this maps a scan to a store with certainty, no OCR needed. */
export interface IFiscalDevice {
  id: string;
  serial: string;
  storeId: string;
  firstSeenAt: string;
}

/** POST /admin/chains/:id/ingest: a manual ingest (archive + parse) queued for the worker */
export interface IChainIngestRequest {
  runId: string;
  chain: string;
  status: 'queued';
  queuedAt: string;
}

/** POST /admin/chains/:id/ingest/stop: the runs asked to stop */
export interface IChainIngestStop {
  chain: string;
  /** queued runs, stopped at once */
  stopped: number;
  /** running runs, which the worker stops within a minute */
  stopping: number;
}
