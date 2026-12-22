import { ShopPreferenceEnum } from '@smetka/shared-types';

/** the distances offered with a location */
export const SHOP_PREFS_KM = [1, 3, 5, 10] as const;

export const SHOP_PREFS_PREFERENCES = [
  { value: ShopPreferenceEnum.Balanced, label: 'prefBalanced', hint: 'prefBalancedHint' },
  { value: ShopPreferenceEnum.Cheapest, label: 'prefCheapest', hint: 'prefCheapestHint' },
  { value: ShopPreferenceEnum.Closest, label: 'prefClosest', hint: 'prefClosestHint' },
] as const;
