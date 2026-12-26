import type { IGoldProductImage } from './gold-product';

/** The /admin/to-review page: queues of things only a person can decide,
 *  as opposed to /admin/review's random spot-check samples. */

/** How many items wait in each queue. */
export interface IReviewQueueCounts {
  /** gold products whose listings sit in different subcategories */
  categories: number;
  /** silver rows whose English name was flagged for a person */
  englishNames: number;
  /** in-scope silver rows with no brand decided */
  brands: number;
  /** silver rows whose Macedonian name was flagged for a person */
  names: number;
  /** gold products whose name and size columns disagree, not settled yet */
  sizes: number;
  /** listings linked to gold that services/ingest/release_gold.py flagged
   *  or hasn't checked yet: hidden in the app until settled */
  listings: number;
  /** new gold products not released yet (release_blockers says why) */
  heldGold: number;
  /** gold_image_suggestions still pending, counted per gold product */
  images: number;
  /** unbranded meat, fruit & vegetables and fish gold products with no image */
  missingImages: number;
  /** gold products with an image on a local path the site can't show */
  brokenImages: number;
  /** stores whose opening hours need a person (sources differ, one source, or none) */
  storeHours: number;
  /** tax numbers read on receipts, waiting for a person to approve */
  taxNumbers: number;
  /** product images staged for replacing (copyright doubt, watermark) */
  copyrightImages: number;
  /** photos that may belong to a listing that left their product (gold_image_checks pending) */
  imageChecks: number;
  /** brand_image_suggestions still pending, counted per brand */
  brandImages: number;
  /** silver rows whose brand looks wrong (brand_review set) */
  brandDoubts: number;
  /** possible duplicate gold pairs waiting for a person
   *  (services/ingest/find_gold_duplicates.py) */
  duplicates: number;
  /** open gold_audit_findings scored 5 or more: possible wrong matches and
   *  duplicates (services/ingest/audit_gold_findings.py) */
  audit: number;
}

/** Why align_gold_categories.py left a gold product for a person. */
export enum CategoryHintReasonEnum {
  ModelsDisagree = 'models-disagree',
  AgainstMajority = 'against-majority',
  SetWithoutSet = 'set-without-set',
  Undecided = 'undecided',
}

/** One subcategory a conflicting gold product's listings use. */
export interface ICategoryConflictOption {
  categoryId: string;
  /** "Department › Subcategory" */
  path: string;
  /** how many of the product's listings sit in it */
  votes: number;
}

export interface ICategoryConflictMember {
  silverProductId: string;
  chainSlug: string;
  rawString: string;
  categoryId: string;
}

/** A gold product whose silver listings disagree on the subcategory. */
export interface ICategoryConflict {
  goldProductId: string;
  goldName: string;
  goldCategoryId?: string;
  members: ICategoryConflictMember[];
  options: ICategoryConflictOption[];
  /** the models' pick, when align_gold_categories.py ran on it */
  suggestedCategoryId?: string;
  /** the second model's pick, when it differs */
  secondCategoryId?: string;
  reason?: CategoryHintReasonEnum;
}

/** A silver row whose English name a person should check. */
export interface IEnglishNameReview {
  id: string;
  chainSlug: string;
  rawString: string;
  canonicalName: string;
  canonicalNameEn?: string;
  confidence?: number;
  /** why it was flagged: a check's name, or "second opinion: <other name>" */
  review: string;
  goldProductName?: string;
  /** the other listings in the same gold product, as each chain publishes them */
  goldMembers: { chainSlug: string; rawString: string }[];
}

/** A silver row whose Macedonian name a person should check (set by
 *  services/ingest/add_product_words.py: the reason, and the judge model's
 *  verdict with the name it would use, e.g. "repeats a word: x; llm worse: Y"). */
export interface IProductNameReview {
  id: string;
  chainSlug: string;
  rawString: string;
  canonicalName: string;
  review: string;
  goldProductName?: string;
}

