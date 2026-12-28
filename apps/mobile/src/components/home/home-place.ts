import type { IChainDirectory } from '@smetka/shared-types';
import type { Point } from '@/components/maps/route.helpers';

export type Place = Point | { town: string };
/** how far "nearby" reaches, from the shopper or from the middle of their town */
export const NEARBY_KM = 50;

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

// every store with an exact pin around the place, nearest first; with a chain,
// all of its stores however far (its own page's map)
export function localStores(directory: IChainDirectory | undefined, place?: Place, chainId?: string) {
  if (!place) return [];
  const pins = (directory?.chains ?? []).flatMap(({ chain, stores }) =>
    stores.flatMap(({ id, name, address, city, lat, lng, approximate, openDays, isTemporarilyClosed }) =>
      approximate || lat == null || lng == null ? [] : [{ id, chain, name, address, city, lat, lng, openDays, isTemporarilyClosed }],
    ),
  );
  const isInTown = (city?: string) => 'town' in place && city?.trim().toLowerCase() === place.town.trim().toLowerCase();
  const own = pins.filter((pin) => isInTown(pin.city));
  if ('town' in place && !own.length) return [];
  const centre = 'lat' in place ? place : { lat: middle(own.map((s) => s.lat)), lng: middle(own.map((s) => s.lng)) };
  return pins
    .filter((pin) => !chainId || pin.chain.id === chainId)
    .map((pin) => ({ ...pin, distance: Math.hypot((pin.lat - centre.lat) * 111, (pin.lng - centre.lng) * 83) }))
    .filter((pin) => chainId || isInTown(pin.city) || pin.distance <= NEARBY_KM)
    .sort((a, b) => a.distance - b.distance);
}
export type HomeStore = ReturnType<typeof localStores>[number];
