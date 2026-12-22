import type { IShopPrefs, TShopPlace } from '@smetka/shared-types';

/** where they shop: the saved place, else the town saved before places existed */
export const savedShopPlace = (shop: IShopPrefs, town: string | undefined): TShopPlace | undefined =>
  shop.place ?? (town ? { town } : undefined);

/** the settings to change for a newly picked place (none: cleared). The older
 *  `town` is kept in step, or it would come back once the place is cleared. */
export const shopPlacePatch = (place: TShopPlace | undefined): { town: string | null; shop: IShopPrefs } => ({
  town: place && 'town' in place ? place.town : null,
  shop: { place },
});
