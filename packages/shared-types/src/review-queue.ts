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
