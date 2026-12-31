import type { ISpendingBreakdown } from '@smetka/shared-types';

import type { ISpendingPart } from '@/components/charts/spending-ring/spending-ring.types';
import { localName } from '@/utils/helpers/locale-name.helpers';

import { SpendingSplitEnum } from './spending-breakdown-card.types';

export const UNSORTED_ID = 'unsorted';
export const UNKNOWN_ID = 'unknown';

interface ILabels {
  unsorted: string;
  unknownMarket: string;
  /** for what sits on a department itself */
  other: string;
}

/** the ring's parts: the markets, the departments, or one department's subcategories */
export const spendingParts = (
  data: ISpendingBreakdown,
  split: SpendingSplitEnum,
  departmentId: string | undefined,
  locale: string,
  labels: ILabels,
): ISpendingPart[] => {
  if (split === SpendingSplitEnum.Markets)
    return data.chains.map(({ chain, total }) => ({
      id: chain?.id ?? UNKNOWN_ID,
      label: chain?.name ?? labels.unknownMarket,
      amount: total,
      isNeutral: !chain,
    }));
  const department = data.departments.find((d) => d.id === departmentId);
  const rows = department?.subcategories ?? data.departments;
  const parts: ISpendingPart[] = rows.map((c) => ({
    id: c.id,
    label: localName(locale, { mk: c.name, en: c.nameEn, sq: c.nameSq }),
    amount: c.total,
  }));
  const rest = department ? department.total - rows.reduce((sum, c) => sum + c.total, 0) : data.uncategorized;
  // under a denar is rounding
  if (rest >= 1) parts.push({ id: UNSORTED_ID, label: department ? labels.other : labels.unsorted, amount: rest, isNeutral: true });
  return parts;
};

export type TSpendingChangeKey = 'more' | 'less' | 'same' | 'noneBefore';

/** how an amount changed since the month before, in whole percents */
export const spendingChange = (now: number, before: number): { key: TSpendingChangeKey; pct: number } => {
  if (before <= 0) return { key: 'noneBefore', pct: 0 };
  const pct = Math.round(((now - before) / before) * 100);
  return { key: pct > 0 ? 'more' : pct < 0 ? 'less' : 'same', pct: Math.abs(pct) };
};
