import type { IShopPlanResult, ShopPreferenceEnum } from '@smetka/shared-types';

export interface IShopPlanResultProps {
  result: IShopPlanResult;
  locale: string;
  total: number;
  start?: { lat: number; lng: number };
  /** how the one answer is picked (the saved shopping preference) */
  preference?: ShopPreferenceEnum;
  /** the list's budget: the estimate is shown against it */
  budget?: number | null;
  /** an empty answer's fixes, offered in place */
  fixes?: { widen?: () => void; allMarkets?: () => void };
}
