import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { and, eq, inArray, ne, sql } from 'drizzle-orm';

import { ShopPlanAreaEnum } from '@smetka/shared-types';
import type {
  IShopListItem,
  IShopPlan,
  IShopPlanItem,
  IShopPlanResult,
  IShopPlanStore,
  IShopTown,
} from '@smetka/shared-types';
import type { TShopPlanInput } from '@smetka/validation';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { EXACT_GEOCODE_CONFIDENCE } from '../landing/landing.helpers.js';
import { bestPlan, distanceKm, pickRadius, shortlistPerChain } from './shop-plan.helpers.js';
import type { IShopCandidate, TStorePrices } from './shop-plan.helpers.js';
import { brands, goldProducts, silverProducts, silverProductsGoldProduct, userProductStats } from '../database/schema.js';

// a chain-wide daily ingest (services/ingest/run_daily.py) is the normal
// cadence, so a genuinely current product should reappear well within a
// week — anything older than this is treated as no longer available at
// that store rather than a trustworthy "current" price. See
// cheapestStores()'s own comment for the real bug this prevents.
const FRESHNESS_WINDOW_DAYS = 7;
// "Shop now": how far the nearby search reaches, step by step (km), and
// the most stores a plan may use
const SHOP_RADIUS_STEPS = [2, 4, 8, 15, 30] as const;
const SHOP_MAX_STORES = 3;
// stores Google lists as closed aren't somewhere to shop
const CLOSED_STATUSES = ['CLOSED_PERMANENTLY', 'CLOSED_TEMPORARILY'];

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
   * existing muted row unmuted.
   */
  async follow(userId: string, goldProductId: string) {
    const [gold] = await this.db.select({ id: goldProducts.id }).from(goldProducts).where(eq(goldProducts.id, goldProductId));
    if (!gold) throw new NotFoundException('Gold product not found');
    const [row] = await this.db
      .insert(userProductStats)
      .values({ userId, goldProductId, muted: false })
      .onConflictDoUpdate({
        target: [userProductStats.userId, userProductStats.goldProductId],
        set: { muted: false, updatedAt: new Date() },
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
        where (pp.in_stock = true or c.slug = 'vero')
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

  /** Shop now's "Select products": every product the user saved (one not
   *  released yet comes without a photo, and the site doesn't link it), with
   *  their department (the category's parent, or the category itself when
   *  it is a main one), by department then name */
  async shopList(userId: string): Promise<IShopListItem[]> {
    const rows = await this.db.execute<{
      id: string;
      name: string;
      name_en: string | null;
      image_url: string | null;
      released: boolean;
      dept_id: string | null;
      dept_name: string | null;
      dept_name_en: string | null;
      dept_name_sq: string | null;
    }>(sql`
      select g.id, g.canonical_name as name, g.canonical_name_en as name_en, g.image_url,
             g.status = 'released' as released,
             d.id as dept_id, d.name as dept_name, d.name_en as dept_name_en, t.name as dept_name_sq
      from user_product_stats u
      join gold_products g on g.id = u.gold_product_id
      left join categories c on c.id = g.category_id
      left join categories d on d.id = coalesce(c.parent_id, c.id)
      left join category_translations t on t.category_id = d.id and t.locale = 'sq'
      where u.user_id = ${userId} and not u.muted
      order by d.name nulls last, g.canonical_name`);
    return rows.map((r) => ({
      goldProductId: r.id,
      name: r.name,
      nameEn: r.name_en ?? undefined,
      imageUrl: r.released ? (r.image_url ?? undefined) : undefined,
      released: r.released,
      department: r.dept_id
        ? {
            id: r.dept_id,
            name: r.dept_name as string,
            nameEn: r.dept_name_en ?? undefined,
            nameSq: r.dept_name_sq ?? undefined,
          }
        : undefined,
    }));
  }

  /** towns with stores to shop at, most stores first ("Shop now" without a location) */
  async shopTowns(): Promise<IShopTown[]> {
    const rows = await this.db.execute<{ town: string; stores: number }>(sql`
      select st.town, count(*)::int as stores
      from stores st
      join chains ch on ch.id = st.chain_id and ch.enabled
      where st.town is not null and not st.excluded_from_comparison
        and coalesce(st.business_status, '') not in (${sql.join(CLOSED_STATUSES.map((c) => sql`${c}`), sql`, `)})
      group by st.town
      order by count(*) desc, st.town`);
    return Array.from(rows).map((r) => ({ town: r.town, stores: Number(r.stores) }));
  }

  /**
   * "Shop now": the user's followed products split over 1, 2 and 3 stores
   * (never two of one chain), each product bought only at a store whose own
   * price list has it, on that chain's latest day. Nearby: stores around
   * the user's location, the search widening until it reaches 3 chains and
   * everything findable within 30 km; else every store in the town.
   * Chains with one national list (dm, Eurofarm) price their real stores
   * (locator_only rows) from it.
   */
  async shopPlan(userId: string, input: TShopPlanInput): Promise<IShopPlanResult> {
    const nearby = input.lat !== undefined && input.lng !== undefined;
    const area = nearby ? ShopPlanAreaEnum.Nearby : ShopPlanAreaEnum.Town;
    const followed = await this.db
      .select({
        goldProductId: goldProducts.id,
        name: goldProducts.canonicalName,
        nameEn: goldProducts.canonicalNameEn,
        imageUrl: goldProducts.imageUrl,
        released: sql<boolean>`${goldProducts.status} = 'released'`,
      })
      .from(userProductStats)
      .innerJoin(goldProducts, eq(goldProducts.id, userProductStats.goldProductId))
      .where(
        and(
          eq(userProductStats.userId, userId),
          eq(userProductStats.muted, false),
          input.productIds?.length ? inArray(goldProducts.id, input.productIds) : undefined,
        ),
      );
    const empty: IShopPlanResult = { area, town: input.town, products: [], plans: [] };
    if (followed.length === 0) return empty;
    const goldIds = followed.map((f) => f.goldProductId);

    // the stores to compare, with a one-list chain's real stores
    const storeRows = await this.db.execute<{
      id: string;
      chain_id: string;
      slug: string;
      chain_name: string;
      logo_url: string | null;
      name: string;
      address: string | null;
      town: string | null;
      lat: string | null;
      lng: string | null;
      locator_only: boolean;
      one_list: boolean;
      exact: boolean;
    }>(sql`
      with last_day as (select chain_id, max(day) as day from chain_day_stores group by chain_id)
      select st.id, ch.id as chain_id, ch.slug, ch.name as chain_name, ch.logo_url, st.name, st.address, st.town,
             st.lat::text as lat, st.lng::text as lng, st.locator_only,
             st.lat is not null and coalesce(st.geocode_confidence >= ${EXACT_GEOCODE_CONFIDENCE}, true) as exact,
             coalesce(cds.stores, 0) <= 1 as one_list
      from stores st
      join chains ch on ch.id = st.chain_id and ch.enabled
      left join last_day ld on ld.chain_id = ch.id
      left join chain_day_stores cds on cds.chain_id = ch.id and cds.day = ld.day
      where not st.excluded_from_comparison
        and coalesce(st.business_status, '') not in (${sql.join(CLOSED_STATUSES.map((c) => sql`${c}`), sql`, `)})
        and ${nearby ? sql`(st.lat is not null or st.town is not null)` : sql`st.town = ${input.town ?? ''}`}`);
    const stores = Array.from(storeRows);
    // a one-list chain's list hangs on its one listed store; its locator
    // stores are where people shop. Other chains: listed stores only.
    const listStoreOf = new Map<string, string>(); // chain id -> list store id
    const allListStores = await this.db.execute<{ id: string; chain_id: string }>(sql`
      select st.id, st.chain_id from stores st
      join chain_day_stores cds on cds.chain_id = st.chain_id
        and cds.day = (select max(day) from chain_day_stores x where x.chain_id = st.chain_id) and cds.stores <= 1
      where not st.locator_only`);
    for (const r of allListStores) listStoreOf.set(r.chain_id, r.id);

    const shoppable = stores.filter((s) => (s.one_list ? s.locator_only : !s.locator_only));
    // Nearby: only exact pins give a distance (most Nominatim pins are a
    // town's centre, some in the wrong town); a store without one counts
    // when it's in the user's town, the town of the nearest exact pin
    const widest = SHOP_RADIUS_STEPS[SHOP_RADIUS_STEPS.length - 1];
    const distances = new Map<string, number>();
    let userTown: string | null = null;
    if (nearby) {
      let nearest = Infinity;
      for (const s of shoppable) {
        if (!s.exact) continue;
        const d = distanceKm(input.lat as number, input.lng as number, Number(s.lat), Number(s.lng));
        distances.set(s.id, Math.round(d * 10) / 10);
        if (d < nearest && s.town) {
          nearest = d;
          userTown = s.town;
        }
      }
      if (nearest > widest) userTown = null;
    }
    const candidates: IShopCandidate[] = [];
    for (const s of shoppable) {
      if (!nearby) {
        candidates.push({ id: s.id, chainId: s.chain_id });
      } else if (s.exact) {
        const d = distances.get(s.id) as number;
        if (d <= widest) candidates.push({ id: s.id, chainId: s.chain_id, distanceKm: d });
      } else if (userTown && s.town === userTown) {
        candidates.push({ id: s.id, chainId: s.chain_id });
      }
    }
    if (candidates.length === 0) return { ...empty, products: followed.map(toItem) };

    // each store's price per product on its chain's latest day
    const priceStoreIds = new Set<string>();
    const oneListChains = new Set(shoppable.filter((s) => s.one_list).map((s) => s.chain_id));
    for (const c of candidates) {
      priceStoreIds.add(oneListChains.has(c.chainId) ? (listStoreOf.get(c.chainId) ?? c.id) : c.id);
    }
    const priceRows = await this.db.execute<{ store_id: string; gold_id: string; price: number; regular: number | null; day: string }>(sql`
      with last_day as (select chain_id, max(day) as day from chain_day_stores group by chain_id)
      select st.id as store_id, l.gold_product_id as gold_id, min(p.price)::float as price,
             max(p.regular_price) filter (where p.is_promo and p.regular_price > p.price
                                          and (p.promo_end is null or p.promo_end::date >= ld.day))::float as regular,
             ld.day::text as day
      from silver_products_gold_product l
      join silver_products s on s.id = l.silver_product_id and s.check_status in ('legacy', 'checked')
      join raw_products r on r.silver_product_id = s.id and not r.second_class
      join prices p on p.raw_product_id = r.id and p.price > 0.2
      join price_stores ps on ps.price_id = p.id
      join stores st on st.store_no = ps.store_no
      join last_day ld on ld.chain_id = st.chain_id and ps.first_seen <= ld.day and ps.last_seen >= ld.day
      where l.gold_product_id in (${sql.join(goldIds.map((g) => sql`${g}::uuid`), sql`, `)})
        and st.id in (${sql.join([...priceStoreIds].map((id) => sql`${id}::uuid`), sql`, `)})
      group by st.id, l.gold_product_id, ld.day`);
    const listPrices: TStorePrices = new Map();
    const regulars = new Map<string, number>(); // "store|gold" -> regular price
    let day: string | undefined;
    for (const r of priceRows) {
      const m = listPrices.get(r.store_id) ?? new Map<string, number>();
      m.set(r.gold_id, Number(r.price));
      listPrices.set(r.store_id, m);
      if (r.regular !== null && Number(r.regular) > Number(r.price)) regulars.set(`${r.store_id}|${r.gold_id}`, Number(r.regular));
      if (!day || r.day > day) day = r.day;
    }
    const priceSourceOf = (c: IShopCandidate) =>
      oneListChains.has(c.chainId) ? (listStoreOf.get(c.chainId) ?? c.id) : c.id;
    const prices: TStorePrices = new Map();
    for (const c of candidates) {
      const p = listPrices.get(priceSourceOf(c));
      if (p) prices.set(c.id, p);
    }

    let pool = candidates;
    let radiusKm: number | undefined;
    if (nearby) {
      radiusKm = pickRadius(candidates, prices, SHOP_RADIUS_STEPS);
      pool = candidates.filter((c) => (c.distanceKm ?? 0) <= (radiusKm as number));
    }
    const shortlist = shortlistPerChain(pool, prices);

    const storeById = new Map(stores.map((s) => [s.id, s]));
    const candidateById = new Map(pool.map((c) => [c.id, c]));
    const followedById = new Map(followed.map((f) => [f.goldProductId, f]));
    const allCandidates = new Map(candidates.map((c) => [c.id, c]));
    // one stop: the store and the given products at its prices
    const toPlanStore = (id: string, golds: string[]): IShopPlanStore => {
      const s = storeById.get(id)!;
      const c = allCandidates.get(id)!;
      const items: IShopPlanItem[] = golds.map((g) => ({
        ...toItem(followedById.get(g)!),
        price: prices.get(id)?.get(g),
        regularPrice: regulars.get(`${priceSourceOf(c)}|${g}`),
      }));
      items.sort((a, b) => a.name.localeCompare(b.name));
      return {
        storeId: id,
        name: s.name,
        address: s.address ?? undefined,
        town: s.town ?? undefined,
        // an approximate pin isn't a place to send anyone
        lat: s.exact ? Number(s.lat) : undefined,
        lng: s.exact ? Number(s.lng) : undefined,
        distanceKm: c.distanceKm,
        chain: { id: s.chain_id, slug: s.slug, name: s.chain_name, logoUrl: s.logo_url ?? undefined },
        subtotal: Math.round(items.reduce((t, i) => t + (i.price ?? 0), 0) * 100) / 100,
        foundCount: prices.get(id)?.size ?? 0,
        items,
        offers: [...(prices.get(id) ?? [])].map(([g, price]) => ({
          goldProductId: g,
          price,
          regularPrice: regulars.get(`${priceSourceOf(c)}|${g}`),
        })),
      };
    };
    const plans: IShopPlan[] = [];
    for (let k = 1; k <= SHOP_MAX_STORES; k++) {
      const picked = bestPlan(shortlist, prices, goldIds, k);
      if (!picked) {
        plans.push({ maxStores: k, total: 0, stores: [], missing: followed.map(toItem) });
        continue;
      }
      const planStores: IShopPlanStore[] = picked.storeIds.map((id) => {
        const golds = [...picked.assignment].filter(([, sid]) => sid === id).map(([g]) => g);
        const stop = toPlanStore(id, golds);
        // the chain's nearest store, for the "Closest" toggle
        const chainId = candidateById.get(id)!.chainId;
        let near: IShopCandidate | undefined;
        for (const c of candidates) {
          if (c.chainId !== chainId || c.distanceKm === undefined || !prices.get(c.id)?.size) continue;
          if (!near || (c.distanceKm as number) < (near.distanceKm as number)) near = c;
        }
        const here = candidateById.get(id)!.distanceKm;
        if (near && near.id !== id && (here === undefined || (near.distanceKm as number) < here)) {
          stop.closest = toPlanStore(near.id, golds.filter((g) => prices.get(near.id)?.has(g)));
        }
        return stop;
      });
      planStores.sort((a, b) => b.items.length - a.items.length || a.subtotal - b.subtotal);
      plans.push({
        maxStores: k,
        total: picked.total,
        stores: planStores,
        missing: followed.filter((f) => !picked.assignment.has(f.goldProductId)).map(toItem),
      });
    }

    // every product with its lowest price in the area, for the product list
    const lowest = new Map<string, number>();
    for (const c of pool) {
      for (const [g, v] of prices.get(c.id) ?? []) {
        const cur = lowest.get(g);
        if (cur === undefined || v < cur) lowest.set(g, v);
      }
    }
    const products = followed
      .map((f) => ({ ...toItem(f), price: lowest.get(f.goldProductId) }))
      .sort((a, b) => Number(a.price === undefined) - Number(b.price === undefined) || a.name.localeCompare(b.name));

    return { day, area, radiusKm, town: nearby ? (userTown ?? undefined) : input.town, products, plans };
  }
}

// a product not released yet: no photo, and the site doesn't link it
function toItem(f: {
  goldProductId: string;
  name: string;
  nameEn: string | null;
  imageUrl: string | null;
  released: boolean;
}): IShopPlanItem {
  return {
    goldProductId: f.goldProductId,
    name: f.name,
    nameEn: f.nameEn ?? undefined,
    imageUrl: f.released ? (f.imageUrl ?? undefined) : undefined,
    released: f.released,
  };
}
