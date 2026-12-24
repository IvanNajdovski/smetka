import { TrafficFilterEnum } from '@smetka/shared-types';
import type { TTrafficVisitorsQuery } from '@smetka/validation';

export const TRAFFIC_PAGE_SIZE = 20;

export const TRAFFIC_FILTERS = [
  { key: TrafficFilterEnum.Suspicious, label: 'Suspicious' },
  { key: TrafficFilterEnum.OverLimit, label: 'Over a daily limit' },
  { key: TrafficFilterEnum.Hosting, label: 'Hosting company' },
  { key: TrafficFilterEnum.Shared, label: 'Many browsers' },
  { key: TrafficFilterEnum.Blocked, label: 'Blocked' },
];

/** UTC days, today included */
export const TRAFFIC_RANGES = [
  { value: '1', label: 'Today (UTC)' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
];

export const TRAFFIC_SORTS: { value: TTrafficVisitorsQuery['sort']; label: string }[] = [
  { value: 'listing', label: 'Most products taken' },
  { value: 'requests', label: 'Most requests' },
  { value: 'product', label: 'Most product pages' },
  { value: 'barcode', label: 'Most barcode searches' },
  { value: 'last_seen', label: 'Last seen first' },
];

/** the URL's `days`, or today for anything else */
export const rangeOf = (value: string | undefined): TTrafficVisitorsQuery['days'] => (value === '7' ? 7 : value === '30' ? 30 : 1);
