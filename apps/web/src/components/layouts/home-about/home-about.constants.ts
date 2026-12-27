import { CalendarDaysIcon, MapPinIcon, QueueListIcon, ReceiptPercentIcon, ScaleIcon, TagIcon } from '@heroicons/react/24/outline';

import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

/** what the site does today, as keys of Home.features, with their icons
 *  (receipts only where scanning is on) */
export const HOME_FEATURES = [
  { key: 'compare', Icon: ScaleIcon },
  { key: 'promotions', Icon: TagIcon },
  { key: 'list', Icon: QueueListIcon },
  ...(RECEIPTS_ENABLED ? [{ key: 'receipts', Icon: ReceiptPercentIcon } as const] : []),
  { key: 'stores', Icon: MapPinIcon },
  { key: 'daily', Icon: CalendarDaysIcon },
] as const;

/** the torn bottom edge of the receipt card (a mask, not a color) */
export const RECEIPT_EDGE_MASK =
  'conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 14px 100%';
