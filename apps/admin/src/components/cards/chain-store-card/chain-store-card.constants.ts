import type { TStoreBusinessStatus } from '@smetka/shared-types';

import type { TEffectiveSource, TOpenState } from './chain-store-card.types';

export const STORE_TIME_ZONE = 'Europe/Skopje';

export const SOURCE_LABELS: Record<TEffectiveSource, string> = {
  manual: 'yours',
  site: 'chain',
  google: 'Google',
};

export const OPEN_STATE_STYLES: Record<TOpenState, { dot: string; text: string; label: string }> = {
  open: { dot: 'bg-teal', text: 'text-teal', label: 'Open now' },
  closed: { dot: 'bg-slate', text: 'text-slate', label: 'Closed now' },
  unknown: { dot: 'border border-slate bg-transparent', text: 'text-slate', label: 'No hours' },
  closedTemporarily: { dot: 'bg-amber', text: 'text-amber', label: 'Temporarily closed' },
  closedPermanently: { dot: 'bg-danger', text: 'text-danger', label: 'Permanently closed' },
};

export const STATUS_OPTIONS: { value: TStoreBusinessStatus; label: string }[] = [
  { value: 'OPERATIONAL', label: 'Open (operating)' },
  { value: 'CLOSED_TEMPORARILY', label: 'Temporarily closed' },
  { value: 'CLOSED_PERMANENTLY', label: 'Permanently closed' },
];

export const DAY_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** where a store's pin came from (stores.geocode_source) */
export const PIN_SOURCE_LABELS: Record<string, string> = {
  manual: 'your pin',
  feed: 'chain’s feed',
  site: 'chain’s site',
  google: 'Google',
  nominatim: 'OpenStreetMap search',
  osm: 'OpenStreetMap',
};

export const PIN_ERRORS: Record<'short' | 'none' | 'outside', string> = {
  short:
    'A short maps.app.goo.gl link has no coordinates in it. Open it, right-click the shop’s pin and click the numbers at the top to copy them, then paste those.',
  none: 'No coordinates found. Paste them as "41.977132, 21.443735" or a full Google Maps link.',
  outside: 'That point is outside North Macedonia.',
};
