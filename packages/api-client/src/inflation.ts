import type { IChainInflation, IChainInflationPeriod, ICostWeek, IInflationByChain, IMonthlySpending } from '@smetka/shared-types';

// "My inflation" in both apps: the user's own basket, and the same basket
// bought at one chain only.

/** receipts span this many calendar months, this one included (0 without any) */
export const monthsOfReceipts = (months: IMonthlySpending[], now: Date): number => {
  const oldest = months.map((m) => m.month).sort()[0];
  if (!oldest) return 0;
  const [y0, m0] = oldest.split('-').map(Number);
  return (now.getFullYear() - y0) * 12 + (now.getMonth() + 1 - m0) + 1;
};

/** personal inflation shows once receipts span about 3 months */
export const INFLATION_MIN_MONTHS = 3;
/** the brief's 3, 6 and 12 months, in weeks */
export const INFLATION_PERIODS = [
  { months: 3, weeks: 13 },
  { months: 6, weeks: 26 },
  { months: 12, weeks: 52 },
] as const;

export interface IInflationPoint {
  months: number;
  /** today's basket against the same basket then, rounded to one decimal */
  changePct: number;
}

/**
 * Personal inflation: the user's basket (every saved receipt's products, same
 * quantities, same chains) priced in the latest week against `weeks` before.
 * Only the periods the weekly series reaches.
 */
export const personalInflation = (weeks: ICostWeek[]): IInflationPoint[] => {
  const sorted = [...weeks].sort((a, b) => a.week.localeCompare(b.week));
  const latest = sorted.at(-1);
  if (!latest) return [];
  const latestDay = Date.parse(latest.week);
  return INFLATION_PERIODS.flatMap(({ months, weeks: back }) => {
    const then = sorted.find((w) => Date.parse(w.week) === latestDay - back * 7 * 86_400_000);
    if (!then || then.total <= 0) return [];
    return [{ months, changePct: Math.round(((latest.total - then.total) / then.total) * 1000) / 10 }];
  });
};

export interface IChainInflationRow {
  chain: IChainInflation;
  /** absent: the chain's prices don't go back that far */
  period?: IChainInflationPeriod;
}

/** the periods at least one chain has a figure for, shortest first */
export const inflationMonths = (data: IInflationByChain | undefined): number[] =>
  [...new Set((data?.chains ?? []).flatMap((c) => c.periods.map((p) => p.months)))].sort((a, b) => a - b);

/** the chains for one period: rose least first, the ones without history that far back last */
export const chainInflationRows = (data: IInflationByChain | undefined, months: number): IChainInflationRow[] => {
  const rows = (data?.chains ?? []).flatMap((chain): IChainInflationRow[] => {
    const period = chain.periods.find((p) => p.months === months);
    return period || chain.noHistoryMonths.includes(months) ? [{ chain, period }] : [];
  });
  return rows.sort((a, b) =>
    a.period && b.period
      ? a.period.changePct - b.period.changePct || b.period.products - a.period.products
      : Number(!a.period) - Number(!b.period) || a.chain.name.localeCompare(b.chain.name),
  );
};

export enum InflationPickEnum {
  Usual = 'usual',
  Least = 'least',
  Most = 'most',
}

export interface IInflationPick {
  chain: IChainInflation;
  period: IChainInflationPeriod;
  /** why it is picked, the usual chain first; absent on a chain that only fills up the row */
  reason?: InflationPickEnum;
}

const MAX_PICKS = 3;

/**
 * Home's three chains: the one most was spent at, the one that rose least
 * and the one that rose most, filled up with the next that rose least when
 * one chain is two of them. Rose least first.
 */
export const pickChainInflation = (data: IInflationByChain | undefined, months: number): IInflationPick[] => {
  const all = chainInflationRows(data, months).flatMap(({ chain, period }) => (period ? [{ chain, period }] : []));
  const least = all[0];
  const most = all.at(-1);
  const reasonOf = (row: (typeof all)[number]): InflationPickEnum | undefined => {
    if (row.chain.isUsual) return InflationPickEnum.Usual;
    // one chain, or all at the same change: none rose least or most
    if (least.period.changePct === most!.period.changePct) return undefined;
    if (row === least) return InflationPickEnum.Least;
    return row === most ? InflationPickEnum.Most : undefined;
  };
  const withReason = all.map((row) => ({ ...row, reason: reasonOf(row) }));
  const picked = new Set(
    [...withReason.filter((r) => r.reason), ...withReason.filter((r) => !r.reason)].slice(0, MAX_PICKS),
  );
  return withReason.filter((r) => picked.has(r));
};

/** "+6.3%", "−2%": a price change with its sign; a decimal comma in mk and sq,
 *  written here since not every browser knows Macedonian numbers */
export const signedPct = (changePct: number, locale: string): string => {
  const digits = String(Math.abs(changePct));
  const sign = changePct > 0 ? '+' : changePct < 0 ? '−' : '';
  return `${sign}${locale === 'en' ? digits : digits.replace('.', ',')}%`;
};
