import { LandingHighlightKindEnum, PriceRecordEnum, PriceVerdictEnum, ProduceGradeEnum } from '@smetka/shared-types';

import { searchSkeleton, searchWords } from '../../common/search/search-skeleton.helpers.js';
import type {
  IChainStore,
  ILandingBrandRef,
  ILandingCategoryRef,
  ILandingChainRef,
  ILandingCompareProduct,
  ILandingHighlight,
  ILandingOffer,
  ILandingPriceLevel,
  ILandingPriceMoves,
  ILandingProduct,
  IPriceHistoryStep,
  IPriceRecord,
  IProductPriceCheck,
  TLandingDeal,
  TPosno,
} from '@smetka/shared-types';

import {
  BELOW_MARKET_INDEX,
  COUNT_FACT_DEPARTMENTS_EN,
  HIGHLIGHT_DEPARTMENTS_EN,
  HIGHLIGHTS_PER_SLIDE,
  MIN_CHAINS_FOR_CHEAPEST,
  MIN_PRODUCTS_FOR_COUNT_FACT,
  MIN_PRODUCTS_FOR_RANGE,
  MIN_PROMOS_FOR_CLAIM,
  PRODUCTS_PER_HIGHLIGHT,
  PRICE_RANGE_LEVELS,
  PRICE_CHECK_DAYS,
  PRICE_CHECK_MIN_COVERAGE,
  PRICE_CHECK_MIN_SHARE,
  PRICE_HISTORY_MAX_GAP_DAYS,
  PRICE_HISTORY_START,
  PRICE_RECORD_MONTHS,
} from './landing.constants.js';

export interface IDepartmentStatRow {
  chainId: string;
  departmentId: string;
  departmentName: string;
  departmentNameEn: string;
  departmentNameSq?: string;
  products: number;
  promos: number;
  productsCompared: number;
  priceIndex: number | null;
}

/** example products for one chain and department, best first */
export interface IDepartmentProducts {
  /** on promotion, widely sold first, then the deeper discount */
  promos: ILandingProduct[];
  /** cheaper here than the cross-chain median, by how much */
  savers: ILandingProduct[];
  /** cheaper here than at every other chain, biggest saving first */
  cheapest?: ILandingProduct[];
  /** how many products `cheapest` was cut from */
  cheapestCount?: number;
  /** listed by no other chain that day */
  onlyHere?: ILandingProduct[];
  onlyHereCount?: number;
  /** the chain's most widely sold products there, any price */
  popular?: ILandingProduct[];
}

export const productsKey = (chainId: string, departmentId: string) => `${chainId}|${departmentId}`;

const KIND_PRIORITY: Record<LandingHighlightKindEnum, number> = {
  [LandingHighlightKindEnum.Cheapest]: 0,
  [LandingHighlightKindEnum.MostPromos]: 1,
  [LandingHighlightKindEnum.BelowMarket]: 2,
  [LandingHighlightKindEnum.CheapestOn]: 3,
  [LandingHighlightKindEnum.MostChoice]: 4,
  [LandingHighlightKindEnum.TopDiscount]: 5,
  [LandingHighlightKindEnum.OnlyHere]: 6,
  [LandingHighlightKindEnum.Range]: 7,
};

/** kinds that count products: within one kind, the bigger count goes first */
const COUNT_KINDS = new Set([
  LandingHighlightKindEnum.CheapestOn,
  LandingHighlightKindEnum.OnlyHere,
  LandingHighlightKindEnum.Range,
]);
const countFactDepartment = (nameEn: string) =>
  departmentOrder(nameEn) !== Number.MAX_SAFE_INTEGER ||
  (COUNT_FACT_DEPARTMENTS_EN as readonly string[]).includes(nameEn);

const departmentOrder = (nameEn: string): number => {
  const i = (HIGHLIGHT_DEPARTMENTS_EN as readonly string[]).indexOf(nameEn);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
};

/**
 * The products that back a claim, the claim's own kind first: savers for a
 * price claim, promotions otherwise. A price or choice claim tops up from
 * the other list (every product shown is still cheaper than the market or
 * on promotion); a promotions claim shows promotions only.
 */
