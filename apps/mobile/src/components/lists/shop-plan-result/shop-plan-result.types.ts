import type { IShopPlanResult, ShopPreferenceEnum } from '@smetka/shared-types';

import type { IShopChoice } from '@/hooks/use-shop-plan/use-shop-plan.helpers';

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
  /** the trip's lines: the ticked ones make the basket */
  items: { id: string; checked: boolean }[];
  /** chains to suggest first (the account's favourite chains, else the lists' stores) */
  preferredChainIds?: readonly string[];
  /** the option picked before, opened instead of the one answer */
  picked?: IShopChoice;
  /** a store picked here */
  onPick?: (choice: IShopChoice) => void;
  /** plan with (true) or without the stores closed today */
  onToggleClosed?: (isIncluded: boolean) => void;
}
