import type { ILandingOffer } from '@smetka/shared-types';

export interface IPriceRangeProps {
  priceRange: NonNullable<ILandingOffer['priceRange']>;
  className?: string;
}
