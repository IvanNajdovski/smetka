import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { eq, inArray } from 'drizzle-orm';

import type { IProductWithAliases } from '@smetka/shared-types';
import { MergeCandidateStatusEnum } from '@smetka/shared-types';
import { CatalogAdminService } from '../catalog-admin/catalog-admin.service.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { chains, mergeCandidateMembers, mergeCandidates, productAliases } from '../database/schema.js';

@Injectable()
export class MergeReviewService {
  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly catalogAdminService: CatalogAdminService,
  ) {}

  async list(status: MergeCandidateStatusEnum = MergeCandidateStatusEnum.Pending) {
    const candidates = await this.db
      .select()
      .from(mergeCandidates)
      .where(eq(mergeCandidates.status, status))
      .orderBy(mergeCandidates.createdAt);
    if (candidates.length === 0) {
      return [];
    }

    const candidateIds = candidates.map((c) => c.id);
    const memberRows = await this.db
      .select({
        mergeCandidateId: mergeCandidateMembers.mergeCandidateId,
        productId: mergeCandidateMembers.productId,
      })
      .from(mergeCandidateMembers)
      .where(inArray(mergeCandidateMembers.mergeCandidateId, candidateIds));

    // "product + its per-chain raw aliases + latest price" — the raw text
    // is what a reviewer actually needs to judge a merge by, since
    // canonicalName is already-normalized and can paper over a real
    // difference (see MergeCandidateCard's UI). Shared with catalog-admin's
    // product listings — see IProductWithAliases.
    const hydrated = await this.catalogAdminService.hydrateProducts(memberRows.map((row) => row.productId));

    const membersByCandidate = new Map<string, IProductWithAliases[]>();
    for (const row of memberRows) {
      const product = hydrated.get(row.productId);
      if (!product) continue; // dangling member — see the filter below
      const list = membersByCandidate.get(row.mergeCandidateId) ?? [];
      list.push(product);
      membersByCandidate.set(row.mergeCandidateId, list);
    }

    // a member's merge_candidate_members row cascade-deletes when its
    // product is deleted by an UNRELATED merge (this candidate's own
    // approve/reject, another candidate's approve, or cross_chain_merge.py
    // running independently in the background) — nothing updates this
    // candidate's own status when that happens, so it can end up
    // "pending" with 0 or 1 members left: unreviewable, or nothing left
    // to merge against. Real dangling rows found live 2026-09-02 (32 of
    // 38 pending fuzzy_suggestion candidates, after cross_chain_merge had
    // been running for a while) — filter them out here rather than
    // showing a broken card; they're cheap to skip, not worth a DB
    // migration to keep in sync automatically.
    return candidates
      .map((candidate) => ({
        ...candidate,
        members: membersByCandidate.get(candidate.id) ?? [],
      }))
      .filter((candidate) => candidate.members.length >= 2);
  }

  /** Reassigns every OTHER selected member's product_aliases/
   *  price_observations onto keeperProductId, then deletes those members —
   *  a direct TypeScript port of services/ingest/llm_match.py's
   *  apply_cross_chain_merge(), including its
   *  existence-recheck-before-reassigning guard (a member could in theory
   *  already be gone if two candidates overlapped).
   *
   *  memberProductIds is a REVIEWER-CHOSEN SUBSET of the candidate's full
   *  member list, not necessarily all of it — a candidate can have more
   *  than 2 members, and they don't always all belong in one merge (e.g. 4
   *  products sharing identical text can really be 2 distinct real
   *  products, 2 duplicates each). Anything in the candidate but NOT in
   *  memberProductIds is left completely untouched — still a separate
   *  product, not merged, not deleted. */
  async approve(
    candidateId: string,
    keeperProductId: string,
    memberProductIds: string[],
    reviewerId: string,
  ) {
    const candidate = await this.getPendingOrThrow(candidateId);
    const allMemberIds = await this.memberProductIds(candidateId);
    const allMemberIdSet = new Set(allMemberIds);

    const invalidIds = memberProductIds.filter((id) => !allMemberIdSet.has(id));
    if (invalidIds.length > 0) {
      throw new BadRequestException('memberProductIds must all be members of this candidate');
    }
    if (!memberProductIds.includes(keeperProductId)) {
      throw new BadRequestException('keeperProductId must be one of the selected memberProductIds');
    }

    // the actual reassign-then-delete transaction is shared with
    // catalog-admin's ad hoc merge endpoint — see
    // CatalogAdminService.mergeProducts() for the existence-recheck-
    // before-reassigning guard (a member could in theory already be gone
    // if two candidates overlapped).
    await this.catalogAdminService.mergeProducts(keeperProductId, memberProductIds);

    await this.db
      .update(mergeCandidates)
      .set({
        status: MergeCandidateStatusEnum.Approved,
        keeperProductId,
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
      })
      .where(eq(mergeCandidates.id, candidate.id));

    return { id: candidate.id, status: MergeCandidateStatusEnum.Approved, keeperProductId };
  }

  async reject(candidateId: string, reviewerId: string) {
    const candidate = await this.getPendingOrThrow(candidateId);
    await this.db
      .update(mergeCandidates)
      .set({
        status: MergeCandidateStatusEnum.Rejected,
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
      })
      .where(eq(mergeCandidates.id, candidate.id));
    return { id: candidate.id, status: MergeCandidateStatusEnum.Rejected };
  }

  /** audit view for a product (already-merged or not): every raw per-chain
   *  string currently attached to it. A merge reassigns product_aliases
   *  rather than deleting them, so this is enough to eyeball whether a past
   *  merge was correct — no separate merge-log table needed. */
  async productAliases(productId: string) {
    return this.db
      .select({
        id: productAliases.id,
        chainId: productAliases.chainId,
        chainSlug: chains.slug,
        chainName: chains.name,
        rawString: productAliases.rawString,
        chainSku: productAliases.chainSku,
        confidence: productAliases.confidence,
        source: productAliases.source,
      })
      .from(productAliases)
      .innerJoin(chains, eq(chains.id, productAliases.chainId))
      .where(eq(productAliases.productId, productId));
  }

  private async getPendingOrThrow(candidateId: string) {
    const [candidate] = await this.db
      .select()
      .from(mergeCandidates)
      .where(eq(mergeCandidates.id, candidateId));
    if (!candidate) {
      throw new NotFoundException('Merge candidate not found');
    }
    if (candidate.status !== MergeCandidateStatusEnum.Pending) {
      throw new BadRequestException(`Merge candidate is already ${candidate.status}`);
    }
    return candidate;
  }

  private async memberProductIds(candidateId: string): Promise<string[]> {
    const rows = await this.db
      .select({ productId: mergeCandidateMembers.productId })
      .from(mergeCandidateMembers)
      .where(eq(mergeCandidateMembers.mergeCandidateId, candidateId));
    return rows.map((r) => r.productId);
  }
}
