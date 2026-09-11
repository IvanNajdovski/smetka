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
  /** a broader representative image (product photo, hero banner, a
   *  site's own og:image) — deliberately separate from logoUrl, same
   *  external-or-uploaded-URL shape. */
  imageUrl?: string;
  /** manual admin entry only — services/ingest never guesses this. */
  websiteUrl?: string;
  /** LLM-generated (services/ingest/generate_brand_descriptions.py) from
   *  the brand's own websiteUrl content plus a sample of its real catalog
   *  products — only ever populated for brands that already have
   *  websiteUrl set, same "don't guess" discipline as logoUrl/imageUrl. */
  description?: string;
  /** manual admin flag — set when reviewing this brand's website/images
   *  and noticing a linked product looks like it doesn't actually belong
   *  (see getBrandProducts()); doesn't itself change any product, just
   *  marks the brand for a later look. */
  checkRelatedProducts: boolean;
  /** count of catalog_products + silver_products rows using this brand —
   *  for sorting/triage in the admin Brands page, not persisted on the
   *  brand itself. */
  productCount: number;
}

/** one product linked to a brand, for the admin Brands page's per-brand
 *  product list — deliberately a lightweight, display-only shape (not the
 *  full IProduct/IProductWithAliases hydration used elsewhere), since this
 *  spans TWO source tables that don't share a row shape: `source`
 *  distinguishes which. `catalog_products` rows have no raw chain string of
 *  their own (canonicalName is the closest thing); `silver_products` rows
 *  keep both their own canonicalName AND the original per-chain rawString,
 *  which is often the more informative field for spotting a wrongly-merged
 *  brand — see the root CLAUDE.md's medallion-architecture note for why
 *  these two tables coexist. */
export interface IBrandProduct {
  id: string;
  source: 'catalog' | 'silver';
  canonicalName: string;
  /** silver_products only — the original per-chain listing text. */
  rawString?: string;
  /** silver_products only — which chain this row came from. */
  chainSlug?: string;
  categoryName?: string;
}
