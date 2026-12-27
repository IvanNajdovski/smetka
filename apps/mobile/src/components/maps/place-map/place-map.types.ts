import type { IShopPrefs, TShopPlace } from '@smetka/shared-types';

export interface IPlaceMapProps {
  /** the place saved now: the map opens on it */
  place?: TShopPlace;
  /** the confirmed place, rounded like every position we save */
  onConfirm: (place: TShopPlace) => void;
  /** the area drawn around the pin */
  maxKm?: IShopPrefs['maxKm'];
  disabled?: boolean;
}
