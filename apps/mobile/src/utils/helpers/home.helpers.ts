import type { IMonthlySpending, TLandingDeal } from '@smetka/shared-types';

import { isAsideOffer } from './offer.helpers';

// The personal Home's sums (docs/tasks/mobile-app.md, Navigation > Home),
// pure so they are unit-tested

/** "2026-12" for a date, in the phone's time zone (spending months are Skopje's, the phone's in practice) */
export const monthKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

/** the month before "2026-01" is "2025-12" */
export const previousMonthKey = (month: string): string => {
  const [year, monthNumber] = month.split('-').map(Number);
  return monthNumber === 1 ? `${year - 1}-12` : `${year}-${String(monthNumber - 1).padStart(2, '0')}`;
};

export interface IMonthComparison {
  month: string;
  total: number;
  receiptCount: number;
  previousTotal?: number;
  /** total against the previous month's, rounded percent; absent without one */
  changePct?: number;
}

/** this month's spending (0 with no receipt yet) against last month's */
export const compareMonths = (months: IMonthlySpending[], now: Date): IMonthComparison => {
  const month = monthKey(now);
  const current = months.find((m) => m.month === month);
  const previous = months.find((m) => m.month === previousMonthKey(month));
  const total = current?.total ?? 0;
  return {
    month,
    total,
    receiptCount: current?.receiptCount ?? 0,
    previousTotal: previous?.total,
    changePct: previous && previous.total > 0 ? Math.round(((total - previous.total) / previous.total) * 100) : undefined,
  };
};

/**
 * Deals on my products: followed or bought products (the watchlist) on
 * promotion today at a chain the user's receipts come from, shown at that
 * chain's price (the deepest cut when several). The watchlist list puts
 * promotions first, so its first page holds them.
 */
export const pickMyDeals = (products: TLandingDeal[], myChainNames: Set<string>, max: number): TLandingDeal[] =>
  products
    .flatMap((product) => {
      const offer = product.offers
        .filter((o) => o.discountPct && !isAsideOffer(o) && myChainNames.has(o.chain.name))
        .sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0))[0];
      return offer
        ? [{ ...product, chain: offer.chain, price: offer.price, regularPrice: offer.regularPrice, discountPct: offer.discountPct }]
        : [];
    })
    .sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0))
    .slice(0, max);
