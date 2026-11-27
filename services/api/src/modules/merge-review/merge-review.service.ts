import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { eq, inArray, sql } from 'drizzle-orm';

import type { IGoldProductWithMembers, IMergeCandidateWithMembers, IPage } from '@smetka/shared-types';
import type { TReviewQueueQuery } from '@smetka/validation';
import { MergeCandidateStatusEnum } from '@smetka/shared-types';
import { pageTotal } from '../../common/utils/page.utils.js';
import { CatalogAdminService } from '../catalog-admin/catalog-admin.service.js';
import { goldSearch } from '../gold-admin/gold-admin.service.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { chains, goldMergeCandidateMembers, goldMergeCandidates, silverProducts, silverProductsGoldProduct } from '../database/schema.js';

@Injectable()
export class MergeReviewService {
  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly catalogAdminService: CatalogAdminService,
  ) {}

  /** To review -> Duplicates: pending candidates with 2+ members left,
   *  surest first (services/ingest/find_gold_duplicates.py's score), paged
   *  in SQL. `search` matches any member's names, brand, listings or
   *  barcode; `chain` keeps candidates with a member listed at that chain. */
  async pending(q: TReviewQueueQuery): Promise<IPage<IMergeCandidateWithMembers>> {
    const search = goldSearch(q.search);
    const rows = await this.db.execute<{ id: string; total_count: number }>(sql`
      select c.id, count(*) over () as total_count
      from gold_merge_candidates c
      where c.status = 'pending'
        and (select count(*) from gold_merge_candidate_members m where m.merge_candidate_id = c.id) >= 2
        ${search ? sql`and exists (select 1 from gold_merge_candidate_members m join gold_products g on g.id = m.gold_product_id
            left join brands b on b.id = g.brand_id where m.merge_candidate_id = c.id and ${search})` : sql``}
        ${q.chain ? sql`and exists (select 1 from gold_merge_candidate_members m
            join silver_products_gold_product l on l.gold_product_id = m.gold_product_id
            join silver_products s on s.id = l.silver_product_id join chains ch on ch.id = s.chain_id
            where m.merge_candidate_id = c.id and ch.slug = ${q.chain})` : sql``}
      order by c.score desc nulls last, c.created_at, c.id
      limit ${q.limit} offset ${q.offset}
    `);
    const ids = [...rows].map((r) => r.id);
    const total = await pageTotal(rows, q.offset, () => this.pending({ ...q, offset: 0, limit: 1 }));
    if (!ids.length) return { items: [], total };
    const byId = new Map((await this.list(MergeCandidateStatusEnum.Pending, ids)).map((c) => [c.id, c]));
    const items = ids.map((id) => byId.get(id)).filter((c): c is NonNullable<typeof c> => c !== undefined);
    return { items: items as unknown as IMergeCandidateWithMembers[], total };
  }

  async list(status: MergeCandidateStatusEnum = MergeCandidateStatusEnum.Pending, onlyIds?: string[]) {
    const candidates = await this.db
      .select()
      .from(goldMergeCandidates)
      .where(onlyIds ? inArray(goldMergeCandidates.id, onlyIds) : eq(goldMergeCandidates.status, status))
      .orderBy(goldMergeCandidates.createdAt);
    if (candidates.length === 0) {
      return [];
    }

    const candidateIds = candidates.map((c) => c.id);
    const memberRows = await this.db
      .select({
        mergeCandidateId: goldMergeCandidateMembers.mergeCandidateId,
        goldProductId: goldMergeCandidateMembers.goldProductId,
      })
      .from(goldMergeCandidateMembers)
      .where(inArray(goldMergeCandidateMembers.mergeCandidateId, candidateIds));

    // "gold product + its per-chain raw aliases + latest price" — the raw
    // text is what a reviewer actually needs to judge a merge by, since
    // canonicalName is already-normalized and can paper over a real
    // difference (see MergeCandidateCard's UI). Shared with catalog-admin's
    // product listings — see IGoldProductWithMembers.
    const hydrated = await this.catalogAdminService.hydrateGoldProducts(
      memberRows.map((row) => row.goldProductId),
    );

    const membersByCandidate = new Map<string, IGoldProductWithMembers[]>();
    for (const row of memberRows) {
      const product = hydrated.get(row.goldProductId);
      if (!product) continue; // dangling member — see the filter below
      const list = membersByCandidate.get(row.mergeCandidateId) ?? [];
      list.push(product);
      membersByCandidate.set(row.mergeCandidateId, list);
    }

    // a member's gold_merge_candidate_members row cascade-deletes when its
    // gold product is deleted by an UNRELATED merge (this candidate's own
    // approve/reject, another candidate's approve, or build_gold_products.py
    // running independently in the background) — nothing updates this
    // candidate's own status when that happens, so it can end up
    // "pending" with 0 or 1 members left: unreviewable, or nothing left
    // to merge against. Real dangling rows found live 2026-09-02 for the
    // old products-table equivalent of this table — filter them out here
    // rather than showing a broken card; they're cheap to skip, not worth
    // a DB migration to keep in sync automatically.
    return candidates
      .map((candidate) => ({
        ...candidate,
        members: membersByCandidate.get(candidate.id) ?? [],
      }))
      .filter((candidate) => candidate.members.length >= 2);
  }

  /** Reassigns every OTHER selected member's silver_products_gold_product
   *  rows onto keeperGoldProductId, then deletes those members — via
   *  CatalogAdminService.mergeGoldProducts(), a direct port of
   *  services/ingest/build_gold_products.py's own apply_gold_merge(),
   *  including its existence-recheck-before-reassigning guard (a member
   *  could in theory already be gone if two candidates overlapped).
   *
   *  memberGoldProductIds is a REVIEWER-CHOSEN SUBSET of the candidate's
   *  full member list, not necessarily all of it — a candidate can have
   *  more than 2 members, and they don't always all belong in one merge
   *  (e.g. 4 products sharing identical text can really be 2 distinct real
   *  products, 2 duplicates each). Anything in the candidate but NOT in
   *  memberGoldProductIds is left completely untouched — still a separate
   *  gold product, not merged, not deleted. */
  async approve(
    candidateId: string,
    keeperGoldProductId: string,
    memberGoldProductIds: string[],
    reviewerId: string,
  ) {
    const candidate = await this.getPendingOrThrow(candidateId);
    const allMemberIds = await this.memberGoldProductIds(candidateId);
    const allMemberIdSet = new Set(allMemberIds);

    const invalidIds = memberGoldProductIds.filter((id) => !allMemberIdSet.has(id));
    if (invalidIds.length > 0) {
      throw new BadRequestException('memberGoldProductIds must all be members of this candidate');
    }
    if (!memberGoldProductIds.includes(keeperGoldProductId)) {
      throw new BadRequestException('keeperGoldProductId must be one of the selected memberGoldProductIds');
    }

    // other pending candidates naming a product about to be merged away
    // would lose that member (the FK cascades) and drop out of the queue:
    // point them at the keeper instead, unless the keeper is already there
    const mergedAway = memberGoldProductIds.filter((id) => id !== keeperGoldProductId);
    await this.db.execute(sql`
      update gold_merge_candidate_members m set gold_product_id = ${keeperGoldProductId}
      from gold_merge_candidates c
      where c.id = m.merge_candidate_id and c.status = 'pending' and c.id <> ${candidate.id}
        and m.gold_product_id in ${mergedAway}
        and not exists (select 1 from gold_merge_candidate_members k
                        where k.merge_candidate_id = m.merge_candidate_id and k.gold_product_id = ${keeperGoldProductId})
    `);

    // the actual reassign-then-delete transaction is shared with
    // catalog-admin's ad hoc merge endpoint — see
    // CatalogAdminService.mergeGoldProducts() for the existence-recheck-
    // before-reassigning guard (a member could in theory already be gone
    // if two candidates overlapped).
    await this.catalogAdminService.mergeGoldProducts(keeperGoldProductId, memberGoldProductIds);

    await this.db
      .update(goldMergeCandidates)
      .set({
        status: MergeCandidateStatusEnum.Approved,
        keeperGoldProductId,
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
      })
      .where(eq(goldMergeCandidates.id, candidate.id));

    return { id: candidate.id, status: MergeCandidateStatusEnum.Approved, keeperGoldProductId };
  }

  async reject(candidateId: string, reviewerId: string) {
    const candidate = await this.getPendingOrThrow(candidateId);
    await this.db
      .update(goldMergeCandidates)
      .set({
        status: MergeCandidateStatusEnum.Rejected,
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
      })
      .where(eq(goldMergeCandidates.id, candidate.id));
    return { id: candidate.id, status: MergeCandidateStatusEnum.Rejected };
  }

  /** audit view for a gold product (already-merged or not): every raw
   *  per-chain string currently attached to it via its silver_products
   *  members. A merge reassigns silver_products_gold_product rows rather
   *  than deleting them, so this is enough to eyeball whether a past merge
   *  was correct — no separate merge-log table needed. */
  async productAliases(goldProductId: string) {
    return this.db
      .select({
        id: silverProductsGoldProduct.id,
        chainId: silverProducts.chainId,
        chainSlug: chains.slug,
        chainName: chains.name,
        rawString: silverProducts.rawString,
        chainSku: silverProducts.chainSku,
        confidence: silverProductsGoldProduct.confidence,
        source: silverProductsGoldProduct.source,
      })
      .from(silverProductsGoldProduct)
      .innerJoin(silverProducts, eq(silverProducts.id, silverProductsGoldProduct.silverProductId))
      .innerJoin(chains, eq(chains.id, silverProducts.chainId))
      .where(eq(silverProductsGoldProduct.goldProductId, goldProductId));
  }

  private async getPendingOrThrow(candidateId: string) {
    const [candidate] = await this.db
      .select()
      .from(goldMergeCandidates)
      .where(eq(goldMergeCandidates.id, candidateId));
    if (!candidate) {
      throw new NotFoundException('Merge candidate not found');
    }
    if (candidate.status !== MergeCandidateStatusEnum.Pending) {
      throw new BadRequestException(`Merge candidate is already ${candidate.status}`);
    }
    return candidate;
  }

  private async memberGoldProductIds(candidateId: string): Promise<string[]> {
    const rows = await this.db
      .select({ goldProductId: goldMergeCandidateMembers.goldProductId })
      .from(goldMergeCandidateMembers)
      .where(eq(goldMergeCandidateMembers.mergeCandidateId, candidateId));
    return rows.map((r) => r.goldProductId);
  }
}
