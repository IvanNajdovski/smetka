export interface IBrand {
  id: string;
  canonicalName: string;
  canonicalNameEn?: string;
  /** the clean brand mark/icon (favicon-style, small/iconic) — an
   *  external URL (automated favicon guess, see
   *  services/ingest/brand_logos.py) OR a local /uploads/brands/* URL
   *  (manually uploaded via the admin Brands page) — same field either
   *  way, the source doesn't matter to a consumer. */
  logoUrl?: string;
  /** light ink on transparency: show it on the dark logo plate */
  logoOnDark?: boolean;
  /** a broader representative image (product photo, hero banner, a
   *  site's own og:image) — deliberately separate from logoUrl, same
   *  external-or-uploaded-URL shape. */
  imageUrl?: string;
  /** where a logo was found but couldn't be fetched or used; while set,
   *  the brand shows under the Brands page's "Logo to upload" (an upload
   *  clears it). logoUrl may hold a favicon stand-in meanwhile. */
  logoSourceUrl?: string;
  /** manual admin entry only — services/ingest never guesses this. */
  websiteUrl?: string;
  /** LLM-generated (services/ingest/generate_brand_descriptions.py) from
   *  the brand's own websiteUrl content plus a sample of its real catalog
   *  products — only ever populated for brands that already have
   *  websiteUrl set, same "don't guess" discipline as logoUrl/imageUrl. */
  description?: string;
  /** free-form manual admin annotation — always human-written, distinct
   *  from `description` (always LLM-generated). Records findings a
   *  structured field can't capture, e.g. "confirmed real brand, no
   *  official website exists" — so a later pass doesn't re-investigate
   *  the same brand from scratch. */
  notes?: string;
  /** manual admin flag — set when reviewing this brand's website/images
   *  and noticing a linked product looks like it doesn't actually belong
   *  (see getBrandProducts()); doesn't itself change any product, just
   *  marks the brand for a later look. */
  checkRelatedProducts: boolean;
  /** the company that makes this brand (see IManufacturer) — unset for
   *  most brands until an admin fills it in. */
  manufacturerId?: string;
  manufacturerName?: string;
  /** who distributes it, per country (brand_distributors), MK first; a
   *  distributor's own brand has it as manufacturerId instead */
  distributors: IBrandDistributor[];
  /** store brand: the chain this brand is the own label of (KAM's "Spirit
   *  One"). Set only from the chain's own statements, never inferred from a
   *  brand selling at one chain only. manufacturerId stays unset for these. */
  privateLabelChainId?: string;
  privateLabelChainName?: string;
  /** count of silver_products rows using this brand — for sorting/triage
   *  in the admin Brands page, not persisted on the brand itself. */
  productCount: number;
  /** chains selling the brand's most widely sold gold product (the Brands page's order) */
  maxChains?: number;
}

/** one silver_products row linked to a brand, for the admin Brands page's
 *  per-brand product list — deliberately a lightweight, display-only shape
 *  (not the full IGoldProductWithMembers hydration used elsewhere), since
 *  this exists purely so an admin can eyeball "does this brand's product
 *  list make sense" before merging. Keeps both canonicalName AND the
 *  original per-chain rawString, since the raw text is often the more
 *  informative field for spotting a wrongly-merged brand. */
export interface IBrandProduct {
  id: string;
  canonicalName: string;
  rawString: string;
  chainSlug: string;
  categoryName?: string;
}

/** what a company in `manufacturers` does: makes the goods, owns the
 *  brands while others produce them, or imports and sells others' brands
 *  (often under its own brand too: Adrijus's "Zogi"). Unset until reviewed. */
export enum CompanyKindEnum {
  Manufacturer = 'manufacturer',
  BrandOwner = 'brand_owner',
  Distributor = 'distributor',
  /** makes brands of its own and distributes others' (Swisslion, Montenegro) */
  Both = 'both',
}

/** the countries a brand distributor is recorded for: North Macedonia, else
 *  the region */
export const DISTRIBUTOR_COUNTRIES = ['MK', 'RS', 'HR', 'SI', 'BA', 'ME', 'XK', 'AL', 'BG', 'GR'] as const;
export type TDistributorCountry = (typeof DISTRIBUTOR_COUNTRIES)[number];

/** one brand_distributors row: who distributes the brand in a country */
export interface IBrandDistributor {
  id: string;
  companyId: string;
  companyName: string;
  country: TDistributorCountry;
  /** the evidence */
  sourceUrl?: string;
}

/** the company behind one or more brands — Pomurske mlekarne makes
 *  "Livada", Podravka makes "Lino" and "Vegeta". Deliberately NOT a brand
 *  row: many makers never appear on a pack, and brands is the list the
 *  ingest brand matcher trusts. Mirrors services/api's `manufacturers`. */
export interface IManufacturer {
  id: string;
  name: string;
  nameEn?: string;
  country?: string;
  websiteUrl?: string;
  logoUrl?: string;
  /** light ink on transparency: show it on the dark logo plate */
  logoOnDark?: boolean;
  /** unset until the maker review says */
  kind?: CompanyKindEnum;
  /** GS1 company prefix — the start of this maker's barcodes */
  gs1Prefix?: string;
  notes?: string;
  /** count of brands linked to this manufacturer, for the admin list */
  brandCount: number;
}
