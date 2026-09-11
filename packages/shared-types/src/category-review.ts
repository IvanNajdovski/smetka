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
  status: MergeCandidateStatusEnum;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}
