import type { IGoldProductWithMembers } from './gold-product';

export enum MergeCandidateSourceEnum {
  ExactDuplicate = 'exact_duplicate',
  FuzzySuggestion = 'fuzzy_suggestion',
  LlmUncertain = 'llm_uncertain',
  /** an admin merged these products ad hoc via the catalog-admin UI, not
   *  from a pre-queued detector candidate — see
   *  services/api/src/modules/catalog-admin. Row is inserted already
   *  `approved`, purely for the same audit trail (aliases reassigned, not
   *  deleted) detector-sourced merges already rely on. */
  Manual = 'manual',
}

export enum MergeCandidateStatusEnum {
  Pending = 'pending',
  Approved = 'approved',
  Rejected = 'rejected',
}

/** A group of `gold_products` rows suspected to be the same real product,
 *  queued for a human admin to approve (merge) or reject — never merged
 *  automatically. See IMergeCandidateMember for the group's members.
 *  Gold-layer successor to the old products/productAliases-based table,
 *  retired 2026-09-19 — same shape, just repointed at gold products. */
export interface IMergeCandidate {
  id: string;
  source: MergeCandidateSourceEnum;
  /** LLM reasoning or a fuzzy-score description — nullable, unused by the
   *  exact_duplicate source (no LLM/score involved), populated by the
   *  fuzzy_suggestion/llm_uncertain sources. */
  reasoning?: string;
  score?: number;
  status: MergeCandidateStatusEnum;
  /** which member survives — set by the admin at approval time, not by
   *  whatever detector created the candidate. */
  keeperProductId?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface IMergeCandidateMember {
  id: string;
  mergeCandidateId: string;
  productId: string;
}

/** GET /admin/merge-candidates' response shape — a candidate with its full
 *  member gold products hydrated in (not just their ids), each carrying
 *  its raw per-chain member string(s) alongside the generated
 *  canonicalName/canonicalNameEn, plus its latest observed price — just
 *  enough for a reviewer to sanity-check the two look like the same real
 *  item. null if the gold product has no price_observations yet. Same
 *  shape catalog-admin's product listings use — see
 *  IGoldProductWithMembers. */
export interface IMergeCandidateWithMembers extends IMergeCandidate {
  members: IGoldProductWithMembers[];
}

/** GET /admin/merge-candidates/products/:id/aliases' response shape — the
 *  audit view: every raw per-chain string currently attached to a product. */
export interface IProductAliasWithChain {
  id: string;
  chainId: string;
  chainSlug: string;
  chainName: string;
  rawString: string;
  chainSku?: string;
  confidence: number;
  source: string;
}
