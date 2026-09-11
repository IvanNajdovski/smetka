import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { desc, eq } from 'drizzle-orm';

import type { ICategoryReviewCandidate } from '@smetka/shared-types';
import { CategoryReviewProductTableEnum, MergeCandidateStatusEnum } from '@smetka/shared-types';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { catalogProducts, categories, categoryReviewCandidates, silverProducts } from '../database/schema.js';

/** "this product is probably in the wrong category, here's the suggested
 *  correct one" — the category-audit counterpart to MergeReviewService,
 *  same detector-queues/human-approves shape. Candidates are written by
 *  services/ingest/generate_category_suggestions.py from
 *  audit_categories.py's flagged outliers; this service only reviews and
 *  applies them, never generates new ones itself. */
@Injectable()
export class CategoryReviewService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async list(status: MergeCandidateStatusEnum = MergeCandidateStatusEnum.Pending): Promise<ICategoryReviewCandidate[]> {
    const rows = await this.db
      .select()
      .from(categoryReviewCandidates)
      .where(eq(categoryReviewCandidates.status, status))
      .orderBy(desc(categoryReviewCandidates.createdAt));
    if (rows.length === 0) {
      return [];
    }

    const pathById = await this.categoryPaths();

    return rows.map((row) => ({
      id: row.id,
      productTable: row.productTable,
      productId: row.productId,
      rawText: row.rawText,
      currentCategoryId: row.currentCategoryId,
      currentCategoryPath: pathById.get(row.currentCategoryId) ?? '(unknown category)',
      suggestedCategoryId: row.suggestedCategoryId,
      suggestedCategoryPath: pathById.get(row.suggestedCategoryId) ?? '(unknown category)',
      status: row.status,
      reviewedBy: row.reviewedBy ?? undefined,
      reviewedAt: row.reviewedAt?.toISOString(),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /** Reassigns the underlying product's categoryId to the suggested one,
   *  then marks the candidate approved. Re-checks the product row still
   *  exists in its recorded table before reassigning — it may have been
   *  removed/merged away since this candidate was queued (same
   *  existence-recheck-before-reassigning discipline
   *  MergeReviewService.approve()/CatalogAdminService.mergeProducts() use)
   *  — approval still succeeds in that case, it just has nothing left to
   *  update. */
  async approve(id: string, reviewerId: string): Promise<{ id: string; status: MergeCandidateStatusEnum }> {
    const candidate = await this.getPendingOrThrow(id);

    await this.db.transaction(async (tx) => {
      if (candidate.productTable === CategoryReviewProductTableEnum.SilverProducts) {
        const [stillExists] = await tx
          .select({ id: silverProducts.id })
          .from(silverProducts)
          .where(eq(silverProducts.id, candidate.productId));
        if (stillExists) {
          await tx
            .update(silverProducts)
            .set({ categoryId: candidate.suggestedCategoryId })
            .where(eq(silverProducts.id, candidate.productId));
        }
      } else {
        const [stillExists] = await tx
          .select({ id: catalogProducts.id })
          .from(catalogProducts)
          .where(eq(catalogProducts.id, candidate.productId));
        if (stillExists) {
          await tx
            .update(catalogProducts)
            .set({ categoryId: candidate.suggestedCategoryId })
            .where(eq(catalogProducts.id, candidate.productId));
        }
      }

      await tx
        .update(categoryReviewCandidates)
        .set({ status: MergeCandidateStatusEnum.Approved, reviewedBy: reviewerId, reviewedAt: new Date() })
        .where(eq(categoryReviewCandidates.id, id));
    });

    return { id, status: MergeCandidateStatusEnum.Approved };
  }

  async reject(id: string, reviewerId: string): Promise<{ id: string; status: MergeCandidateStatusEnum }> {
    await this.getPendingOrThrow(id);
    await this.db
      .update(categoryReviewCandidates)
      .set({ status: MergeCandidateStatusEnum.Rejected, reviewedBy: reviewerId, reviewedAt: new Date() })
      .where(eq(categoryReviewCandidates.id, id));
    return { id, status: MergeCandidateStatusEnum.Rejected };
  }

  private async getPendingOrThrow(id: string) {
    const [row] = await this.db.select().from(categoryReviewCandidates).where(eq(categoryReviewCandidates.id, id));
    if (!row) {
      throw new NotFoundException('Category review candidate not found');
    }
    if (row.status !== MergeCandidateStatusEnum.Pending) {
      throw new BadRequestException(`Category review candidate is already ${row.status}`);
    }
    return row;
  }

  /** id -> "Main / Sub" display path for every category, built once from
   *  the full (small, ~1500-row) categories table rather than a per-row
   *  join — cheaper and simpler than joining categories twice (current +
   *  suggested) per candidate row. */
  private async categoryPaths(): Promise<Map<string, string>> {
    const rows = await this.db
      .select({ id: categories.id, name: categories.name, parentId: categories.parentId })
      .from(categories);
    const byId = new Map(rows.map((r) => [r.id, r]));

    const paths = new Map<string, string>();
    for (const node of byId.values()) {
      if (!node.parentId) {
        paths.set(node.id, node.name);
        continue;
      }
      const parent = byId.get(node.parentId);
      paths.set(node.id, parent ? `${parent.name} / ${node.name}` : node.name);
    }
    return paths;
  }
}