export const productsFor = (
  kind: LandingHighlightKindEnum,
  found?: IDepartmentProducts,
  limit: number = PRODUCTS_PER_HIGHLIGHT,
): ILandingProduct[] => {
  if (!found) return [];
  if (kind === LandingHighlightKindEnum.CheapestOn) return (found.cheapest ?? []).slice(0, limit);
  if (kind === LandingHighlightKindEnum.OnlyHere) return (found.onlyHere ?? []).slice(0, limit);
  if (kind === LandingHighlightKindEnum.Range) return (found.popular ?? []).slice(0, limit);
  const priceClaim = kind === LandingHighlightKindEnum.Cheapest || kind === LandingHighlightKindEnum.BelowMarket;
  const promoClaim = kind === LandingHighlightKindEnum.MostPromos || kind === LandingHighlightKindEnum.TopDiscount;
  const list = promoClaim ? found.promos : priceClaim ? [...found.savers, ...found.promos] : [...found.promos, ...found.savers];
  const seen = new Set<string>();
  return list.filter((p) => !seen.has(p.goldProductId) && seen.add(p.goldProductId)).slice(0, limit);
};

/**
 * Each chain's highlights from one day's department stats. Rankings
 * (cheapest, most promotions, most choice) are among `rankedChainIds` only
 * (the big chains; every chain when omitted); every chain can get
 * below_market (its own index against the whole market) and top_discount
 * (its own deepest promotions), which rank nothing. A chain outside
 * `rankedChainIds` also gets the counting facts, which rank nothing either:
 * cheapest_on (products cheaper there than anywhere else), only_here
 * (products no other chain lists) and range (its products in the
 * department), also in COUNT_FACT_DEPARTMENTS_EN. One department per row,
 * best kind first (cheapest > most promotions > below market > cheapest_on
 * > most choice > top discount > only_here > range), headline departments
 * first within a kind (the bigger count for counting facts), and only
 * highlights with products to show beside them.
 */
export const pickHighlights = (
  rows: IDepartmentStatRow[],
  products: Map<string, IDepartmentProducts> = new Map(),
  rankedChainIds?: ReadonlySet<string>,
): Map<string, ILandingHighlight[]> => {
  const byDepartment = new Map<string, IDepartmentStatRow[]>();
  for (const row of rows) {
    if (departmentOrder(row.departmentNameEn) === Number.MAX_SAFE_INTEGER) continue;
    const list = byDepartment.get(row.departmentId) ?? [];
    list.push(row);
    byDepartment.set(row.departmentId, list);
  }

  const candidates = new Map<string, ILandingHighlight[]>();
  const add = (
    row: IDepartmentStatRow,
    highlight: Pick<ILandingHighlight, 'kind' | 'value' | 'chainsRanked' | 'productsCompared'>,
  ) => {
    const list = candidates.get(row.chainId) ?? [];
    list.push({
      departmentId: row.departmentId,
      departmentName: row.departmentName,
      departmentNameEn: row.departmentNameEn,
      departmentNameSq: row.departmentNameSq,
      ...highlight,
      products: productsFor(highlight.kind, products.get(productsKey(row.chainId, row.departmentId))),
    });
    candidates.set(row.chainId, list);
  };

  if (rankedChainIds) {
    for (const row of rows) {
      if (rankedChainIds.has(row.chainId) || !countFactDepartment(row.departmentNameEn)) continue;
      const found = products.get(productsKey(row.chainId, row.departmentId));
      const cheapestOn = found?.cheapestCount ?? 0;
      if (cheapestOn >= MIN_PRODUCTS_FOR_COUNT_FACT) {
        add(row, { kind: LandingHighlightKindEnum.CheapestOn, value: cheapestOn, chainsRanked: 1 });
      }
      const onlyHere = found?.onlyHereCount ?? 0;
      if (onlyHere >= MIN_PRODUCTS_FOR_COUNT_FACT) {
        add(row, { kind: LandingHighlightKindEnum.OnlyHere, value: onlyHere, chainsRanked: 1 });
      }
      if (row.products >= MIN_PRODUCTS_FOR_RANGE) {
        add(row, { kind: LandingHighlightKindEnum.Range, value: row.products, chainsRanked: 1 });
      }
    }
  }

  for (const list of byDepartment.values()) {
    for (const row of list) {
      const top = products.get(productsKey(row.chainId, row.departmentId))?.promos ?? [];
      const deepest = Math.max(0, ...top.map((p) => p.discountPct ?? 0));
      if (deepest > 0) add(row, { kind: LandingHighlightKindEnum.TopDiscount, value: deepest, chainsRanked: 1 });
    }
    const ranked = rankedChainIds ? list.filter((r) => rankedChainIds.has(r.chainId)) : list;
    const indexedRanked = ranked.filter((r) => r.priceIndex !== null);
    const lowest =
      indexedRanked.length > 0 ? indexedRanked.reduce((a, b) => (b.priceIndex! < a.priceIndex! ? b : a)) : undefined;
    // "cheapest" needs a real field and a price under the market
    const cheapest =
      lowest && indexedRanked.length >= MIN_CHAINS_FOR_CHEAPEST && lowest.priceIndex! < 1 ? lowest : undefined;
    if (cheapest) {
      add(cheapest, {
        kind: LandingHighlightKindEnum.Cheapest,
        value: cheapest.priceIndex!,
        productsCompared: cheapest.productsCompared,
        chainsRanked: indexedRanked.length,
      });
    }
    const indexed = list.filter((r) => r.priceIndex !== null);
    if (indexed.length >= 2) {
      for (const row of indexed) {
        if (row === cheapest || row.priceIndex! > BELOW_MARKET_INDEX) continue;
        add(row, {
          kind: LandingHighlightKindEnum.BelowMarket,
          value: row.priceIndex!,
          productsCompared: row.productsCompared,
          chainsRanked: indexed.length,
        });
      }
    }
    if (ranked.length < 2) continue;
    const mostPromos = ranked.reduce((a, b) => (b.promos > a.promos ? b : a));
    if (mostPromos.promos >= MIN_PROMOS_FOR_CLAIM) {
      add(mostPromos, { kind: LandingHighlightKindEnum.MostPromos, value: mostPromos.promos, chainsRanked: ranked.length });
    }
    const mostChoice = ranked.reduce((a, b) => (b.products > a.products ? b : a));
    add(mostChoice, { kind: LandingHighlightKindEnum.MostChoice, value: mostChoice.products, chainsRanked: ranked.length });
  }

  const picked = new Map<string, ILandingHighlight[]>();
  for (const [chainId, list] of candidates) {
    list.sort(
      (a, b) =>
        KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind] ||
        (COUNT_KINDS.has(a.kind) ? b.value - a.value : 0) ||
        departmentOrder(a.departmentNameEn) - departmentOrder(b.departmentNameEn),
    );
    const out: ILandingHighlight[] = [];
    for (const h of list) {
      if (out.length >= HIGHLIGHTS_PER_SLIDE) break;
      if (!h.products.length || out.some((o) => o.departmentId === h.departmentId)) continue;
      out.push(h);
    }
    picked.set(chainId, out);
  }
  return picked;
};

