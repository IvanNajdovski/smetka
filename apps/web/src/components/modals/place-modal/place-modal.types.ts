import type { TShopPlace } from '@smetka/shared-types';

export interface IPlaceModalProps {
  /** the place saved now: its tab opens */
  place?: TShopPlace;
  onChange: (place: TShopPlace) => void;
  onClose: () => void;
}
