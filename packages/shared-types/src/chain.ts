export interface IChain {
  id: string;
  slug: string;
  name: string;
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
