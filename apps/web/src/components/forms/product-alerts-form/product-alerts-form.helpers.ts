import type { IProductAlertRule, IProductAlertRules } from '@smetka/shared-types';
import type { TProductAlertRuleInput } from '@smetka/validation';

import type { TPriceMode } from './product-alerts-form.types';

export const priceModeOf = (rule: IProductAlertRule | undefined): TPriceMode =>
  rule?.target == null ? 'default' : rule.target ? 'target' : 'drop';

interface IAlertFormValues {
  isAvailability: boolean;
  isPrices: boolean;
  market: string;
  branches: string[];
  mode: TPriceMode;
  target: string;
  chain: string;
  store: string;
  isWeekly: boolean;
}

// what PATCH /savings/rules/:id gets: with price alerts off, the saved price
// rule is kept as it was
export const toRuleInput = (values: IAlertFormValues, rule: IProductAlertRule | undefined): TProductAlertRuleInput => ({
  availability: values.isAvailability
    ? { chain: values.market, stores: values.branches, only: !values.isPrices }
    : null,
  target: !values.isPrices ? (rule?.target ?? null) : values.mode === 'default' ? null : values.mode === 'drop' ? 0 : Number(values.target),
  store: !values.isPrices ? (rule?.store ?? null) : values.store || null,
  chain: !values.isPrices ? (rule?.chain ?? null) : values.chain || null,
  weekly: !values.isPrices ? (rule?.weekly ?? false) : values.isWeekly,
});

export const availabilityMarkets = (chains: IProductAlertRules['chains'], town: string, favorites: string[]) =>
  chains
    .map((c) => ({
      ...c,
      count: town ? (c.towns?.[town] ?? 0) : Object.values(c.towns ?? {}).reduce((sum, n) => sum + n, 0),
    }))
    .filter((c) => !town || c.count)
    .sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)) || b.count - a.count);
