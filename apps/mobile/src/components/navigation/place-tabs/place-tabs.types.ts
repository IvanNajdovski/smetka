import type { TShopPlace } from '@smetka/shared-types';

export interface IPlaceTabsProps {
  /** the place saved now: its tab opens */
  place?: TShopPlace;
  onChange: (place: TShopPlace) => void;
  disabled?: boolean;
}
