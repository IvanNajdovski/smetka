import { ShopPreferenceEnum } from '@smetka/shared-types';

export const SHOP_PREFS_PREFERENCES = [
  { value: ShopPreferenceEnum.Balanced, label: 'prefBalanced', hint: 'prefBalancedHint' },
  { value: ShopPreferenceEnum.Cheapest, label: 'prefCheapest', hint: 'prefCheapestHint' },
  { value: ShopPreferenceEnum.Closest, label: 'prefClosest', hint: 'prefClosestHint' },
] as const;
