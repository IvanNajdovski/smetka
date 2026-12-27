import type { IShopPrefs, TShopPlace } from '@smetka/shared-types';

export interface IPlaceTabsProps {
  /** the place saved now: its tab opens */
  place?: TShopPlace;
  onChange: (place: TShopPlace) => void;
  /** how far the stores may be; none: no limit */
  maxKm: IShopPrefs['maxKm'];
  onMaxKm: (km: IShopPrefs['maxKm']) => void;
  disabled?: boolean;
}