/** the "All" filter: departments in their given order, one deal from each in
 *  turn, until `limit` (so no single department fills it) */
export const interleaveDeals = <T>(lists: T[][], limit: number): T[] => {
  const out: T[] = [];
  for (let i = 0; out.length < limit && lists.some((l) => i < l.length); i++) {
    for (const list of lists) {
      if (i < list.length && out.length < limit) out.push(list[i]);
    }
  }
  return out;
};

/** a company's deals (the company page): the deals whose brand is one of
 *  `brandIds`, widely sold first, then the deeper cut */
export const dealsOfBrands = (deals: TLandingDeal[], brandIds: Iterable<string>): TLandingDeal[] => {
  const ids = new Set(brandIds);
  return deals
    .filter((d) => d.brand && ids.has(d.brand.id))
    .sort(
      (a, b) =>
        b.chainsSelling - a.chainsSelling ||
        (b.discountPct ?? 0) - (a.discountPct ?? 0) ||
        a.goldProductId.localeCompare(b.goldProductId),
    );
};

/** the company page's brand groups: brands it makes and brands it
 *  distributes in MK, each most products first, a brand it both makes and
 *  distributes only under "makes" (a brand with nothing priced today counts 0
 *  and comes last; the query leaves out brands with no released product) */
export const companyBrandGroups = <T extends { id: string; name: string; productCount: number }>(
  made: T[],
  distributed: T[],
): { madeBrands: T[]; distributedBrands: T[] } => {
  const byCount = (a: T, b: T) => b.productCount - a.productCount || a.name.localeCompare(b.name);
  const madeBrands = [...made].sort(byCount);
  const madeIds = new Set(madeBrands.map((b) => b.id));
  const seen = new Set<string>();
  const distributedBrands = distributed
    .filter((b) => !madeIds.has(b.id) && !seen.has(b.id) && seen.add(b.id))
    .sort(byCount);
  return { madeBrands, distributedBrands };
};

/** gives each product its gallery: the gold product's images in order
 *  (`images` maps gold id -> urls), else just its main image */
