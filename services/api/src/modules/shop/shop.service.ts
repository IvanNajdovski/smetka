import { Inject, Injectable, Logger } from '@nestjs/common';

import { inArray, sql } from 'drizzle-orm';

import { ShopPlanAreaEnum } from '@smetka/shared-types';
import type { IShopClosedStores, IShopOnlineOption, IShopPlan, IShopPlanItem, IShopPlanResult, IShopPlanStore, IShopTown } from '@smetka/shared-types';
import type { TShopPlanInput } from '@smetka/validation';

import { loadOldListDates } from '../../common/chain-lists/chain-list-dates.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { goldProducts } from '../database/schema.js';
import { loadListOnlineOffers } from '../landing/online-shops.queries.js';
import { checkedRegular, EXACT_GEOCODE_CONFIDENCE } from '../landing/landing.helpers.js';
import { skopjeDay, storeOpenDay, skopjeTime, withoutShutBranches } from './shop-hours.helpers.js';
import type { IStoreDayHours } from './shop-hours.helpers.js';
import { bestPlan, distanceKm, nearerStore, pickRadius, shortlistPerChain } from './shop-plan.helpers.js';
import type { IShopCandidate, TStorePrices } from './shop-plan.helpers.js';
import { bestOnlineShop } from './shop-online.helpers.js';
import { straightTripKm } from './shop-trip.helpers.js';
import type { IRoutePoint } from './shop-route.helpers.js';
import { ShopRouteService } from './shop-route.service.js';

// how far the nearby search reaches, step by step (km), and the most stores a plan may use
const SHOP_RADIUS_STEPS = [2, 4, 8, 15, 30] as const;
const SHOP_MAX_STORES = 3;
// stores Google lists as closed aren't somewhere to shop
const CLOSED_STATUSES = ['CLOSED_PERMANENTLY', 'CLOSED_TEMPORARILY'];

/**
 * The website's shopping list (kept in the visitor's browser, no account):
 * where to buy it. Public: the products and quantities come in the request.
 */
