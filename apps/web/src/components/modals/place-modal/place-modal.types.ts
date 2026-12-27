import type { TShopPlace } from '@smetka/shared-types';

import type { TShopMaxKm } from '@/components/layouts/shop-plan-panel/shop-plan-panel.types';

export interface IPlaceModalProps {
  /** the place saved now: its tab opens */
  place?: TShopPlace;
  onChange: (place: TShopPlace) => void;
  /** how far the stores may be */
  maxKm: TShopMaxKm;
  onMaxKm: (km: TShopMaxKm) => void;
  onClose: () => void;
}