export const attachImages = <T extends ILandingProduct>(products: T[], images: Map<string, string[]>): T[] => {
  for (const p of products) {
    const urls = images.get(p.goldProductId);
    p.imageUrls = urls?.length ? urls : p.imageUrl ? [p.imageUrl] : [];
    if (urls?.length && !p.imageUrl) p.imageUrl = urls[0];
  }
  return products;
};

/** what a card's brand line shows, each by gold id */
export interface IProductBrands {
  own: Map<string, ILandingBrandRef>;
  /** a set's or pack's linked parts' brands, in contents order */
  parts?: Map<string, ILandingBrandRef[]>;
  /** a pack's total item count */
  counts?: Map<string, number>;
  /** the subcategory of a product without a brand */
  categories?: Map<string, ILandingCategoryRef>;
}

/** gives each product its brand, else its subcategory, and, for a set or pack, its parts' brands */
export const attachBrands = <T extends ILandingProduct>(
  products: T[],
  { own, parts, counts, categories }: IProductBrands,
): T[] => {
  for (const p of products) {
    const brand = own.get(p.goldProductId);
    const category = categories?.get(p.goldProductId);
    if (brand) p.brand = brand;
    else if (category) p.category = category;
    const count = counts?.get(p.goldProductId);
    if (count) p.packItemCount = count;
    const partBrands = parts?.get(p.goldProductId);
    if (partBrands?.length) p.brands = partBrands;
  }
  return products;
};

/** a deal's offers with its own (promoted) chain first: another chain can
 *  tie on price and sort ahead of it, or push it out of the top few */
export const dealChainFirst = (deal: TLandingDeal, offers: ILandingOffer[]): ILandingOffer[] => {
  const i = offers.findIndex((o) => o.chain.id === deal.chain.id);
  const own: ILandingOffer =
    i >= 0
      ? offers[i]
      : { chain: deal.chain, price: deal.price, regularPrice: deal.regularPrice, discountPct: deal.discountPct };
  const rest = offers.filter((_, j) => j !== i);
  return [own, ...rest].slice(0, Math.max(offers.length, 1));
};

/** one chain's price on a compare row, as the query's json_agg sends it */
export interface ICompareOfferRow {
  chain_id: string;
  price: number;
  regular: number | null;
  /** set on an unconfirmed price: the chain's stores today and in the last 30 days */
  stores?: number | null;
  stores_30d?: number | null;
  /** second-class produce: its own row, after the regular prices (migration 0072) */
  second_class?: boolean | null;
  /** short-dated stock: its own row too, with the best-before month's first day when known (migration 0117) */
  short_dated?: boolean | null;
  best_before?: string | null;
  /** reduced stock: its own row too (migration 0118) */
  reduced?: boolean | null;
  /** the chain's stores listing it that day, and with a list that day (migration 0081) */
  avail?: number | null;
  avail_of?: number | null;
  /** 10th and 90th percentile of its store prices, and the produce grade (migration 0082) */
  lo?: number | null;
  hi?: number | null;
  grade?: number | null;
  /** the promotion's named old price wasn't the usual one (migration 0132) */
  claimed?: number | null;
  usual?: number | null;
  usual_until?: string | null;
}

/** "the price varies by store": 1 bar under 5% between the 10th and 90th
 *  percentile store price, 2 under 15%, 3 above; none when they round to the
 *  same denar (most rows: one price at every store) */
export const withPriceRange = (offer: ILandingOffer, low?: number | null, high?: number | null): ILandingOffer => {
  if (low === null || low === undefined || high === null || high === undefined) return offer;
  const lo = Math.round(Number(low));
  const hi = Math.round(Number(high));
  if (hi <= lo || lo <= 0) return offer;
  const spread = (hi - lo) / lo;
  offer.priceRange = { low: lo, high: hi, level: spread < PRICE_RANGE_LEVELS[0] ? 1 : spread < PRICE_RANGE_LEVELS[1] ? 2 : 3 };
  return offer;
};

/** "at 23 of 40 stores": only for a chain with per-store lists (not one
 *  national list) and a row filled with the counts */
export const withAvailability = (offer: ILandingOffer, stores?: number | null, of?: number | null): ILandingOffer => {
  if (stores !== null && stores !== undefined && of !== null && of !== undefined && Number(of) > 1) {
    offer.availability = { stores: Math.min(Number(stores), Number(of)), of: Number(of) };
  }
  return offer;
};