@Injectable()
export class ShopService {
  private readonly logger = new Logger(ShopService.name);

  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly shopRouteService: ShopRouteService,
  ) {}

  // Guests send only IDs. Never follow listing redirects, which include splits.
  async listProducts(ids: string[]) {
    return this.db.execute<{ original: string; id: string; name: string; nameEn: string | null; imageUrl: string | null }>(sql`
      select m.original_id as original, g.id, g.canonical_name as name,
             g.canonical_name_en as "nameEn", case when length(g.image_url) <= 512 then g.image_url end as "imageUrl"
      from list_product_merges m join gold_products g on g.id = m.current_id
      where g.status = 'released' and m.original_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
    `);
  }

  /** towns with stores to shop at, most stores first ("Shop now" without a location) */
  async towns(): Promise<IShopTown[]> {
    const rows = await this.db.execute<{ town: string; stores: number; lat: number | null; lng: number | null }>(sql`
      select st.town, count(*)::int as stores,
             percentile_cont(0.5) within group (order by st.lat) as lat,
             percentile_cont(0.5) within group (order by st.lng) as lng
      from stores st
      join chains ch on ch.id = st.chain_id and ch.enabled
      where st.town is not null and not st.excluded_from_comparison
        and coalesce(st.business_status, '') not in (${sql.join(CLOSED_STATUSES.map((c) => sql`${c}`), sql`, `)})
      group by st.town
      order by count(*) desc, st.town`);
    return Array.from(rows);
  }

  /**
   * The list's products split over 1, 2 and 3 stores
   * (never two of one chain), each product bought only at a store whose own
   * price list has it, on that chain's latest day. Nearby: stores around
   * the user's location, the search widening until it reaches 3 chains and
   * everything findable within 30 km, or only exact pins within `maxKm`
   * when it's sent; else every store in the town.
   * Chains with one national list (dm, Eurofarm) price their real stores
   * (locator_only rows) from it.
   */
  async plan(input: TShopPlanInput): Promise<IShopPlanResult> {
    const nearby = input.lat !== undefined && input.lng !== undefined;
    const area = nearby ? ShopPlanAreaEnum.Nearby : ShopPlanAreaEnum.Town;
    const qty = new Map(input.items.map((i) => [i.id, i.qty]));
    const listed = await this.db
      .select({
        goldProductId: goldProducts.id,
        name: goldProducts.canonicalName,
        nameEn: goldProducts.canonicalNameEn,
        imageUrl: goldProducts.imageUrl,
        byWeight: goldProducts.soldByWeight,
        released: sql<boolean>`${goldProducts.status} = 'released'`,
      })
      .from(goldProducts)
      .where(inArray(goldProducts.id, [...qty.keys()]));
    // released products only: the list holds what the site shows
    const wanted = listed.filter((f) => f.released).map((f) => ({ ...f, quantity: qty.get(f.goldProductId) ?? 1 }));
    const empty: IShopPlanResult = { area, town: input.town, products: [], plans: [], others: [] };
    if (wanted.length === 0) return empty;
    const goldIds = wanted.map((f) => f.goldProductId);
    const onlinePending = this.onlineOption(goldIds, qty, input.excludeChainIds ?? []);

    const shopDay = skopjeDay(new Date());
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
      in_mall: boolean;
      hours: IStoreDayHours[] | null;
      exact: boolean;
    }>(sql`
      with last_day as (select chain_id, max(day) as day from chain_day_stores group by chain_id)
      select st.id, ch.id as chain_id, ch.slug, ch.name as chain_name, ch.logo_url, st.name, st.address, st.town,
             st.lat::text as lat, st.lng::text as lng, st.locator_only,
             st.lat is not null and coalesce(st.geocode_confidence >= ${EXACT_GEOCODE_CONFIDENCE}, true) as exact,
             coalesce(cds.stores, 0) <= 1 as one_list, st.in_mall,
             (select jsonb_agg(jsonb_build_object('source', h.source, 'weekday', h.weekday, 'opens', h.opens, 'closes', h.closes))
              from store_opening_hours h where h.store_id = st.id and h.weekday in (${shopDay.weekday}, 7)) as hours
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

    // markets the shopper left out never enter a plan
    const excluded = new Set(input.excludeChainIds ?? []);
    const shoppable = stores.filter(
      (s) => !excluded.has(s.chain_id) && (s.one_list ? s.locator_only : !s.locator_only),
    );
    // Nearby: only exact pins give a distance (most Nominatim pins are a
    // town's centre, some in the wrong town); a store without one counts
    // when it's in the user's town, the town of the nearest exact pin
    // the visitor's limit: nothing beyond it, and no unpinned store (its
    // distance is unknown)
    const maxKm = nearby ? input.maxKm : undefined;
    const widest = maxKm ?? SHOP_RADIUS_STEPS[SHOP_RADIUS_STEPS.length - 1];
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
    let candidates: IShopCandidate[] = [];
    for (const s of shoppable) {
      if (!nearby) {
        candidates.push({ id: s.id, chainId: s.chain_id });
      } else if (s.exact) {
        const d = distances.get(s.id) as number;
        if (d <= widest) candidates.push({ id: s.id, chainId: s.chain_id, distanceKm: d });
      } else if (maxKm === undefined && userTown && s.town === userTown) {
        candidates.push({ id: s.id, chainId: s.chain_id });
      }
    }
    if (candidates.length === 0) return { ...empty, products: wanted.map(toItem), online: await onlinePending };

    // each store's price per product on its chain's latest parsed day: the
    // day its store files were read (store_days), not chain_day_stores',
    // which also holds days copied forward for a chain not parsed yet
    // (chain_stats.py's carry_forward), with no price spans behind them
    const priceStoreIds = new Set<string>();
    const oneListChains = new Set(shoppable.filter((s) => s.one_list).map((s) => s.chain_id));
    for (const c of candidates) {
      priceStoreIds.add(oneListChains.has(c.chainId) ? (listStoreOf.get(c.chainId) ?? c.id) : c.id);
    }
    const listDatesPending = loadOldListDates(this.db);
    const priceRows = await this.db.execute<{ store_id: string; gold_id: string; price: number; regular: number | null; usual: number | null; day: string }>(sql`
      with last_day as (
        select st.chain_id, max(sd.day) as day
        from store_days sd join stores st on st.store_no = sd.store_no
        group by st.chain_id
      )
      select st.id as store_id, l.gold_product_id as gold_id, min(p.price)::float as price,
             max(p.regular_price) filter (where p.is_promo and p.regular_price > p.price
                                          and (p.promo_end is null or p.promo_end::date >= ld.day))::float as regular,
             -- the old price it names wasn't really charged (discount_check.py)
             max(gcp.usual) as usual,
             ld.day::text as day
      from silver_products_gold_product l
      join silver_products s on s.id = l.silver_product_id and s.check_status in ('legacy', 'checked')
      join raw_products r on r.silver_product_id = s.id and not r.second_class and not r.short_dated and not r.reduced
      join prices p on p.raw_product_id = r.id and p.price > 0.2
      join price_stores ps on ps.price_id = p.id
      join stores st on st.store_no = ps.store_no
      join last_day ld on ld.chain_id = st.chain_id and ps.first_seen <= ld.day and ps.last_seen >= ld.day
      left join gold_chain_prices gcp on gcp.day = ld.day and gcp.chain_id = st.chain_id and gcp.gold_product_id = l.gold_product_id
        and not gcp.second_class and not gcp.short_dated and not gcp.reduced
      where l.gold_product_id in (${sql.join(goldIds.map((g) => sql`${g}::uuid`), sql`, `)})
        and st.id in (${sql.join([...priceStoreIds].map((id) => sql`${id}::uuid`), sql`, `)})
      group by st.id, l.gold_product_id, ld.day`);
    const listDates = await listDatesPending;
    const listPrices: TStorePrices = new Map();
    const regulars = new Map<string, number>(); // "store|gold" -> regular price
    let day: string | undefined;
    for (const r of priceRows) {
      const m = listPrices.get(r.store_id) ?? new Map<string, number>();
      m.set(r.gold_id, Number(r.price));
      listPrices.set(r.store_id, m);
      const regular = checkedRegular(Number(r.price), r.regular === null ? null : Number(r.regular), r.usual);
      if (regular) regulars.set(`${r.store_id}|${r.gold_id}`, regular);
      if (!day || r.day > day) day = r.day;
    }
    const priceSourceOf = (c: IShopCandidate) =>
      oneListChains.has(c.chainId) ? (listStoreOf.get(c.chainId) ?? c.id) : c.id;
    const prices: TStorePrices = new Map();
    for (const c of candidates) {
      const p = listPrices.get(priceSourceOf(c));
      if (p) prices.set(c.id, p);
    }

    // stores closed today stay out, unless the shopper plans for another day
    // or no open store has any of the list
    const openDays = new Map(
      shoppable.map((s) => [s.id, storeOpenDay({ inMall: s.in_mall, town: s.town, hours: s.hours ?? [] }, shopDay)]),
    );
    const open = candidates.filter((c) => openDays.get(c.id)?.state !== 'closed');
    let closedStores: IShopClosedStores | undefined;
    if (open.length < candidates.length) {
      const hasOpen = open.some((c) => prices.get(c.id)?.size);
      const reason = shopDay.isHoliday ? 'holiday' : shopDay.weekday === 7 ? 'sunday' : undefined;
      closedStores = { mode: input.includeClosed ? 'shown' : hasOpen ? 'hidden' : 'allClosed', reason };
      if (closedStores.mode === 'hidden') candidates = open;
    }

    // a store with no exact pin can't go on the map or the route, so it
    // stands in only for a chain with no pinned store carrying any of the
    // products (Zur Market); else a cheaper unpinned Vero beat the pinned
    // one and vanished from the map
    const exactIds = new Set(shoppable.filter((s) => s.exact).map((s) => s.id));
    const pinnedChains = new Set(candidates.filter((c) => exactIds.has(c.id) && prices.get(c.id)?.size).map((c) => c.chainId));
    const mappable = candidates.filter((c) => exactIds.has(c.id) || !pinnedChains.has(c.chainId));

    let pool = mappable;
    let radiusKm: number | undefined;
    if (nearby) {
      radiusKm = maxKm ?? pickRadius(mappable, prices, SHOP_RADIUS_STEPS);
      pool = mappable.filter((c) => (c.distanceKm ?? 0) <= (radiusKm as number));
    }
    // planning for another day: tonight's closing time says nothing
    if (!input.includeClosed) {
      pool = withoutShutBranches(pool, openDays, (id) => prices.get(id)?.size ?? 0, skopjeTime(new Date()));
    }
    const shortlist = shortlistPerChain(pool, prices);

    const storeById = new Map(stores.map((s) => [s.id, s]));
    const candidateById = new Map(pool.map((c) => [c.id, c]));
    const wantedById = new Map(wanted.map((f) => [f.goldProductId, f]));
    const allCandidates = new Map(candidates.map((c) => [c.id, c]));
    // one stop: the store and the given products at its prices
    const toPlanStore = (id: string, golds: string[]): IShopPlanStore => {
      const s = storeById.get(id)!;
      const c = allCandidates.get(id)!;
      const items: IShopPlanItem[] = golds.map((g) => ({
        ...toItem(wantedById.get(g)!),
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
        subtotal: Math.round(items.reduce((t, i) => t + (i.price ?? 0) * (i.quantity ?? 1), 0) * 100) / 100,
        foundCount: prices.get(id)?.size ?? 0,
        listDate: listDates.get(s.slug),
        openDay: openDays.get(id),
        items,
        offers: [...(prices.get(id) ?? [])].map(([g, price]) => ({
          goldProductId: g,
          price,
          regularPrice: regulars.get(`${priceSourceOf(c)}|${g}`),
        })),
      };
    };
    // with the chain's nearest store when it's another one, for the "Closest"
    // toggle; without it the card says this is already the nearest
    const withNearer = (id: string, golds: string[]): IShopPlanStore => {
      const near = nearerStore(allCandidates.get(id)!, candidates, prices);
      const stop = toPlanStore(id, golds);
      if (near) stop.closest = toPlanStore(near.id, golds.filter((g) => prices.get(near.id)?.has(g)));
      return stop;
    };
    const plans: IShopPlan[] = [];
    for (let k = 1; k <= SHOP_MAX_STORES; k++) {
      const picked = bestPlan(shortlist, prices, goldIds, k, qty);
      if (!picked) {
        plans.push({ maxStores: k, total: 0, stores: [], missing: wanted.map(toItem) });
        continue;
      }
      // each stop moves to its chain's nearest store that has the same
      // products for no more (the shortlist ranks a chain's stores by the
      // whole list, so a farther, bigger one won over the one next door)
      const costAt = (storeId: string, golds: string[]) => {
        let sum = 0;
        for (const g of golds) {
          const v = prices.get(storeId)?.get(g);
          if (v === undefined) return undefined;
          sum += v * (qty.get(g) ?? 1);
        }
        return sum;
      };
      let total = picked.total;
      const stops = picked.storeIds.map((id) => {
        const golds = [...picked.assignment].filter(([, sid]) => sid === id).map(([g]) => g);
        const here = candidateById.get(id)!;
        if (!nearby || here.distanceKm === undefined) return { id, golds };
        const cost = costAt(id, golds) as number;
        let best = { id, km: here.distanceKm, cost };
        for (const c of pool) {
          if (c.chainId !== here.chainId || c.distanceKm === undefined || c.distanceKm >= best.km) continue;
          if (picked.storeIds.includes(c.id)) continue;
          const there = costAt(c.id, golds);
          if (there !== undefined && there <= cost + 0.005) best = { id: c.id, km: c.distanceKm, cost: there };
        }
        total += best.cost - cost;
        return { id: best.id, golds };
      });
      const planStores: IShopPlanStore[] = stops.map(({ id, golds }) => withNearer(id, golds));
      planStores.sort((a, b) => b.items.length - a.items.length || a.subtotal - b.subtotal);
      plans.push({
        maxStores: k,
        total: Math.round(total * 100) / 100,
        stores: planStores,
        missing: wanted.filter((f) => !picked.assignment.has(f.goldProductId)).map(toItem),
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
    const products = wanted
      .map((f) => ({ ...toItem(f), price: lowest.get(f.goldProductId) }))
      .sort((a, b) => Number(a.price === undefined) - Number(b.price === undefined) || a.name.localeCompare(b.name));

    // every other chain's best store (the shortlist puts it first), for
    // the one-store answer's comparison
    const oneStoreChain = plans[0]?.stores[0]?.chain.id;
    const seenChains = new Set<string>();
    const others: IShopPlanStore[] = [];
    for (const c of shortlist) {
      if (seenChains.has(c.chainId) || c.chainId === oneStoreChain) continue;
      seenChains.add(c.chainId);
      others.push(withNearer(c.id, goldIds.filter((g) => prices.get(c.id)?.has(g))));
    }

    await this.measureTrips(plans, others, nearby ? { lat: input.lat as number, lng: input.lng as number } : undefined);

    return { closedStores, day, area, radiusKm, town: nearby ? (userTown ?? undefined) : input.town, products, plans, others, online: await onlinePending };
  }

  /** the web shop to order the list from instead; the plan never fails for it */
  private async onlineOption(
    goldIds: string[],
    qty: Map<string, number>,
    excludeChainIds: string[],
  ): Promise<IShopOnlineOption | undefined> {
    try {
      const offers = await loadListOnlineOffers(this.db, goldIds);
      return bestOnlineShop(offers.filter((o) => !excludeChainIds.includes(o.chain.id)), qty, goldIds.length);
    } catch (e) {
      this.logger.warn(`online option failed: ${String(e)}`);
      return undefined;
    }
  }

  /**
   * Every plan's whole trip and every single store's trip, measured one way
   * (docs/shopping-flow.md, section 2): our OSRM's roads when it answers for
   * all of them, else straight lines for all (a plan's shortest stop order).
   * The shared `shopOptions` reads them for the travel rule. A town has no
   * start point, and a stop without an exact pin can't be measured: those
   * stay unmeasured. Kept to 10 m: the apps subtract one trip from another
   * before rounding for display.
   */
  private async measureTrips(
    plans: IShopPlan[],
    others: IShopPlanStore[],
    start: IRoutePoint | undefined,
  ): Promise<void> {
    if (!start) return;
    const pin = (s: IShopPlanStore): IRoutePoint | undefined =>
      s.lat !== undefined && s.lng !== undefined ? { lat: s.lat, lng: s.lng } : undefined;
    const tripPlans = plans.filter((p) => p.stores.length > 0 && p.stores.every((s) => pin(s)));
    const listed = [...plans.flatMap((p) => p.stores), ...others];
    const singles = [
      ...new Map([...listed, ...listed.flatMap((s) => (s.closest ? [s.closest] : []))].map((s) => [s.storeId, s])).values(),
    ];
    const pinnedSingles = singles.filter((s) => pin(s));

    const [planRoads, singleRoads] = await Promise.all([
      Promise.all(tripPlans.map((p) => this.shopRouteService.tripKm(start, p.stores.map((s) => pin(s) as IRoutePoint)))),
      this.shopRouteService.distancesFrom(start, pinnedSingles.map((s) => pin(s) as IRoutePoint)),
    ]);
    const road = planRoads.every((km) => km !== undefined) && (pinnedSingles.length === 0 || singleRoads !== undefined);

    const kmOfSingle = new Map<string, number>();
    pinnedSingles.forEach((s, i) => {
      const p = pin(s) as IRoutePoint;
      kmOfSingle.set(s.storeId, road ? (singleRoads as number[])[i] : straightTripKm(start, [p]));
    });
    const method = road ? ('road' as const) : ('straight' as const);
    tripPlans.forEach((p, i) => {
      const km = road ? (planRoads[i] as number) : straightTripKm(start, p.stores.map((s) => pin(s) as IRoutePoint));
      p.trip = { km: Math.round(km * 100) / 100, method };
    });
    const stamp = (s: IShopPlanStore) => {
      const km = kmOfSingle.get(s.storeId);
      if (km !== undefined) s.trip = { km: Math.round(km * 100) / 100, method };
      if (s.closest) stamp(s.closest);
    };
    for (const p of plans) p.stores.forEach(stamp);
    others.forEach(stamp);
  }
}

// a product not released yet: no photo, and the site doesn't link it
function toItem(f: {
  goldProductId: string;
  name: string;
  nameEn: string | null;
  imageUrl: string | null;
  released: boolean;
  quantity: number;
  byWeight: boolean;
}): IShopPlanItem {
  return {
    goldProductId: f.goldProductId,
    quantity: f.quantity,
    ...(f.byWeight ? { byWeight: true } : {}),
    name: f.name,
    nameEn: f.nameEn ?? undefined,
    imageUrl: f.released ? (f.imageUrl ?? undefined) : undefined,
    released: f.released,
  };
}
