import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, eq, inArray, ne, sql } from 'drizzle-orm';


import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { brands, goldProducts, silverProducts, silverProductsGoldProduct, userProductStats } from '../database/schema.js';

// a chain-wide daily ingest (services/ingest/run_daily.py) is the normal
// cadence, so a genuinely current product should reappear well within a
// week — anything older than this is treated as no longer available at
// that store rather than a trustworthy "current" price. See
// cheapestStores()'s own comment for the real bug this prevents.
const FRESHNESS_WINDOW_DAYS = 7;

/**
 * "Watchlist" isn't a separate table — it's every userProductStats row for
 * a user where muted = false. That column (and the "recomputed after each
 * receipt; drives notification timing" comment on the table itself) was
 * already built for exactly this before this module existed — scanning a
 * receipt auto-creates/updates the row (ReceiptsService.recomputeStats),
 * removing from the watchlist just flips muted rather than deleting
 * purchase history personal-inflation math still needs regardless of a
 * user's notification preference.
 *
 * Keyed on goldProducts, not silverProducts: a user's own purchase history
 * needs to be chain-agnostic (the same real product bought at two
 * different chains must count as the same product), which is exactly what
 * the gold layer represents — see userProductStats.goldProductId's own
 * schema comment.
 */
@Injectable()
export class WatchlistService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async list(userId: string) {
    return this.db
      .select({
        goldProductId: userProductStats.goldProductId,
        canonicalName: goldProducts.canonicalName,
        canonicalNameEn: goldProducts.canonicalNameEn,
        brand: brands.canonicalName,
        categoryId: goldProducts.categoryId,
        purchaseCount: userProductStats.purchaseCount,
        avgIntervalDays: userProductStats.avgIntervalDays,
        lastPurchasedAt: userProductStats.lastPurchasedAt,
        avgPricePaid: userProductStats.avgPricePaid,
      })
      .from(userProductStats)
      .innerJoin(goldProducts, eq(goldProducts.id, userProductStats.goldProductId))
      .leftJoin(brands, eq(brands.id, goldProducts.brandId))
      .where(and(eq(userProductStats.userId, userId), eq(userProductStats.muted, false)))
      // followed but never bought (no purchase date) last
      .orderBy(sql`${userProductStats.lastPurchasedAt} desc nulls last`);
  }

  /** followed products whose notifications are off (the bell on My products) */
  async quietIds(userId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: userProductStats.goldProductId })
      .from(userProductStats)
      .where(
        and(eq(userProductStats.userId, userId), eq(userProductStats.muted, false), eq(userProductStats.notify, false)),
      );
    return rows.map((r) => r.id);
  }

  /** turns a followed product's notifications on or off */
  async setNotify(userId: string, goldProductId: string, notify: boolean) {
    const [row] = await this.db
      .update(userProductStats)
      .set({ notify, updatedAt: new Date() })
      .where(and(eq(userProductStats.userId, userId), eq(userProductStats.goldProductId, goldProductId)))
      .returning({ goldProductId: userProductStats.goldProductId, notify: userProductStats.notify });
    if (!row) throw new NotFoundException('Not on your products');
    return row;
  }

  async ids(userId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: userProductStats.goldProductId })
      .from(userProductStats)
      .where(and(eq(userProductStats.userId, userId), eq(userProductStats.muted, false)));
    return rows.map((r) => r.id);
  }

  /**
   * Following a product from a card: a stats row with no purchases yet
   * (a later receipt fills the counts in, see ReceiptsService), or an
   * existing muted row unmuted. `quiet` (a scanned receipt's product) starts
   * it with the bell off; one already followed keeps its bell.
   */
  async follow(userId: string, goldProductId: string, notify?: boolean, quiet = false) {
    // A plain follow (including Undo) preserves an existing notification preference.
    const preference = notify === undefined ? {} : { notify };
    const isQuiet = quiet && notify === undefined;
    const [gold] = await this.db.select({ id: goldProducts.id }).from(goldProducts).where(eq(goldProducts.id, goldProductId));
    if (!gold) throw new NotFoundException('Gold product not found');
    const [row] = await this.db
      .insert(userProductStats)
      .values({ userId, goldProductId, muted: false, ...(isQuiet ? { notify: false } : preference) })
      .onConflictDoUpdate({
        target: [userProductStats.userId, userProductStats.goldProductId],
        set: {
          muted: false,
          ...(isQuiet ? { notify: sql`${userProductStats.notify} and not ${userProductStats.muted}` } : preference),
          updatedAt: new Date(),
        },
      })
      .returning({ goldProductId: userProductStats.goldProductId, muted: userProductStats.muted });
    return row;
  }

  async remove(userId: string, goldProductId: string) {
    const result = await this.setMuted(userId, goldProductId, true);
    if (!result) {
      throw new NotFoundException('Product is not in this user’s purchase history');
    }
    return result;
  }

  async restore(userId: string, goldProductId: string) {
    const result = await this.setMuted(userId, goldProductId, false);
    if (!result) {
      throw new NotFoundException('Product is not in this user’s purchase history');
    }
    return result;
  }

  private async setMuted(userId: string, goldProductId: string, muted: boolean) {
    const [row] = await this.db
      .update(userProductStats)
      .set({ muted, updatedAt: new Date() })
      .where(
        and(
          eq(userProductStats.userId, userId),
          eq(userProductStats.goldProductId, goldProductId),
        ),
      )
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
   *
   * raw_products only carries a silverProductId, not a goldProductId —
   * there's no direct column to filter by gold id. Each watchlisted gold
   * product's member silver rows are resolved first
   * (silverProductsGoldProduct), then the listings' price spans are
   * filtered by that set and mapped back up to its gold product via an
   * inline VALUES table. A store belongs to
   * exactly one chain, and a chain contributes at most one silver member
   * per gold product (silverProducts is unique on (chainId, rawString)),
   * so DISTINCT ON (store_id, gold_id) is safe — a store can't match two
   * different silver rows of the same gold product.
   */
  async cheapestStores(userId: string, categoryId?: string) {
    const watchlist = await this.db
      .select({ goldProductId: userProductStats.goldProductId })
      .from(userProductStats)
      .innerJoin(goldProducts, eq(goldProducts.id, userProductStats.goldProductId))
      .where(
        and(
          eq(userProductStats.userId, userId),
          eq(userProductStats.muted, false),
          categoryId ? eq(goldProducts.categoryId, categoryId) : undefined,
        ),
      );
    const goldProductIds = watchlist.map((w) => w.goldProductId);
    if (goldProductIds.length === 0) {
      return [];
    }

    const members = await this.db
      .select({
        silverProductId: silverProductsGoldProduct.silverProductId,
        goldProductId: silverProductsGoldProduct.goldProductId,
      })
      .from(silverProductsGoldProduct)
      .innerJoin(silverProducts, eq(silverProducts.id, silverProductsGoldProduct.silverProductId))
      .where(
        and(
          inArray(silverProductsGoldProduct.goldProductId, goldProductIds),
          // a listing that joined after release waits for review
          // (services/ingest/release_gold.py): legacy or checked only
          inArray(silverProducts.checkStatus, ['legacy', 'checked']),
        ),
      );
    if (members.length === 0) {
      // no member is silver-resolved yet for any watchlisted gold product
      // (silverProducts currently only covers Vero+KAM) — nothing to price
      return [];
    }

    const mapValues = sql.join(
      members.map((m) => sql`(${m.silverProductId}::uuid, ${m.goldProductId}::uuid)`),
      sql`, `,
    );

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
        select distinct on (ps.store_no, map.gold_id)
          st.id as store_id, map.gold_id, pp.price
        from raw_products r
        join (values ${mapValues}) as map(silver_id, gold_id) on map.silver_id = r.silver_product_id
        join prices pp on pp.raw_product_id = r.id
        join price_stores ps on ps.price_id = pp.id
        join stores st on st.store_no = ps.store_no
        join chains c on c.id = st.chain_id
        -- Vero marks products "Не" that its stores sell (services/ingest
        -- CLAUDE.md, Availability), so its in_stock = false isn't "not sold";
        -- excluded stores (Vero's Џамбо toy/decor shops) aren't compared
        where (pp.in_stock = true or c.slug = 'vero') and not r.short_dated and not r.reduced
          and not st.excluded_from_comparison
          -- a product not re-observed in a while is stale, not current —
          -- real bug class found live 2026-08-31 comparing against
          -- pazarluk.mk (a stale fresh-strawberry listing, out of season):
          -- without this cutoff, DISTINCT ON ... ORDER BY last_seen desc
          -- happily returns whatever the LATEST observation ever was, no
          -- matter how old, and confidently presents it as a current price.
          -- CURRENT_TIMESTAMP, not a value bound once per request, so a
          -- long-lived connection/prepared statement can't pin this to a
          -- stale "now" — see FRESHNESS_WINDOW_DAYS below.
          and (ps.last_seen::timestamp at time zone 'UTC') >= current_timestamp - make_interval(days => ${FRESHNESS_WINDOW_DAYS})
        order by ps.store_no, map.gold_id, ps.last_seen desc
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
      itemsTotal: goldProductIds.length,
    }));
  }

  /** other products in the same subcategory, not already on this user's
   *  watchlist — a lightweight "you could also consider" surface, not a
   *  real recommendation engine (no ranking beyond category membership
   *  yet; revisit once there's usage data to rank by). */
  async similar(userId: string, goldProductId: string, limit = 10) {
    const [target] = await this.db
      .select({ categoryId: goldProducts.categoryId })
      .from(goldProducts)
      .where(eq(goldProducts.id, goldProductId));
    if (!target?.categoryId) {
      return [];
    }

    const watchlisted = this.db
      .select({ goldProductId: userProductStats.goldProductId })
      .from(userProductStats)
      .where(and(eq(userProductStats.userId, userId), eq(userProductStats.muted, false)));

    return this.db
      .select({
        id: goldProducts.id,
        canonicalName: goldProducts.canonicalName,
        canonicalNameEn: goldProducts.canonicalNameEn,
        brand: brands.canonicalName,
      })
      .from(goldProducts)
      .leftJoin(brands, eq(brands.id, goldProducts.brandId))
      .where(
        and(
          eq(goldProducts.categoryId, target.categoryId),
          ne(goldProducts.id, goldProductId),
          // pending products aren't complete yet (services/ingest/release_gold.py)
          eq(goldProducts.status, 'released'),
          sql`${goldProducts.id} not in ${watchlisted}`,
        ),
      )
      .limit(limit);
  }
}