/** a chain's price, with the promotion when the regular price is above it */
export const toOffer = (chain: ILandingChainRef, price: number, regular?: number | null): ILandingOffer => {
  const promo = regular !== undefined && regular !== null && regular > price;
  return {
    chain,
    price,
    regularPrice: promo ? regular : undefined,
    discountPct: promo ? Math.round(100 * (1 - price / regular)) : undefined,
  };
};

/** a promotion set against what the chain charged before it (discount_check.py) */
export const withDiscountCheck = (
  offer: ILandingOffer,
  row: { claimed?: number | null; usual?: number | null; usual_until?: string | null },
): ILandingOffer => {
  const claimedPrice = Number(row.claimed ?? 0);
  if (claimedPrice > offer.price && row.usual && row.usual_until) {
    offer.discountCheck = {
      claimedPrice,
      claimedPct: Math.round(100 * (1 - offer.price / claimedPrice)),
      usualPrice: Number(row.usual),
      usualUntil: row.usual_until,
    };
  }
  return offer;
};

/** a store's own old price, by the chain's check: the usual price where the
 *  named one wasn't really charged, none when that is no cheaper */
export const checkedRegular = (price: number, regular: number | null, usual?: number | null): number | undefined => {
  const old = regular !== null && usual ? Math.min(regular, usual) : regular;
  return old !== null && old > price ? old : undefined;
};

/**
 * A compare-list row as a card: every chain's price (cheapest first, as the
 * row has them, unconfirmed, second-class, short-dated and reduced prices last and marked; unknown chains dropped), the top line from the cheapest
 * chain, or from `ownChainId` on a list filtered to one chain.
 */
export const compareProduct = (
  row: { gid: string; name: string; name_en: string | null; image_url: string | null; listed?: boolean; n: number; m: number | null; offers: ICompareOfferRow[] },
  chains: Map<string, ILandingChainRef>,
  ownChainId?: string,
): ILandingCompareProduct => {
  const offers = row.offers.flatMap((o) => {
    const chain = chains.get(o.chain_id);
    if (!chain) return [];
    const offer = withPriceRange(
      withAvailability(toOffer(chain, Number(o.price), o.regular === null ? null : Number(o.regular)), o.avail, o.avail_of),
      o.lo,
      o.hi,
    );
    if (o.stores !== null && o.stores !== undefined) {
      offer.unconfirmed = { stores: Number(o.stores), stores30d: Number(o.stores_30d ?? o.stores) };
    }
    withDiscountCheck(offer, o);
    if (o.second_class) offer.secondClass = true;
    if (o.short_dated) offer.shortDated = o.best_before ? { until: o.best_before.slice(0, 7) } : {};
    if (o.reduced) offer.reduced = true;
    if (o.grade !== null && o.grade !== undefined && Object.values(ProduceGradeEnum).includes(Number(o.grade))) {
      offer.grade = Number(o.grade) as ProduceGradeEnum;
    }
    return [offer];
  });
  const top = offers.find((o) => o.chain.id === ownChainId) ?? offers[0];
  return {
    goldProductId: row.gid,
    name: row.name,
    nameEn: row.name_en ?? undefined,
    imageUrl: row.image_url ?? undefined,
    imageUrls: [],
    ...(row.listed === false ? { unlisted: true } : {}),
    price: top?.price ?? 0,
    regularPrice: top?.regularPrice,
    discountPct: top?.discountPct,
    marketPrice: row.m === null ? undefined : Number(row.m),
    chain: top?.chain ?? { id: '', slug: '', name: '' },
    chainsSelling: Number(row.n),
    offers,
  };
};

/** posno from the diet flags (gold_product_dietary's rule): strict = no
 *  meat, fish, dairy, egg or oil; fish_oil = no meat, dairy or egg; null
 *  while meat, dairy or egg is unknown */
export const posnoOf = (d: {
  containsMeat?: boolean | null;
  containsFish?: boolean | null;
  containsDairy?: boolean | null;
  containsEgg?: boolean | null;
  containsOil?: boolean | null;
}): TPosno => {
  const core = [d.containsMeat, d.containsDairy, d.containsEgg];
  if (core.some((v) => v === true)) return 'no';
  if (core.some((v) => v === null || v === undefined)) return null;
  return d.containsFish === false && d.containsOil === false ? 'strict' : 'fish_oil';
};

const trimNumber = (n: number): string => String(Number(n.toFixed(3)));

