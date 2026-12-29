import type { IChainInflation, IInflationByChain } from '@smetka/shared-types';

/** compared with this many months ago */
export const INFLATION_MONTHS = [3, 6, 12] as const;
/** fewer products than this say little about a chain */
export const INFLATION_MIN_PRODUCTS = 20;
/** a price is the one held longest over this many days, up to the date */
export const INFLATION_WINDOW_DAYS = 7;

export interface IInflationChainRow {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  logo_on_dark: boolean;
}

export interface IBuildInflationInput {
  /** what was bought, by gold product (g) and the chain it was bought at (c): packs and what was paid */
  basket: { g: string; c: string; q: number; paid: number }[];
  /** each product's price at each chain: `months` ago, 0 = now */
  prices: { g: string; c: string; months: number; price: number }[];
  /** the first day each chain priced any of the products, and each period's date */
  firstDays: { c: string; day: string }[];
  dates: { months: number; day: string }[];
  chains: IInflationChainRow[];
}

/**
 * The basket bought at one chain only, chain by chain: only products the
 * chain priced both now and then count, never one with a guessed or paid
 * price, so a chain's change is its own. A lower change isn't a cheaper
 * chain, so each period also carries what its products cost there and where
 * they were bought, both now.
 */
export function buildChainInflation({ basket, prices, firstDays, dates, chains }: IBuildInflationInput): IInflationByChain {
  const packs = new Map<string, number>();
  const paidAt = new Map<string, number>();
  for (const b of basket) {
    packs.set(b.g, (packs.get(b.g) ?? 0) + Number(b.q));
    paidAt.set(b.c, (paidAt.get(b.c) ?? 0) + Number(b.paid));
  }
  const usual = [...paidAt].sort((a, b) => b[1] - a[1])[0]?.[0];
  const priceOf = new Map(prices.map((p) => [`${p.c}|${p.months}|${p.g}`, Number(p.price)]));
  const firstDay = new Map(firstDays.map((f) => [f.c, f.day]));
  const dateOf = new Map(dates.map((d) => [d.months, d.day]));

  // the product where it was bought, now; unknown when one of its chains has no price
  const usualCost = new Map<string, number | undefined>();
  for (const b of basket) {
    const price = priceOf.get(`${b.c}|0|${b.g}`);
    const before = usualCost.has(b.g) ? usualCost.get(b.g) : 0;
    usualCost.set(b.g, price === undefined || before === undefined ? undefined : before + Number(b.q) * price);
  }

  const result = chains.flatMap((chain): IChainInflation[] => {
    const soldNow = [...packs.keys()].filter((g) => priceOf.has(`${chain.id}|0|${g}`));
    if (soldNow.length < INFLATION_MIN_PRODUCTS) return [];
    const row: IChainInflation = {
      chainId: chain.id,
      name: chain.name,
      slug: chain.slug,
      ...(chain.logo_url ? { logoUrl: chain.logo_url } : {}),
      ...(chain.logo_on_dark ? { logoOnDark: true } : {}),
      ...(chain.id === usual ? { isUsual: true } : {}),
      periods: [],
      noHistoryMonths: [],
    };
    for (const months of INFLATION_MONTHS) {
      const both = soldNow.filter((g) => priceOf.has(`${chain.id}|${months}|${g}`));
      if (both.length < INFLATION_MIN_PRODUCTS) {
        const first = firstDay.get(chain.id);
        if (!first || first > (dateOf.get(months) ?? '')) row.noHistoryMonths.push(months);
        continue;
      }
      const sum = { now: 0, then: 0, here: 0, usual: 0 };
      for (const g of both) {
        const q = packs.get(g) as number;
        const now = q * (priceOf.get(`${chain.id}|0|${g}`) as number);
        sum.now += now;
        sum.then += q * (priceOf.get(`${chain.id}|${months}|${g}`) as number);
        const atUsual = usualCost.get(g);
        if (atUsual === undefined) continue;
        sum.here += now;
        sum.usual += atUsual;
      }
      row.periods.push({
        months,
        changePct: Math.round(((sum.now - sum.then) / sum.then) * 1000) / 10,
        products: both.length,
        totalHere: Math.round(sum.here),
        totalUsual: Math.round(sum.usual),
      });
    }
    return row.periods.length || row.noHistoryMonths.length ? [row] : [];
  });
  return { products: packs.size, chains: result };
}
