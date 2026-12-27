import type { IShopPrefs } from '@smetka/shared-types';

export interface IShopPrefsSheetProps {
  /** the saved prefs the draft starts from */
  prefs: IShopPrefs;
  /** Apply: save the draft whole */
  onApply: (prefs: IShopPrefs) => void;
  onClose: () => void;
  /** /shop: the trip's budget, edited here too (no field without onBudget) */
  budget?: number | null;
  onBudget?: (value: number | null) => void;
}
