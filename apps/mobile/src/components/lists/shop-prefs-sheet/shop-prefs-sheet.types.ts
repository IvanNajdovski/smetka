import type { IShopPrefs } from '@smetka/shared-types';

export interface IShopPrefsSheetProps {
  prefs: IShopPrefs;
  /** each change, saved at once */
  onChange: (prefs: IShopPrefs) => void;
  /** the trip's budget (Shopping only) */
  budget?: number | null;
  onBudget?: (budget: number | null) => void;
  onClose: () => void;
}