/** Why services/ingest/flag_gold_sizes.py flagged a gold product's size,
 *  most likely to be a wrong size first. */
export enum SizeReviewReasonEnum {
  ValueDiffers = 'value_differs',
  UnitDiffers = 'unit_differs',
  PackDiffers = 'pack_differs',
  TotalNotSplit = 'total_not_split',
  /** the name agrees, but the price per kg / l / piece is over 30x off typical */
  PriceOutlier = 'price_outlier',
  NoteNoSize = 'note_no_size',
  Note = 'note',
  LatinUnit = 'latin_unit',
}

/** Where a size reading comes from. */
export enum SizeOptionSourceEnum {
  Stored = 'stored',
  Name = 'name',
  Parser = 'parser',
}

/** One size to choose from: `value` per piece in g / ml / count. */
export interface ISizeOption {
  value: number;
  unit: string;
  packageSize: number;
  source: SizeOptionSourceEnum;
  /** the product's median price per kg / l / piece at this reading */
  pricePerUnit?: number;
  /** the category's median price per kg / l / piece */
  typicalPerUnit?: number;
  /** the only reading near the typical price, every other far off */
  suggested: boolean;
}

export interface ISizeReviewMember {
  silverProductId: string;
  chainSlug: string;
  rawString: string;
  sizeValue?: number;
  sizeUnit?: string;
  packageSize: number;
  /** median archived price */
  price?: number;
}

/** A gold product whose name states a different size than its size columns. */
export interface ISizeReview {
  goldProductId: string;
  goldName: string;
  goldNameEn?: string;
  reason: SizeReviewReasonEnum;
  sizeValue?: number;
  sizeUnit?: string;
  packageSize: number;
  options: ISizeOption[];
  members: ISizeReviewMember[];
}

/** A silver row's check against its raw text and its gold product
 *  (services/ingest/release_gold.py). The app prices only legacy and
 *  checked rows. */
export enum ListingCheckStatusEnum {
  Pending = 'pending',
  Checked = 'checked',
  Flagged = 'flagged',
  /** linked to gold before 2026-11-12, never checked by the pass */
  Legacy = 'legacy',
  /** not in gold and in an out-of-scope department (clothing, toys, ...):
   *  nothing checks it; back to pending if its category moves into scope */
  OutOfScope = 'out_of_scope',
}

/** One listing of a gold product, as the Listings / Held gold tabs show it. */
export interface IListingCheckMember {
  silverProductId: string;
  chainSlug: string;
  rawString: string;
  brandName?: string;
  categoryPath?: string;
  sizeValue?: number;
  sizeUnit?: string;
  packageSize: number;
  /** median archived price */
  price?: number;
  checkStatus: ListingCheckStatusEnum;
  /** why release_gold.py flagged it ("size_differs", "brand_not_in_raw"…) */
  blockers: string[];
}

/** A gold product with listings waiting for review: the open ones (each
 *  approved or split on its own) and the ones already shown. */
export interface IListingCheckGroup {
  goldProductId: string;
  goldName: string;
  goldNameEn?: string;
  goldBrandName?: string;
  goldCategoryPath?: string;
  goldSizeValue?: number;
  goldSizeUnit?: string;
  goldPackageSize: number;
  goldImageUrl?: string;
  /** the gold product is live; only its open listings wait */
  goldReleased: boolean;
  /** listings waiting (check pending or flagged), flagged first */
  open: IListingCheckMember[];
  /** the gold product's other listings */
  others: IListingCheckMember[];
}

/** A new gold product not released yet. */
export interface IHeldGold {
  goldProductId: string;
  goldName: string;
  goldNameEn?: string;
  imageUrl?: string;
  /** why release_gold.py holds it ("no_image", "members_not_checked"…) */
  blockers: string[];
  members: IListingCheckMember[];
}

