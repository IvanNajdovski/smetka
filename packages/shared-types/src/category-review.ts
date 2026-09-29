import type { MergeCandidateStatusEnum } from './merge-candidate';

/** Which structured-catalog table a category_review_candidates row's
 *  productId points into — there's no single FK possible since a
 *  suggestion can originate from either table (see root CLAUDE.md's
 *  medallion-architecture note on why both silver_products and
 *  catalog_products carry categoryId independently). Mirrors
 *  IBrandProduct's own 'catalog' | 'silver' split, just spelled out as
 *  real table names since this is what the reassignment UPDATE needs to
 *  target directly. */
export enum CategoryReviewProductTableEnum {
  SilverProducts = 'silver_products',
  CatalogProducts = 'catalog_products',
}

/** How much a suggestion matters, used to order and filter the review
 *  queue (2026-09-26, once the queue passed ~1,000 items):
 *  - FoodNonFood: moves a product between a food/basket department and a
 *    non-food one — decides whether it's price-compared at all;
 *  - Department: a different department on the same side of that line;
 *  - Subcategory: same department, only the subcategory differs — low
 *    stakes, the one kind the admin UI offers to approve in bulk. */
export enum CategoryReviewKindEnum {
  FoodNonFood = 'food_non_food',
  Department = 'department',
  Subcategory = 'subcategory',
}

/** Names of the departments outside the comparison scope. Mirror of
 *  services/ingest/categorize.py's OUT_OF_SCOPE_MAIN_CATEGORIES (the source
 *  of truth) — change both together. */
export const OUT_OF_SCOPE_MAIN_CATEGORY_NAMES: readonly string[] = [
  'Облека и обувки',
  'Канцелариски и училишен прибор',
  'Играчки',
  'Мебел и декор за дом',
  'Кујна и двор',
  'Автомобилски и велосипедски производи',
  'Останато',
];

/** A single flagged-and-classified suggestion: "this product is probably
 *  misfiled under currentCategory, move it to suggestedCategory" — queued
 *  by services/ingest/generate_category_suggestions.py from
 *  audit_categories.py's consistency-audit findings, reviewed by a human
 *  admin via services/api's category-review module. Never applied
 *  automatically — same detector-only philosophy as IMergeCandidate. */
export interface ICategoryReviewCandidate {
  id: string;
  productTable: CategoryReviewProductTableEnum;
  productId: string;
  /** the raw listing text at suggestion-generation time — kept alongside
   *  productId so the suggestion still reads meaningfully even if the
   *  underlying row later changes or disappears. */
  rawText: string;
  currentCategoryId: string;
  /** "Main / Sub" — the current category's own name, prefixed with its
   *  main category's name for context, same path shape a reviewer needs
   *  to judge fit (see audit_categories.py's own prompt, which shows main
   *  category context for the same reason). */
  currentCategoryPath: string;
  suggestedCategoryId: string;
  suggestedCategoryPath: string;
  /** the product's CURRENT brand (brands.canonicalName), looked up live at
   *  list time — absent when the product has no brand. Shown so a reviewer
   *  can tell "ЕТИ ЏИН" (an Eti biscuit) from gin, "Magnum" ice cream from
   *  a Mars bar, etc. */
  brandName?: string;
  kind: CategoryReviewKindEnum;
  status: MergeCandidateStatusEnum;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}