/** "500 g", "1.5 l", "4 × 100 g", "10 pcs": size_value is per item */
export const sizeLabelOf = (value: number | null, unit: string | null, packageSize: number): string | undefined => {
  if (value === null || !unit || value <= 0) return undefined;
  let one: string;
  if (unit === 'g') one = value >= 1000 ? `${trimNumber(value / 1000)} kg` : `${trimNumber(value)} g`;
  else if (unit === 'ml') one = value >= 1000 ? `${trimNumber(value / 1000)} l` : `${trimNumber(value)} ml`;
  else if (unit === 'l') one = `${trimNumber(value)} l`;
  else if (unit === 'count') one = `${trimNumber(value)} pcs`;
  else one = `${trimNumber(value)} ${unit}`;
  return packageSize > 1 ? `${packageSize} × ${one}` : one;
};

/** a store row for the chain page: geocoded from a neighbourhood or town
 *  (confidence under 0.9) is approximate; seeded coordinates (KAM) have no
 *  confidence and are exact */
export type TStoreRow = {
  id: string;
  name: string;
  address: string | null;
  /** stores.town: the town set once by services/ingest's set_store_towns.py
   *  (or a person), never the chain's raw city column (migration 0079) */
  town: string | null;
  lat: string | null;
  lng: string | null;
  geocode_confidence: string | null;
};

export const EXACT_GEOCODE_CONFIDENCE = 0.9;

export const toChainStore = (r: TStoreRow): IChainStore => {
  const hasPoint = r.lat !== null && r.lng !== null;
  return {
    id: r.id,
    name: r.name,
    // the label chains repeat in every column isn't an address
    address: r.address && r.address !== r.name ? r.address : undefined,
    city: r.town ?? undefined,
    lat: hasPoint ? Number(r.lat) : undefined,
    lng: hasPoint ? Number(r.lng) : undefined,
    approximate: hasPoint && r.geocode_confidence !== null && Number(r.geocode_confidence) < EXACT_GEOCODE_CONFIDENCE,
  };
};

/** towns with a store, most stores first (stores without a town left out) */
export const storeCities = (stores: IChainStore[]): { city: string; count: number }[] => {
  const counts = new Map<string, number>();
  for (const s of stores) if (s.city) counts.set(s.city, (counts.get(s.city) ?? 0) + 1);
  return [...counts]
    .map(([city, count]) => ({ city, count }))
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, 'mk'));
};

/** the in-memory form of the compare list's SQL search (deals): every word
 *  of `q` (up to 8) in the names, any order, in the search spelling; no near
 *  spellings here */
export const matchesSearch = (q: string, names: (string | undefined)[]): boolean => {
  const haystack = searchSkeleton(names.filter(Boolean).join(' '));
  return searchWords(q).every((word) => haystack.includes(word));
};

/** the hero's order per request: paid places 1-3 first in place order, then
 *  every other chain shuffled anew, so no unpaid chain always leads */
export const heroSlideOrder = <T extends { chain: { heroPosition?: number } }>(
  slides: readonly T[],
  random: () => number = Math.random,
): T[] => {
  const paid = slides.filter((s) => s.chain.heroPosition).sort((a, b) => (a.chain.heroPosition ?? 0) - (b.chain.heroPosition ?? 0));
  const rest = slides.filter((s) => !s.chain.heroPosition);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [...paid, ...rest];
};

/** products() `fresh`: new-product ids, newest first */
export interface INewProducts {
  market: string[];
  byChain: Map<string, string[]>;
}

/** the new-product query's rows (newest first) as lists: a chain's own
 *  (trusted rows) and the market's (a product once, from its first chain) */
export const newProductLists = (rows: { chain_id: string; gid: string; ok: boolean; market: boolean }[]): INewProducts => {
  const market: string[] = [];
  const seen = new Set<string>();
  const byChain = new Map<string, string[]>();
  for (const r of rows) {
    if (r.ok) {
      const list = byChain.get(r.chain_id);
      if (list) list.push(r.gid);
      else byChain.set(r.chain_id, [r.gid]);
    }
    if (r.market && !seen.has(r.gid)) {
      seen.add(r.gid);
      market.push(r.gid);
    }
  }
  return { market, byChain };
};

/** each chain's price level from its department rows (those with an index):
 *  the index weighted by products compared, and every department, most
 *  products compared first. A chain under `minCompared` gets none. */
