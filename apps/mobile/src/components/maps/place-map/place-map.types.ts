import type { TShopPlace } from '@smetka/shared-types';

export interface IPlaceMapProps {
  /** the place saved now: the map opens on it */
  place?: TShopPlace;
  /** the confirmed place, rounded like every position we save */
  onConfirm: (place: TShopPlace) => void;
  disabled?: boolean;
}
