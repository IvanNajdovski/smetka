import type { IChainDirectory } from '@smetka/shared-types';
import type { Point } from '@/components/maps/route.helpers';

export type Place = Point | { town: string };
/** how far "nearby" reaches, from the shopper or from the middle of their town */
export const NEARBY_KM = 50;

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const isSameTown = (city: string | undefined, town: string) => city?.trim().toLowerCase() === town.trim().toLowerCase();
const middleOf = (pins: Point[]): Point | undefined =>
  pins.length ? { lat: middle(pins.map((p) => p.lat)), lng: middle(pins.map((p) => p.lng)) } : undefined;

/** the middle of a town's stores with an exact pin */
export const townMiddle = (directory: IChainDirectory | undefined, town: string) =>
  middleOf(
    (directory?.chains ?? []).flatMap(({ stores }) =>
      stores.flatMap(({ city, lat, lng, approximate }) =>
        approximate || lat == null || lng == null || !isSameTown(city, town) ? [] : [{ lat, lng }],
      ),
    ),
  );

// every store with an exact pin around the place, nearest first
export function localStores(directory: IChainDirectory | undefined, place?: Place) {
  if (!place) return [];
  const pins = (directory?.chains ?? []).flatMap(({ chain, stores }) =>
    stores.flatMap(({ id, name, address, city, lat, lng, approximate, openDays, isTemporarilyClosed }) =>
      approximate || lat == null || lng == null ? [] : [{ id, chain, name, address, city, lat, lng, openDays, isTemporarilyClosed }],
    ),
  );
  const isInTown = (city?: string) => 'town' in place && isSameTown(city, place.town);
  const centre = 'lat' in place ? place : middleOf(pins.filter((pin) => isInTown(pin.city)));
  if (!centre) return [];
  return pins
    .map((pin) => ({ ...pin, distance: Math.hypot((pin.lat - centre.lat) * 111, (pin.lng - centre.lng) * 83) }))
    .filter((pin) => isInTown(pin.city) || pin.distance <= NEARBY_KM)
    .sort((a, b) => a.distance - b.distance);
}
export type HomeStore = ReturnType<typeof localStores>[number];