export const priceLevels = (rows: IDepartmentStatRow[], minCompared: number): Map<string, ILandingPriceLevel> => {
  const byChain = new Map<string, IDepartmentStatRow[]>();
  for (const r of rows) {
    if (r.priceIndex === null || r.productsCompared <= 0) continue;
    byChain.set(r.chainId, [...(byChain.get(r.chainId) ?? []), r]);
  }
  const out = new Map<string, ILandingPriceLevel>();
  for (const [chainId, list] of byChain) {
    const compared = list.reduce((n, r) => n + r.productsCompared, 0);
    if (compared < minCompared) continue;
    const index = list.reduce((n, r) => n + (r.priceIndex as number) * r.productsCompared, 0) / compared;
    out.set(chainId, {
      index: Math.round(index * 1000) / 1000,
      productsCompared: compared,
      departments: [...list]
        .sort((a, b) => b.productsCompared - a.productsCompared || a.departmentNameEn.localeCompare(b.departmentNameEn))
        .map((r) => ({
          id: r.departmentId,
          name: r.departmentName,
          nameEn: r.departmentNameEn,
          nameSq: r.departmentNameSq,
          index: r.priceIndex as number,
          productsCompared: r.productsCompared,
        })),
    });
  }
  return out;
};

/** one chain and department's shelf price moves (landing.service priceMoves) */
export interface IPriceMoveRow {
  chainId: string;
  since: string;
  day: string;
  departmentId: string;
  name: string;
  nameEn: string;
  nameSq?: string;
  compared: number;
  down: number;
  up: number;
}

/** each chain's moves summed over its departments, with the department that
 *  changed most; a chain under `minCompared` products gets none */
export const priceMovesByChain = (rows: IPriceMoveRow[], minCompared: number): Map<string, ILandingPriceMoves> => {
  const out = new Map<string, ILandingPriceMoves>();
  const top = new Map<string, IPriceMoveRow>();
  for (const r of rows) {
    const m = out.get(r.chainId) ?? { since: r.since, day: r.day, compared: 0, down: 0, up: 0 };
    m.compared += r.compared;
    m.down += r.down;
    m.up += r.up;
    out.set(r.chainId, m);
    const best = top.get(r.chainId);
    if (r.down + r.up > 0 && (!best || r.down + r.up > best.down + best.up)) top.set(r.chainId, r);
  }
  for (const [chainId, m] of out) {
    if (m.compared < minCompared) {
      out.delete(chainId);
      continue;
    }
    const t = top.get(chainId);
    if (t) m.topDepartment = { id: t.departmentId, name: t.name, nameEn: t.nameEn, nameSq: t.nameSq, down: t.down, up: t.up };
  }
  return out;
};

/** a chain's run of days at one price, both ends included */
export interface IPriceRun {
  chainId: string;
  price: number;
  firstDay: string;
  lastDay: string;
}

const dayNumber = (day: string) => Math.round(Date.parse(day) / 86_400_000);
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The lowest price at any chain on each of the last `days` days, today
 * included, as its lowest, highest and median day. Only chains priced on
 * enough of them count; undefined when today's cheapest isn't one.
 */
function pricesOver(
  day: string,
  days: number,
  today: { chainId: string; price: number }[],
  runs: IPriceRun[],
): { price: number; low: number; high: number; usual: number } | undefined {
  if (today.length === 0) return undefined;
  const last = dayNumber(day) - 1;
  const first = last - days + 2;
  const inside = runs.flatMap((r) => {
    const from = Math.max(dayNumber(r.firstDay), first);
    const to = Math.min(dayNumber(r.lastDay), last);
    return from <= to ? [{ chainId: r.chainId, price: cents(r.price), from, to }] : [];
  });
  const daysOf = new Map<string, number>();
  for (const r of inside) daysOf.set(r.chainId, (daysOf.get(r.chainId) ?? 0) + r.to - r.from + 1);
  // rounded: 0.8 * 30 isn't quite 24
  const enough = Math.ceil(Math.round(days * PRICE_CHECK_MIN_COVERAGE * 100) / 100);
  const isKnown = (chainId: string) => (daysOf.get(chainId) ?? 0) + 1 >= enough;

  const price = Math.min(...today.map((o) => cents(o.price)));
  if (!today.some((o) => cents(o.price) === price && isKnown(o.chainId))) return undefined;

  const byDay = new Map<number, number>([[last + 1, price]]);
  for (const r of inside) {
    if (!isKnown(r.chainId)) continue;
    for (let n = r.from; n <= r.to; n++) byDay.set(n, Math.min(byDay.get(n) ?? Infinity, r.price));
  }
  const sorted = [...byDay.values()].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const usual = cents((sorted[Math.ceil(mid) - 1] + sorted[Math.floor(mid)]) / 2);
  return { price, low: sorted[0], high: sorted[sorted.length - 1], usual };
}

