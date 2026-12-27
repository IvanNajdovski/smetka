import type { IShopTown } from '@smetka/shared-types';

import type { Point } from '@/components/maps/route.helpers';
import type { LocationResultEnum } from '@/utils/services/location.services';

export interface IShopPlacePickerProps {
  hideIntro?: boolean;
  towns?: IShopTown[];
  savedTown?: string;
  isTownsLoading: boolean;
  hasTownsError: boolean;
  onRetryTowns: () => void;
  isLocating: boolean;
  locationError?: LocationResultEnum;
  onUseLocation: () => void;
  onPickTown: (town: IShopTown) => void;
  /** a point put on the map by hand */
  onPickPin: (point: Point) => void;
}
