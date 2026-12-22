import type { IShopPrefs } from '@smetka/shared-types';

export interface IShopPrefsSheetProps {
  prefs: IShopPrefs;
  /** each change (only what changes), saved at once */
  onChange: (change: IShopPrefs) => void;
  /** the trip's budget (Shopping only) */
  budget?: number | null;
  onBudget?: (budget: number | null) => void;
  onClose: () => void;
}