/** whether any chain, however few of its days are known, was cheaper than
 *  `price` in the last `days` days: then today's isn't the lowest */
const wasCheaper = (day: string, days: number, price: number, runs: IPriceRun[]) =>
  runs.some(
    (r) =>
      cents(r.price) < price &&
      dayNumber(r.lastDay) > dayNumber(day) - days &&
      dayNumber(r.firstDay) < dayNumber(day),
  );

/**
 * The longest time today's lowest price is the lowest or the highest of, and
 * clearly off its usual price: one that hasn't moved is neither. "Highest"
 * looks only at the chains selling it today: a cheaper one that is out of
 * stock would turn the others' ordinary price into a record. The whole
 * archive counts as a time of its own once it is longer than the months it
 * covers; a time longer than the archive says nothing yet.
 */
export function priceRecordOf(
  day: string,
  today: { chainId: string; price: number }[],
  runs: IPriceRun[],
): IPriceRecord | undefined {
  const archived = dayNumber(day) - dayNumber(PRICE_HISTORY_START) + 1;
  const months = PRICE_RECORD_MONTHS.filter((m) => m.days <= archived).reverse();
  const times: { days: number; months?: number; since?: string }[] = [
    ...(archived > (months[0]?.days ?? Infinity) ? [{ days: archived, since: PRICE_HISTORY_START }] : []),
    ...months,
  ];
  const selling = new Set(today.map((o) => o.chainId));
  const sellingRuns = runs.filter((r) => selling.has(r.chainId));
  for (const { days, ...time } of times) {
    const all = pricesOver(day, days, today, runs);
    if (
      all &&
      all.price === all.low &&
      all.price <= all.usual * (1 - PRICE_CHECK_MIN_SHARE) &&
      !wasCheaper(day, days, all.price, runs)
    ) {
      return { kind: PriceRecordEnum.Lowest, ...time, usual: all.usual };
    }
    const now = pricesOver(day, days, today, sellingRuns);
    if (now && now.price === now.high && now.price >= now.usual * (1 + PRICE_CHECK_MIN_SHARE)) {
      return { kind: PriceRecordEnum.Highest, ...time, usual: now.usual };
    }
  }
  return undefined;
}

/**
 * "Is this a good price?": today's cheapest offer against the last
 * PRICE_CHECK_DAYS days, and the longest time it is a record of. undefined
 * when there isn't enough history to say.
 */
export function priceCheckOf(
  day: string,
  today: { chainId: string; price: number }[],
  runs: IPriceRun[],
): IProductPriceCheck | undefined {
  const over = pricesOver(day, PRICE_CHECK_DAYS, today, runs);
  if (!over) return undefined;
  const { price, low, usual } = over;
  const isBelow = price <= usual * (1 - PRICE_CHECK_MIN_SHARE);
  const verdict = isBelow
    ? price === low && !wasCheaper(day, PRICE_CHECK_DAYS, price, runs)
      ? PriceVerdictEnum.Lowest
      : PriceVerdictEnum.Good
    : price >= usual * (1 + PRICE_CHECK_MIN_SHARE)
      ? PriceVerdictEnum.High
      : PriceVerdictEnum.Usual;
  const record = priceRecordOf(day, today, runs);
  return { day, days: PRICE_CHECK_DAYS, ...over, verdict, ...(record ? { record } : {}) };
}

/**
 * One chain's price over time for the graph, today's price last: runs at one
 * price joined, and days its archive misses carried (see
 * PRICE_HISTORY_MAX_GAP_DAYS). `runs` are one chain's.
 */
export function priceHistorySteps(day: string, today: number | undefined, runs: Omit<IPriceRun, 'chainId'>[]): IPriceHistoryStep[] {
  const before = (d: string) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10);
  const all = [
    ...runs.filter((r) => r.firstDay < day).map((r) => ({ price: cents(r.price), from: r.firstDay, to: r.lastDay < day ? r.lastDay : before(day) })),
    ...(today === undefined ? [] : [{ price: cents(today), from: day, to: day }]),
  ].sort((a, b) => a.from.localeCompare(b.from));
  const out: IPriceHistoryStep[] = [];
  for (const step of all) {
    const last = out[out.length - 1];
    if (last && last.price === step.price) last.to = step.to;
    else {
      if (last && dayNumber(step.from) - dayNumber(last.to) - 1 <= PRICE_HISTORY_MAX_GAP_DAYS) last.to = before(step.from);
      out.push(step);
    }
  }
  return out;
}
