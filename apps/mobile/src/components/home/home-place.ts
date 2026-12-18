import type { IChainDirectory } from '@smetka/shared-types';
import type { Point } from '@/components/maps/route.helpers';

export type Place = Point | { town: string };
export function localStores(directory: IChainDirectory | undefined, place?: Place) {
  if (!place) return [];
  const rows = (directory?.chains ?? []).flatMap(({ chain, stores }) =>
    stores.flatMap((store) => {
      if (store.approximate || store.lat == null || store.lng == null) return [];
      if ('town' in place && store.city?.trim().toLowerCase() !== place.town.trim().toLowerCase()) return [];
      const distance = 'lat' in place ? Math.hypot((store.lat - place.lat) * 111, (store.lng - place.lng) * 83) : 0;
      if (distance > 30) return [];
      return [{ chain, lat: store.lat, lng: store.lng, name: store.name, address: store.address, distance }];
    }),
  );
  return rows.sort((a, b) => a.distance - b.distance);
}
