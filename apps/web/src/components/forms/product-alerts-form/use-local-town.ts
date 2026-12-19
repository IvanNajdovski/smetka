import { useEffect, useState } from 'react';

import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { GEOLOCATION_OPTIONS } from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';

export const useLocalTown = (enabled: boolean) => {
  const [position, setPosition] = useState<GeolocationCoordinates | null>();
  const { data, isLoading } = useShopTownsQuery(enabled);

  useEffect(() => {
    if (!enabled || position !== undefined || !navigator.geolocation) return;
    let active = true;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (active) setPosition(coords);
      },
      () => {
        if (active) setPosition(null);
      },
      GEOLOCATION_OPTIONS,
    );
    return () => {
      active = false;
    };
  }, [enabled, position]);

  if (enabled && typeof navigator !== 'undefined' && navigator.geolocation && (position === undefined || (position && isLoading)))
    return undefined;

  // Estimate the town independently of which chains have branches there.
  if (!position || position.accuracy > 10000) return '';
  let nearest = '';
  let limitKm = 10;
  const longitudeScale = Math.cos((position.latitude * Math.PI) / 180);
  for (const { town, lat, lng } of data ?? []) {
    if (lat == null || lng == null) continue;
    const km = 111 * Math.hypot(lat - position.latitude, (lng - position.longitude) * longitudeScale);
    if (km < limitKm) {
      nearest = town.trim();
      limitKm = km;
    }
  }
  return nearest;
};
