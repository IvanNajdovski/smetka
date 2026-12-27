import type { TShopPlace } from '@smetka/shared-types';

export interface IPlaceButtonProps {
  /** the place saved now */
  place?: TShopPlace;
  onChange: (place: TShopPlace) => void;
}
