import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { desc, eq, inArray, sql } from 'drizzle-orm';

import type { ICategoryReviewCandidate } from '@smetka/shared-types';
import { CategoryReviewKindEnum, MergeCandidateStatusEnum, OUT_OF_SCOPE_MAIN_CATEGORY_NAMES } from '@smetka/shared-types';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { brands, categories, categoryReviewCandidates, silverProducts } from '../database/schema.js';

/** "this product is probably in the wrong category, here's the suggested
 *  correct one" — the category-audit counterpart to MergeReviewService,
 *  same detector-queues/human-approves shape. Candidates are written by
 *  services/ingest/generate_category_suggestions.py from
 *  audit_categories.py's flagged outliers; this service only reviews and
 *  applies them, never generates new ones itself. */
@Injectable()
export class CategoryReviewService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  /** Pending (by default) candidates, most important first: food <-> non-food
   *  moves, then department changes, then same-department subcategory
   *  changes (newest first within each). Optionally filtered to one kind. */
  async list(
    status: MergeCandidateStatusEnum = MergeCandidateStatusEnum.Pending,
    kind?: CategoryReviewKindEnum,
  ): Promise<ICategoryReviewCandidate[]> {
    const rows = await this.db
      .select()
      .from(categoryReviewCandidates)
      .where(eq(categoryReviewCandidates.status, status))
      .orderBy(desc(categoryReviewCandidates.createdAt));
    if (rows.length === 0) {
      return [];
    }

    const infoById = await this.categoryInfo();
    const brandByProductId = await this.brandNames(rows.map((row) => row.productId));
    const candidates = rows.map((row) => ({
      id: row.id,
      productTable: row.productTable,
      productId: row.productId,
      rawText: row.rawText,
      currentCategoryId: row.currentCategoryId,
      currentCategoryPath: infoById.get(row.currentCategoryId)?.path ?? '(unknown category)',
      suggestedCategoryId: row.suggestedCategoryId,
      suggestedCategoryPath: infoById.get(row.suggestedCategoryId)?.path ?? '(unknown category)',
      brandName: brandByProductId.get(row.productId),
      kind: this.kindOf(row.currentCategoryId, row.suggestedCategoryId, infoById),
      status: row.status,
      reviewedBy: row.reviewedBy ?? undefined,
      reviewedAt: row.reviewedAt?.toISOString(),
      createdAt: row.createdAt.toISOString(),
    }));

    const order = [CategoryReviewKindEnum.FoodNonFood, CategoryReviewKindEnum.Department, CategoryReviewKindEnum.Subcategory];
    return candidates
      .filter((c) => !kind || c.kind === kind)
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  }

  /** Approves every pending same-department (Subcategory-kind) suggestion in
   *  one transaction — the low-stakes kind, so the admin can clear it in bulk
   *  and spend review time on department and food/non-food moves. Other
   *  kinds are refused on purpose: those still need a human per item. */
  async bulkApprove(kind: CategoryReviewKindEnum, reviewerId: string): Promise<{ approved: number }> {
    if (kind !== CategoryReviewKindEnum.Subcategory) {
      throw new BadRequestException('Only same-department (subcategory) suggestions can be approved in bulk');
    }
    const pending = await this.list(MergeCandidateStatusEnum.Pending, kind);
    if (pending.length === 0) {
      return { approved: 0 };
    }

    const productIdsByTarget = new Map<string, string[]>();
    for (const c of pending) {
      productIdsByTarget.set(c.suggestedCategoryId, [...(productIdsByTarget.get(c.suggestedCategoryId) ?? []), c.productId]);
    }

    await this.db.transaction(async (tx) => {
      for (const [categoryId, productIds] of productIdsByTarget) {
        // a product removed since it was queued just matches no row
        await tx
          .update(silverProducts)
          .set({ categoryId, updatedBy: reviewerId, updatedByProvider: null, updatedByModel: null })
          .where(inArray(silverProducts.id, productIds));
        await this.syncGoldCategory(tx, productIds, categoryId);
      }
      await tx
        .update(categoryReviewCandidates)
        .set({ status: MergeCandidateStatusEnum.Approved, reviewedBy: reviewerId, reviewedAt: new Date() })
        .where(inArray(categoryReviewCandidates.id, pending.map((c) => c.id)));
    });

    return { approved: pending.length };
  }

  /** Reassigns the underlying product's categoryId to the suggested one,
   *  then marks the candidate approved. Re-checks the product row still
   *  exists before reassigning — it may have been removed/merged away
   *  since this candidate was queued (same existence-recheck-before-
   *  reassigning discipline MergeReviewService.approve()/
   *  CatalogAdminService.mergeProducts() use) — approval still succeeds
   *  in that case, it just has nothing left to update.
   *
   *  Only silver_products candidates can reach here: catalog_products was
   *  dropped 2026-09-15, and every candidate that pointed into it was
   *  already approved/rejected before then (see this file's own schema.ts
   *  comment) — getPendingOrThrow() only ever returns still-pending rows,
   *  so a 'catalog_products' one can't come through this path. */
  async approve(id: string, reviewerId: string): Promise<{ id: string; status: MergeCandidateStatusEnum }> {
    const candidate = await this.getPendingOrThrow(id);

    await this.db.transaction(async (tx) => {
      const [stillExists] = await tx
        .select({ id: silverProducts.id })
        .from(silverProducts)
        .where(eq(silverProducts.id, candidate.productId));
      if (stillExists) {
        await tx
          .update(silverProducts)
          .set({ categoryId: candidate.suggestedCategoryId, updatedBy: reviewerId, updatedByProvider: null, updatedByModel: null })
          .where(eq(silverProducts.id, candidate.productId));
        await this.syncGoldCategory(tx, [candidate.productId], candidate.suggestedCategoryId);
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

  /** Gold follows silver: after moving silver products to `categoryId`, give
   *  each linked gold product the same category — but only when every silver
   *  member of that gold product now agrees, so one chain's listing can't drag
   *  a gold product away from what its other members say. Added 2026-09-27:
   *  approvals used to change silver only, and 571 gold products had drifted
   *  (mostly stuck in a non-food department, so left out of comparison). */
  private async syncGoldCategory(
    tx: Parameters<Parameters<TDrizzleDB['transaction']>[0]>[0],
    silverIds: string[],
    categoryId: string,
  ): Promise<void> {
    if (silverIds.length === 0) {
      return;
    }
    await tx.execute(sql`
      update gold_products g set category_id = ${categoryId}
      where g.id in (
        select gold_product_id from silver_products_gold_product
        where silver_product_id in (${sql.join(silverIds.map((id) => sql`${id}::uuid`), sql`, `)})
      )
      and not exists (
        select 1 from silver_products_gold_product l join silver_products sp on sp.id = l.silver_product_id
        where l.gold_product_id = g.id and sp.category_id is distinct from ${categoryId}::uuid
      )`);
  }

  private kindOf(
    currentId: string,
    suggestedId: string,
    infoById: Map<string, { path: string; department: string }>,
  ): CategoryReviewKindEnum {
    const current = infoById.get(currentId)?.department;
    const suggested = infoById.get(suggestedId)?.department;
    if (current === suggested) {
      return CategoryReviewKindEnum.Subcategory;
    }
    const outOfScope = (name?: string) => name !== undefined && OUT_OF_SCOPE_MAIN_CATEGORY_NAMES.includes(name);
    return outOfScope(current) !== outOfScope(suggested)
      ? CategoryReviewKindEnum.FoodNonFood
      : CategoryReviewKindEnum.Department;
  }

  /** id -> "Main / Sub" display path plus the department (main category)
   *  name, for every category — built once from the full (small, ~1,100-row)
   *  categories table rather than a per-row join. */
  private async categoryInfo(): Promise<Map<string, { path: string; department: string }>> {
    const rows = await this.db
      .select({ id: categories.id, name: categories.name, parentId: categories.parentId })
      .from(categories);
    const byId = new Map(rows.map((r) => [r.id, r]));

    const info = new Map<string, { path: string; department: string }>();
    for (const node of byId.values()) {
      const parent = node.parentId ? byId.get(node.parentId) : undefined;
      info.set(node.id, parent
        ? { path: `${parent.name} / ${node.name}`, department: parent.name }
        : { path: node.name, department: node.name });
    }
    return info;
  }

  /** product id -> its current brand's canonical name, for the given
   *  silver_products ids — one query for the whole page rather than a join
   *  per candidate. Products without a brand are simply absent. */
  private async brandNames(productIds: string[]): Promise<Map<string, string>> {
    if (productIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({ id: silverProducts.id, brandName: brands.canonicalName })
      .from(silverProducts)
      .innerJoin(brands, eq(brands.id, silverProducts.brandId))
      .where(inArray(silverProducts.id, productIds));
    return new Map(rows.map((r) => [r.id, r.brandName]));
  }
}
