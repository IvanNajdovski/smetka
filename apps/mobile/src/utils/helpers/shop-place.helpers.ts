import type { IShopPrefs, TShopPlace } from '@smetka/shared-types';

/** where they shop: the saved place, else the town saved before places existed */
export const savedShopPlace = (shop: IShopPrefs, town: string | undefined): TShopPlace | undefined =>
  shop.place ?? (town ? { town } : undefined);

/** the settings to save for a newly picked place (none: cleared). `shop` is
 *  replaced whole by the API, so the other prefs go along; the older `town`
 *  is kept in step, or it would come back once the place is cleared. */
export const shopPlacePatch = (shop: IShopPrefs, place: TShopPlace | undefined): { town: string | null; shop: IShopPrefs } => {
  const { place: _old, ...rest } = shop;
  return { town: place && 'town' in place ? place.town : null, shop: place ? { ...rest, place } : rest };
};

/** prefs as they're saved: a position only read quietly (never picked) stays
 *  out, or changing the distance would pin them to where they stood */
export const withoutQuietPlace = (prefs: IShopPrefs, quiet: TShopPlace | undefined): IShopPrefs => {
  if (!quiet || prefs.place !== quiet) return prefs;
  const { place: _quiet, ...rest } = prefs;
  return rest;
};
