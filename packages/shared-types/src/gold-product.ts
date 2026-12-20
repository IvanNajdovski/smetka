import type { SaleTypeEnum } from './product';

/** the GOLD layer's canonical, cross-chain-matched product — what a user
 *  actually compares prices against. See root CLAUDE.md's medallion-
 *  architecture note and services/api's schema.ts for the full reasoning:
 *  silver_products is validated PER-CHAIN data, deliberately not matched
 *  across chains; this is the layer that does that matching. */
export interface IGoldProduct {
  id: string;
  brand?: string;
  brandId?: string;
  /** native-language (Macedonian Cyrillic) name — this is the North
   *  Macedonia market, never translated. */
  canonicalName: string;
  canonicalNameEn?: string;
  categoryId?: string;
  variant?: string;
  sizeValue?: number;
  /** a bonus pack's free extra in sizeUnit; sizeValue is the total
   *  ("500мл + 250мл": 750, bonus 250). */
  bonusValue?: number;
  /** a set listing (services/ingest/sets.py): one product plus a free extra,
   *  or several paid products at one price, whose size is only one part. */
  setKind?: SetKindEnum;
  /** pending until complete with an image (release_gold.py); only
   *  released products show outside /admin */
  status: GoldStatusEnum;
  /** why a pending product is held back ("no_image", "member_size_differs"…) */
  releaseBlockers?: string[];
  sizeUnit?: string;
  unitType?: string;
  packageSize: number;
  /** inherited from its member silver_products rows when they agree — see
   *  SaleTypeEnum's own comment. */
  saleType: SaleTypeEnum;
  barcode?: string;
  /** the primary image: the first of `images`. */
  imageUrl?: string;
  /** every image, in display order (gold_product_images); set on the
   *  catalog's hydrated rows, absent elsewhere. */
  images?: IGoldProductImage[];
  /** how many silver_products rows (across chains) this gold product
   *  currently aggregates — for admin triage, not persisted on the row
   *  itself. */
  memberCount: number;
}

/** one of a gold product's images. `url` is a full URL or an
 *  API-served `/uploads/products/...` path (render through
 *  resolveAssetUrl()). */
export interface IGoldProductImage {
  id: string;
  url: string;
  position: number;
  /** legacy | upload | url | search | montenegro | brand_site | off */
  source: string;
  sourceUrl?: string;
  /** set when the image is staged for replacing (To review > Copyright) */
  replaceReason?: string;
  /** what the pack shows, as a review read it (brand, product, variant, size) */
  shows?: string;
  /** another size of the same pack: kept, but an exact-size photo should replace it */
  sizeDiffers?: boolean;
}

/** one silver_products row linked to a gold product — the relation
 *  table's own row, hydrated with enough of the member's own data
 *  (raw text, chain) for an admin to judge whether the match is right,
 *  same "the raw text is what a reviewer actually needs" reasoning
 *  IProductAliasSummary/IBrandProduct already document. */
export interface IGoldProductMember {
  id: string;
  silverProductId: string;
  rawString: string;
  chainSlug: string;
  /** this member's OWN latest observed price (not the gold product's
   *  aggregate) — lets an admin compare per-chain prices side by side,
   *  same reasoning IProductAliasSummary.price documents. null if never
   *  observed. */
  price: string | null;
  confidence: number;
  source: string;
}

/** a gold product hydrated with its members and latest observed price —
 *  the Catalog admin page's per-row shape. */
export interface IGoldProductWithMembers extends IGoldProduct {
  members: IGoldProductMember[];
  price: string | null;
}

/** `GET /admin/catalog/products`: one page of gold products plus the total
 *  that match the filters, for page numbers. */
export interface IGoldProductPage {
  items: IGoldProductWithMembers[];
  total: number;
}

/** GET /admin/catalog/categories/:id/suggestions' response shape for the
 *  GOLD layer — a gold product NOT currently in the category, suggested
 *  because it's textually close to one that IS. Mirrors ICategorySuggestion. */
export interface IGoldCategorySuggestion {
  product: IGoldProductWithMembers;
  matchedProduct: IGoldProduct;
  score: number;
}

/** GET /admin/catalog/products/:id/similar's response shape for the GOLD
 *  layer — mirrors ISimilarProduct. */
export interface ISimilarGoldProduct {
  product: IGoldProductWithMembers;
  score: number;
}

export enum SetKindEnum {
  Gift = 'gift',
  Bundle = 'bundle',
}

/** Pending until services/ingest/release_gold.py finds it complete. */
export enum GoldStatusEnum {
  Pending = 'pending',
  Released = 'released',
}
