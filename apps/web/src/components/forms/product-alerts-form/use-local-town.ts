import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { useLivePlace } from '@/hooks/use-live-place/use-live-place.hook';
import { useShopPrefs } from '@/hooks/use-shop-prefs/use-shop-prefs.hook';
import { isLivePlace } from '@/utils/helpers/live-place.helpers';
import { LivePlaceStatusEnum } from '@/utils/services/live-place.services';

/** the town of the saved place: the town picked, or the one nearest to the pin
 *  or, with "near me", to where the browser is now. `savedTown` (the account's)
 *  counts when no place is saved or near me has no answer. undefined while
 *  it isn't known yet, '' when there is none. */
export const useLocalTown = (enabled: boolean, savedTown?: string | null) => {
  const { prefs, ready } = useShopPrefs();
  const place = prefs.place;
  const follows = enabled && ready && isLivePlace(place) && (!!place || !savedTown);
  const live = useLivePlace(follows);
  const { data, isLoading } = useShopTownsQuery(enabled);

  if (!enabled || !ready) return undefined;
  if (place && 'town' in place) return place.town;
  if (!place && savedTown) return savedTown;
  const point = follows ? live.point : place;
  if (!point) {
    const isWaiting = live.status === LivePlaceStatusEnum.Idle || live.status === LivePlaceStatusEnum.Locating;
    return isWaiting ? undefined : (savedTown ?? '');
  }
  if (isLoading) return undefined;

  // Estimate the town independently of which chains have branches there.
  let nearest = '';
  let limitKm = 10;
  const longitudeScale = Math.cos((point.lat * Math.PI) / 180);
  for (const { town, lat, lng } of data ?? []) {
    if (lat == null || lng == null) continue;
    const km = 111 * Math.hypot(lat - point.lat, (lng - point.lng) * longitudeScale);
    if (km < limitKm) {
      nearest = town.trim();
      limitKm = km;
    }
  }
  return nearest || (savedTown ?? '');
};
