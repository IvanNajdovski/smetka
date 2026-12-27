import type { IShopPrefs } from '@smetka/shared-types';

export interface IDistanceChipsProps {
  /** none: no limit */
  value: IShopPrefs['maxKm'];
  onChange: (km: IShopPrefs['maxKm']) => void;
}
