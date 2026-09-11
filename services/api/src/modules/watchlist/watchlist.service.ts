import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, desc, eq, ne, sql } from 'drizzle-orm';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { products, userProductStats } from '../database/schema.js';

// a chain-wide daily ingest (services/ingest/run_daily.py) is the normal
// cadence, so a genuinely current product should reappear well within a
// week — anything older than this is treated as no longer available at
// that store rather than a trustworthy "current" price. See
// cheapestStores()'s own comment for the real bug this prevents.
const FRESHNESS_WINDOW_DAYS = 7;

// services/ingest/llm_match.py's backfill-brand writes this sentinel (not
// NULL) when the LLM confirms a product genuinely has no brand, so a
// future backfill run doesn't re-ask about it forever -- but it's purely
// an ingest-internal detail, so every direct-select-of-products.brand
// site (unlike CatalogAdminService.toIProduct(), the one place that
// already normalizes this) needs to map it back to null itself.
const brandColumn = sql<string | null>`nullif(${products.brand}, 'brand_missing')`;

/**
 * "Watchlist" isn't a separate table — it's every userProductStats row for
 * a user where muted = false. That column (and the "recomputed after each
 * receipt; drives notification timing" comment on the table itself) was
 * already built for exactly this before this module existed — scanning a
 * receipt auto-creates/updates the row (ReceiptsService.recomputeStats),
 * removing from the watchlist just flips muted rather than deleting
 * purchase history personal-inflation math still needs regardless of a
 * user's notification preference.
 */
@Injectable()
export class WatchlistService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async list(userId: string) {
    return this.db
      .select({
        productId: userProductStats.productId,
        canonicalName: products.canonicalName,
        canonicalNameEn: products.canonicalNameEn,
        brand: brandColumn,
        categoryId: products.categoryId,
        purchaseCount: userProductStats.purchaseCount,
        avgIntervalDays: userProductStats.avgIntervalDays,
        lastPurchasedAt: userProductStats.lastPurchasedAt,
        avgPricePaid: userProductStats.avgPricePaid,
      })
      .from(userProductStats)
      .innerJoin(products, eq(products.id, userProductStats.productId))
      .where(and(eq(userProductStats.userId, userId), eq(userProductStats.muted, false)))
      .orderBy(desc(userProductStats.lastPurchasedAt));
  }

  async remove(userId: string, productId: string) {
    const result = await this.setMuted(userId, productId, true);
    if (!result) {
      throw new NotFoundException('Product is not in this user’s purchase history');
    }
    return result;
  }

  async restore(userId: string, productId: string) {
    const result = await this.setMuted(userId, productId, false);
    if (!result) {
      throw new NotFoundException('Product is not in this user’s purchase history');
    }
    return result;
  }

  private async setMuted(userId: string, productId: string, muted: boolean) {
    const [row] = await this.db
      .update(userProductStats)
      .set({ muted, updatedAt: new Date() })
      .where(and(eq(userProductStats.userId, userId), eq(userProductStats.productId, productId)))
      .returning();
    return row;
  }

  /**
   * Per-store total cost of buying the user's (un-muted) watchlist there —
   * "where is my usual basket cheapest overall," the core comparison idea
   * from docs/SPEC.md, scoped to what this user actually buys instead of
   * a generic basket. Only the LATEST in-stock observation per
   * (store, product) counts — a raw DISTINCT ON is the clean way to
   * express that in Postgres, not easily expressed as a plain Drizzle
   * query-builder chain. A store missing some watchlist items still shows
   * up (itemsMatched < itemsTotal) rather than being silently excluded —
   * the caller decides whether a partial basket is still useful, this
   * endpoint doesn't hide the gap.
   */
  async cheapestStores(userId: string, categoryId?: string) {
    const watchlist = await this.db
      .select({ productId: userProductStats.productId })
      .from(userProductStats)
      .innerJoin(products, eq(products.id, userProductStats.productId))
      .where(
        and(
          eq(userProductStats.userId, userId),
          eq(userProductStats.muted, false),
          categoryId ? eq(products.categoryId, categoryId) : undefined,
        ),
      );
    const productIds = watchlist.map((w) => w.productId);
    if (productIds.length === 0) {
      return [];
    }

    const rows = await this.db.execute<{
      store_id: string;
      store_name: string;
      chain_id: string;
      total: string;
      items_matched: number;
    }>(sql`
      select s.id as store_id, s.name as store_name, s.chain_id as chain_id,
             sum(latest.price) as total, count(*)::int as items_matched
      from (
        select distinct on (po.store_id, po.product_id)
          po.store_id, po.product_id, po.price
        from price_observations po
        where po.product_id in ${productIds}
          and po.in_stock = true
          -- a product not re-observed in a while is stale, not current —
          -- real bug class found live 2026-08-31 comparing against
          -- pazarluk.mk (a stale fresh-strawberry listing, out of season):
          -- without this cutoff, DISTINCT ON ... ORDER BY observed_on desc
          -- happily returns whatever the LATEST observation ever was, no
          -- matter how old, and confidently presents it as a current price.
          -- CURRENT_TIMESTAMP, not a value bound once per request, so a
          -- long-lived connection/prepared statement can't pin this to a
          -- stale "now" — see FRESHNESS_WINDOW_DAYS below.
          and po.observed_on >= current_timestamp - make_interval(days => ${FRESHNESS_WINDOW_DAYS})
        order by po.store_id, po.product_id, po.observed_on desc
      ) latest
      join stores s on s.id = latest.store_id
      group by s.id, s.name, s.chain_id
      order by total asc
    `);

    return Array.from(rows).map((row) => ({
      storeId: row.store_id,
      storeName: row.store_name,
      chainId: row.chain_id,
      total: Number(row.total),
      itemsMatched: row.items_matched,
      itemsTotal: productIds.length,
    }));
  }

  /** other products in the same subcategory, not already on this user's
   *  watchlist — a lightweight "you could also consider" surface, not a
   *  real recommendation engine (no ranking beyond category membership
   *  yet; revisit once there's usage data to rank by). */
  async similar(userId: string, productId: string, limit = 10) {
    const [target] = await this.db
      .select({ categoryId: products.categoryId })
      .from(products)
      .where(eq(products.id, productId));
    if (!target?.categoryId) {
      return [];
    }

    const watchlisted = this.db
      .select({ productId: userProductStats.productId })
      .from(userProductStats)
      .where(and(eq(userProductStats.userId, userId), eq(userProductStats.muted, false)));

    return this.db
      .select({
        id: products.id,
        canonicalName: products.canonicalName,
        canonicalNameEn: products.canonicalNameEn,
        brand: brandColumn,
      })
      .from(products)
      .where(
        and(
          eq(products.categoryId, target.categoryId),
          ne(products.id, productId),
          sql`${products.id} not in ${watchlisted}`,
        ),
      )
      .limit(limit);
  }
}
