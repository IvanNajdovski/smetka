import type { IGoldProductImage } from './gold-product';
/** Which sample the /admin/review page draws gold products from. */
export enum GoldReviewModeEnum {
  Random = 'random',
  /** at least one member linked below 0.7 confidence */
  LowConfidence = 'low_confidence',
  /** members from two or more chains — what the app price-compares */
  CrossChain = 'cross_chain',
  /** cross-chain, and the members' latest prices differ more than 2x */
  PriceSpread = 'price_spread',
  /** cross-chain, the most widely sold first (not a random sample) */
  MostChains = 'most_chains',
}

/** Which sample the /admin/review page draws silver products from. */
export enum SilverReviewModeEnum {
  Random = 'random',
  /** brand extraction couldn't decide on a brand */
  UndeterminedBrand = 'undetermined_brand',
  /** sale type (loose / prepared / packaged) not decided */
  UndeterminedSaleType = 'undetermined_sale_type',
  /** not linked to any gold product yet */
  Unmatched = 'unmatched',
  /** the brand looks wrong for this listing (silver_products.brand_review) */
  BrandDoubt = 'brand_doubt',
}

export enum QualityReviewLayerEnum {
  Gold = 'gold',
  Silver = 'silver',
}

export enum QualityReviewVerdictEnum {
  Ok = 'ok',
  Wrong = 'wrong',
  /** AI reviews only (apply_review_decisions.py): goes to a person */
  Unsure = 'unsure',
}

/** One silver row as the review page shows it: the raw listing text next
 *  to everything silver derived from it. */
export interface IReviewSilverProduct {
  id: string;
  chainSlug: string;
  rawString: string;
  canonicalName: string;
  brandName?: string;
  brandStatus: string;
  /** the brand text extraction pulled from the raw string, if any */
  brandRaw?: string;
  saleType: string;
  categoryPath?: string;
  /** "250g", "6 × 1500ml" — undefined when no size was parsed */
  size?: string;
  /** latest observed price, den */
  price: string | null;
  goldProductId?: string;
  goldProductName?: string;
  /** why the brand needs a person's check (Brand doubts) */
  brandReview?: string;
}

/** One member of a gold product on the review page — the silver row plus
 *  its link to the gold product. */
export interface IReviewGoldMember extends IReviewSilverProduct {
  /** the silver_products_gold_product row id (what "unlink" removes) */
  memberId: string;
  confidence: number;
  source: string;
}

export interface IReviewGoldProduct {
  id: string;
  canonicalName: string;
  brandName?: string;
  categoryPath?: string;
  size?: string;
  chainCount: number;
  /** highest / lowest member price, when at least two are priced */
  priceRatio?: number;
  /** the gold product's images, first one shown in the app */
  images?: IGoldProductImage[];
  members: IReviewGoldMember[];
}
