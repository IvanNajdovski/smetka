import type { IShopPrefs, TShopPlace } from '@smetka/shared-types';

/** where they shop: the saved place, else the town saved before places existed */
export const savedShopPlace = (shop: IShopPrefs, town: string | undefined): TShopPlace | undefined =>
  shop.place ?? (town ? { town } : undefined);

/** the three ways to say where you are ("Your location"'s tabs) */
export enum PlaceKindEnum {
  Current = 'current',
  Map = 'map',
  Town = 'town',
}

export const placeKind = (place: TShopPlace | undefined): PlaceKindEnum | undefined =>
  !place
    ? undefined
    : 'town' in place
      ? PlaceKindEnum.Town
      : place.label === 'gps'
        ? PlaceKindEnum.Current
        : PlaceKindEnum.Map;

/** a point put on the map by hand, here or on the site ("my location" is labelled `gps`) */
export const isPinPlace = (place: TShopPlace | undefined): boolean =>
  placeKind(place) === PlaceKindEnum.Map;

/** the settings to change for a newly picked place (none: cleared). The older
 *  `town` is kept in step, or it would come back once the place is cleared. */
export const shopPlacePatch = (place: TShopPlace | undefined): { town: string | null; shop: IShopPrefs } => ({
  town: place && 'town' in place ? place.town : null,
  shop: { place },
});
