import type { TGoldImageCheckReason } from '@smetka/shared-types';

export const IMAGE_CHECK_REASON_LABELS: Record<TGoldImageCheckReason, string> = {
  found_for_listing: 'Found for this listing',
  brand_left: 'Added while this listing (another brand) was here',
};
