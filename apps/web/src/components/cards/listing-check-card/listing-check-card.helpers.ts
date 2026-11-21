import type { IListingCheckMember } from '@smetka/shared-types';

import { CHECK_BLOCKER_LABELS } from './listing-check-card.constants';

export const blockerLabel = (blocker: string): string => CHECK_BLOCKER_LABELS[blocker] ?? blocker;

/** "6 x 16.5 g", "500 ml", or undefined without a size. */
export const formatListingSize = (value?: number, unit?: string, packageSize = 1): string | undefined => {
  if (value === undefined || !unit) return undefined;
  const size = `${value.toLocaleString()} ${unit === 'count' ? 'pcs' : unit}`;
  return packageSize > 1 ? `${packageSize} x ${size}` : size;
};

/** size and median price of one listing, for its row */
export const listingFacts = (m: IListingCheckMember): string =>
  [formatListingSize(m.sizeValue, m.sizeUnit, m.packageSize) ?? '—', m.price !== undefined ? `${m.price.toLocaleString()} ден` : null]
    .filter(Boolean)
    .join(' · ');
