import type { IShopPrefs, TShopPlace } from '@smetka/shared-types';

export interface IPlaceButtonProps {
  /** the place saved now */
  place?: TShopPlace;
  onChange: (place: TShopPlace) => void;
  /** how far the stores may be; none: no limit */
  maxKm: IShopPrefs['maxKm'];
  onMaxKm: (km: IShopPrefs['maxKm']) => void;
}
