import type { DehydratedState, Query, QueryKey } from '@tanstack/react-query';

type TKeptQuery = DehydratedState['queries'][number];

/** the account's own: gone at sign-out, kept however old, and put away first */
const ACCOUNT_KEYS = ['me', 'user-settings', 'watchlist'];
/** the rest worth opening without a connection. Receipts and spending aren't */
const PUBLIC_KEYS = ['shop', 'price-check', 'products', 'deals', 'collections', 'chains', 'cheaper'];

/** prices older than this say nothing */
export const OFFLINE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
/** Android reads at most 2 MB of a stored value; Cyrillic takes two bytes a letter */
export const OFFLINE_MAX_CHARS = 700_000;

const rootOf = (key: QueryKey) => String(key[0]);
// a guest's settings are on the phone already
const isGuestSettings = (key: QueryKey) => key[0] === 'user-settings' && key[1] === 'guest';

/** whether a query's answer came from the API: a guest's settings are read from the phone */
export const isNetworkQuery = (key: QueryKey): boolean => !isGuestSettings(key);

export const isAccountQuery = (key: QueryKey): boolean => ACCOUNT_KEYS.includes(rootOf(key));

/** a list scrolled far or a typed search isn't kept */
const isBrowsedFar = (query: Pick<Query, 'queryKey' | 'state'>) => {
  const pages = (query.state.data as { pages?: unknown[] } | undefined)?.pages;
  const filter = query.queryKey.find((part) => part && typeof part === 'object') as { q?: string } | undefined;
  return (Array.isArray(pages) && pages.length > 1) || Boolean(filter?.q);
};

/** which answers are kept on the phone. One whose refresh failed still is:
 *  that's exactly when it's needed */
export const isKeptOffline = (query: Pick<Query, 'queryKey' | 'state'>): boolean => {
  const { queryKey, state } = query;
  if (state.data === undefined || isGuestSettings(queryKey)) return false;
  return isAccountQuery(queryKey) || (PUBLIC_KEYS.includes(rootOf(queryKey)) && !isBrowsedFar(query));
};

/** a kept answer as it was when it arrived, without a later failure */
const asAnswered = (query: TKeptQuery): TKeptQuery => ({
  ...query,
  state: {
    ...query.state,
    status: 'success',
    fetchStatus: 'idle',
    error: null,
    errorUpdateCount: 0,
    errorUpdatedAt: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
  },
});

/**
 * The answers to put away: not the old ones, and only as many as the phone
 * can read back. The account's and the shopping plan go first, then the
 * latest.
 */
export const pickKept = (queries: TKeptQuery[], now: number, maxChars = OFFLINE_MAX_CHARS): TKeptQuery[] => {
  const rank = ({ queryKey }: TKeptQuery) => (isAccountQuery(queryKey) ? 0 : queryKey[0] === 'shop' ? 1 : 2);
  let left = maxChars;
  return queries
    .filter(({ queryKey, state }) => isAccountQuery(queryKey) || now - state.dataUpdatedAt < OFFLINE_MAX_AGE_MS)
    .map(asAnswered)
    .sort((a, b) => rank(a) - rank(b) || b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .filter((query) => {
      const size = JSON.stringify(query).length;
      if (size > left) return false;
      left -= size;
      return true;
    });
};
