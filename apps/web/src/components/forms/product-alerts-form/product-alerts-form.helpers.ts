import type { IProductAlertRule } from '@smetka/shared-types';
import type { TProductAlertRuleInput } from '@smetka/validation';

import type { TPriceMode } from './product-alerts-form.types';

export const priceModeOf = (rule: IProductAlertRule | undefined): TPriceMode =>
  rule?.target == null ? 'default' : rule.target ? 'target' : 'drop';

interface IAlertFormValues {
  isAvailability: boolean;
  isPrices: boolean;
  market: string;
  isSpecific: boolean;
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
    ? { chain: values.market, stores: values.isSpecific ? values.branches : [], only: !values.isPrices }
    : null,
  target: !values.isPrices ? (rule?.target ?? null) : values.mode === 'default' ? null : values.mode === 'drop' ? 0 : Number(values.target),
  store: !values.isPrices ? (rule?.store ?? null) : values.store || null,
  chain: !values.isPrices ? (rule?.chain ?? null) : values.chain || null,
  weekly: !values.isPrices ? (rule?.weekly ?? false) : values.isWeekly,
});
