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

export type TStoreHoursSource = 'site' | 'google' | 'manual';

/** one opening period of a store on one weekday (store_opening_hours, migration 0100); opens/closes null = closed that day */
export interface IStoreOpeningHours {
  storeId: string;
  source: TStoreHoursSource;
  /** ISO weekday: 1 Monday .. 7 Sunday */
  weekday: number;
  /** 0, or 1 for the second period of a day with a break */
  period: number;
  /** HH:MM:SS */
  opens?: string;
  /** HH:MM:SS; 24:00:00 = until midnight */
  closes?: string;
  raw?: string;
  checkedAt: string;
}

/** why a store is on To review > Store hours (the chips' keys) */
export enum StoreHoursReasonEnum {
  /** the chain's hours and Google's differ on some day */
  Differ = 'differ',
  /** only Google has hours */
  GoogleOnly = 'google_only',
  /** only the chain has hours (Google couldn't confirm the store) */
  SiteOnly = 'site_only',
  /** no hours from anywhere yet */
  NoHours = 'no_hours',
  /** a person entered them (source 'manual'); kept findable for edits */
  Done = 'done',
}

/** one opening period, HH:MM ("24:00" = until midnight) */
export interface IStoreHoursPeriod {
  opens: string;
  closes: string;
}

/** one weekday (ISO 1 Monday .. 7 Sunday); no periods = closed. A day missing from a list is unknown. */
export interface IStoreHoursDay {
  weekday: number;
  periods: IStoreHoursPeriod[];
}

/** To review > Store hours: one store with every source's week side by side */
export interface IStoreHoursReviewItem {
  storeId: string;
  chainSlug: string;
  chainName: string;
  name: string;
  address: string;
  town?: string;
  lat?: number;
  lng?: number;
  googlePlaceId?: string;
  /** Google's OPERATIONAL / CLOSED_TEMPORARILY / CLOSED_PERMANENTLY */
  businessStatus?: string;
  /** none when the chain and Google agree */
  reason?: StoreHoursReasonEnum;
  site: IStoreHoursDay[];
  google: IStoreHoursDay[];
  manual: IStoreHoursDay[];
  /** the text each source's hours were read from */
  siteRaw?: string;
  googleRaw?: string;
}

/** Google's business status values, also what a person sets on the chain page */
export type TStoreBusinessStatus = 'OPERATIONAL' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY';

/** the admin's chain page: one store with its hours and status */
export interface IChainStoreAdmin extends IStoreHoursReviewItem {
  /** the status was set by a person (the Google scripts leave it alone) */
  businessStatusManual: boolean;
  /** in a mall: open on Sundays and holidays when its own hours don't say */
  inMall: boolean;
  /** a branch of a nationally priced chain (dm, Eurofarm): no price list of its own */
  locatorOnly: boolean;
  /** where the pin came from: feed, site, google, nominatim, osm, manual (a person) */
  geocodeSource?: string;
  /** 0.9+ is an exact pin; under that the site calls it approximate */
  geocodeConfidence?: number;
}

/** quick filters of a chain's store list */
export enum ChainStoreFilterEnum {
  /** the chain's hours and Google's differ */
  Differ = 'differ',
  /** only one source has hours */
  OneSource = 'oneSource',
  /** no hours at all */
  NoHours = 'noHours',
  /** temporarily or permanently closed */
  Closed = 'closed',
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
