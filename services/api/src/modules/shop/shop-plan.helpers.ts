// The shopping list: which 1-3 stores (one per chain) cover the user's products
// best. Pure, so it's tested without a database (shop-plan.helpers.spec.ts).

export interface IShopCandidate {
  id: string;
  chainId: string;
  /** km from the user (nearby search, exact pins only) */
  distanceKm?: number;
}

/** how far a store without a trusted distance counts when ranking (in the user's town, somewhere) */
export const UNKNOWN_DISTANCE_KM = 10;
const rankDistance = (c: IShopCandidate) => c.distanceKm ?? UNKNOWN_DISTANCE_KM;

/** store id -> gold product id -> that store's price */
export type TStorePrices = Map<string, Map<string, number>>;

export interface IPickedPlan {
  storeIds: string[];
  /** gold product id -> the store it's bought at */
  assignment: Map<string, string>;
  total: number;
  covered: number;
}

/** stores kept per chain before the combinations are tried */
export const STORES_PER_CHAIN = 3;

/**
 * Each chain's best few stores: most of the products first, then the
 * nearest (nearby) or cheapest (town). A chain's stores mostly share one
 * price list, so a closer store with the same products wins.
 */
export function shortlistPerChain(
  candidates: IShopCandidate[],
  prices: TStorePrices,
  perChain = STORES_PER_CHAIN,
): IShopCandidate[] {
  const byChain = new Map<string, { c: IShopCandidate; covered: number; total: number }[]>();
  for (const c of candidates) {
    const p = prices.get(c.id);
    if (!p || p.size === 0) continue;
    let total = 0;
    for (const v of p.values()) total += v;
    const list = byChain.get(c.chainId) ?? [];
    list.push({ c, covered: p.size, total });
    byChain.set(c.chainId, list);
  }
  const out: IShopCandidate[] = [];
  for (const list of byChain.values()) {
    list.sort(
      (a, b) =>
        b.covered - a.covered ||
        rankDistance(a.c) - rankDistance(b.c) ||
        a.total - b.total ||
        a.c.id.localeCompare(b.c.id),
    );
    out.push(...list.slice(0, perChain).map((x) => x.c));
  }
  return out;
}

/** The chain's nearest store with any of the products, when it's nearer than this one. */
export function nearerStore(
  store: IShopCandidate,
  candidates: IShopCandidate[],
  prices: TStorePrices,
): IShopCandidate | undefined {
  const km = (c: IShopCandidate) => c.distanceKm ?? Infinity;
  let near = store;
  for (const c of candidates) {
    if (c.chainId === store.chainId && prices.get(c.id)?.size && km(c) < km(near)) near = c;
  }
  return near.id === store.id ? undefined : near;
}

/** a combination's plan: each product at its cheapest store in it (the nearer one on a tie) */
function evaluate(
  combo: IShopCandidate[],
  prices: TStorePrices,
  goldIds: string[],
  qty?: Map<string, number>,
): IPickedPlan | undefined {
  const assignment = new Map<string, string>();
  const used = new Set<string>();
  let total = 0;
  for (const g of goldIds) {
    let best: { id: string; price: number; distance: number } | undefined;
    for (const s of combo) {
      const price = prices.get(s.id)?.get(g);
      if (price === undefined) continue;
      const distance = rankDistance(s);
      if (!best || price < best.price || (price === best.price && distance < best.distance)) {
        best = { id: s.id, price, distance };
      }
    }
    if (best) {
      assignment.set(g, best.id);
      used.add(best.id);
      total += best.price * (qty?.get(g) ?? 1);
    }
  }
  // a store that gets nothing makes it a smaller plan, tried on its own
  if (used.size !== combo.length) return undefined;
  return { storeIds: combo.map((s) => s.id), assignment, total: Math.round(total * 100) / 100, covered: assignment.size };
}

/** better = covers more products, then cheaper, then fewer stores, then less walking */
function isBetter(a: IPickedPlan, aDistance: number, b: IPickedPlan, bDistance: number): boolean {
  if (a.covered !== b.covered) return a.covered > b.covered;
  if (a.total !== b.total) return a.total < b.total;
  if (a.storeIds.length !== b.storeIds.length) return a.storeIds.length < b.storeIds.length;
  return aDistance < bDistance;
}

/**
 * The best plan using at most `maxStores` stores, never two of one chain.
 * Tries every combination of the shortlist (17 chains x 3 stores, 3 at a
 * time: ~20k combinations, milliseconds).
 */
export function bestPlan(
  shortlist: IShopCandidate[],
  prices: TStorePrices,
  goldIds: string[],
  maxStores: number,
  /** gold product id -> how many (1 when left out) */
  qty?: Map<string, number>,
): IPickedPlan | undefined {
  let best: { plan: IPickedPlan; distance: number } | undefined;
  const combo: IShopCandidate[] = [];
  const chains = new Set<string>();
  const walk = (start: number) => {
    if (combo.length > 0) {
      const plan = evaluate(combo, prices, goldIds, qty);
      if (plan) {
        const distance = combo.reduce((s, c) => s + rankDistance(c), 0);
        if (!best || isBetter(plan, distance, best.plan, best.distance)) best = { plan, distance };
      }
    }
    if (combo.length === maxStores) return;
    for (let i = start; i < shortlist.length; i++) {
      const s = shortlist[i];
      if (chains.has(s.chainId)) continue;
      combo.push(s);
      chains.add(s.chainId);
      walk(i + 1);
      combo.pop();
      chains.delete(s.chainId);
    }
  };
  walk(0);
  return best?.plan;
}

/** great-circle distance in km */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/**
 * The nearby search's reach: the smallest step at which the stores inside
 * cover everything the widest one does and offer at least 3 chains. A
 * store without a trusted distance (in the user's town) counts at every step.
 */
export function pickRadius(candidates: IShopCandidate[], prices: TStorePrices, steps: readonly number[]): number {
  const coveredWithin = (km: number) => {
    const goods = new Set<string>();
    const chains = new Set<string>();
    for (const c of candidates) {
      if ((c.distanceKm ?? 0) > km) continue;
      const p = prices.get(c.id);
      if (!p?.size) continue;
      chains.add(c.chainId);
      for (const g of p.keys()) goods.add(g);
    }
    return { goods: goods.size, chains: chains.size };
  };
  const widest = steps[steps.length - 1];
  const all = coveredWithin(widest);
  for (const km of steps) {
    const r = coveredWithin(km);
    if (r.goods >= all.goods && r.chains >= Math.min(3, all.chains)) return km;
  }
  return widest;
}
