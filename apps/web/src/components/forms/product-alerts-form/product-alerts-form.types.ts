import type { IProductAlertRule, IProductAlertRules } from '@smetka/shared-types';

export interface IProductAlertsFormProps {
  goldProductId: string;
  /** the product's current rule, undefined for none */
  rule: IProductAlertRule | undefined;
  chains: IProductAlertRules['chains'];
  onSaved: () => void;
  onCancel: () => void;
}

/** the price condition: the standard rules, any drop, or a target price */
export type TPriceMode = 'default' | 'drop' | 'target';
