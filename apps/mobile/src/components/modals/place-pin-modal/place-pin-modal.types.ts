import type { TShopPlace } from '@smetka/shared-types';

import type { Point } from '@/components/maps/route.helpers';

export interface IPlacePinModalProps {
  /** the place saved now: the map opens on it */
  place?: TShopPlace;
  /** the picked point, rounded like every position we save */
  onPin: (point: Point) => void;
  onClose: () => void;
}