/** one image a search found for a gold product and a person hasn't
 *  confirmed; `fileUrl` is the local copy, served at
 *  `/uploads/suggestions/...` (render through resolveAssetUrl()) */
export interface IGoldImageSuggestion {
  id: string;
  fileUrl: string;
  sourceUrl: string;
  note: string | null;
}

/** To review > Images: a gold product with its pending suggestions */
export interface IGoldImageSuggestionGroup {
  goldProductId: string;
  goldName: string;
  goldNameEn: string | null;
  chainCount: number;
  /** the raw listing names, to tell the variant and size */
  listings: string[];
  /** images the product already has, in display order (url: full URL or /uploads path) */
  currentImages: IGoldProductImage[];
  suggestions: IGoldImageSuggestion[];
}

/** POST /admin/catalog/image-suggestions/:id: the decision and the
 *  product's images after it, so the card can list (and remove) them */
export interface IImageSuggestionDecision {
  id: string;
  status: 'accepted' | 'rejected';
  images: IGoldProductImage[];
}

/** To review > Photo checks: why a photo was queued (migration 0110) */
export type TGoldImageCheckReason = 'found_for_listing' | 'brand_left';

/** a gold product's side of a photo check: the product the photo sits on,
 *  or the one the listing that left belongs to now */
export interface IGoldImageCheckProduct {
  id: string;
  name: string;
  nameEn: string | null;
  brandName: string | null;
  /** the raw listing names, to tell the variant and size */
  listings: string[];
  images: IGoldProductImage[];
}

/** To review > Photo checks: a listing left a gold product (split, unlink,
 *  move) and this photo of the product may be the listing's */
export interface IGoldImageCheck {
  id: string;
  reason: TGoldImageCheckReason;
  createdAt: string;
  image: IGoldProductImage;
  product: IGoldImageCheckProduct;
  listing: { silverProductId: string; chain: string; rawString: string; brandName: string | null };
  /** the listing's gold product now; null while it has none (the night's sync gives it one) */
  listingProduct: IGoldImageCheckProduct | null;
}

/** POST /admin/catalog/image-checks/:id */
export interface IGoldImageCheckDecision {
  id: string;
  status: 'kept' | 'removed' | 'moved';
}

/** a logo or brand image a search found, waiting for a person; `fileUrl`
 *  is the local copy at `/uploads/suggestions/...` (resolveAssetUrl()) */
export interface IBrandImageSuggestion {
  id: string;
  kind: 'logo' | 'image';
  fileUrl: string;
  sourceUrl: string;
  note: string | null;
}

/** To review > Brand images: a brand with its pending suggestions */
export interface IBrandImageSuggestionGroup {
  brandId: string;
  brandName: string;
  brandNameEn: string | null;
  websiteUrl: string | null;
  /** the brand's current logo and image (full URL or /uploads path) */
  logoUrl: string | null;
  imageUrl: string | null;
  goldCount: number;
  /** a few of its gold product names, to tell which brand this is */
  sampleProducts: string[];
  suggestions: IBrandImageSuggestion[];
}

/** POST /admin/catalog/brand-image-suggestions/:id: the decision and the
 *  brand's logo and image after it */
export interface IBrandImageSuggestionDecision {
  id: string;
  status: 'accepted' | 'rejected';
  logoUrl: string | null;
  imageUrl: string | null;
}

/** To review > Tax numbers: a number read on receipts whose chain came from
 *  the shop name; approving it finds that chain by number from then on */
export interface ITaxNumberReviewItem {
  taxNumber: string;
  chainId: string;
  chainSlug: string;
  chainName: string;
  /** the company names printed above it */
  headers: string[];
  /** different cash registers it was read from */
  registers: number;
  /** the most items one receipt shared with the chain's price list */
  matchedItems: number;
  /** only the model named the chain, never the printed name */
  isAiGuess: boolean;
  /** other chains the same number was read for */
  otherChains: string[];
  lastSeenAt: string;
}
