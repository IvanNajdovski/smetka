import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { savedShopPlace } from '@/utils/helpers/shop-place.helpers';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';

import { localStores, type Place } from './home-place';

// Where the shopper is (Home and Search's map): the saved shopping place, else
// the phone's position when location was allowed before, and the stores near it.
// The position is read only while isEnabled (Search: once the map is opened)
export const useNearbyStores = (isEnabled = true) => {
  const t = useTranslations();
  const { town: savedTown, busy, shop } = useUserSettings();
  const { isUserFailed } = useAuth();
  // an account that didn't load has no settings to wait for
  const loadingSettings = busy && !isUserFailed;
  const savedPlace = savedShopPlace(shop, savedTown);
  // re-run the place lookup only when the saved place itself changes
  const savedPlaceKey = JSON.stringify(savedPlace ?? null);
  const [place, setPlace] = useState<Place>();
  // where the shopper is has been looked up, found or not; asked anew each time it's enabled
  const [isPlaceChecked, setIsPlaceChecked] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        if (!isEnabled) setIsPlaceChecked(false);
        if (loadingSettings) return;
        // the saved shopping place first (docs/shopping-flow.md, section 3)
        if (savedPlace) {
          setPlace('town' in savedPlace ? { town: savedPlace.town } : { lat: savedPlace.lat, lng: savedPlace.lng });
          setIsPlaceChecked(true);
          return;
        }
        if (!isEnabled) return;
        const pos = await LocationServices.getPositionIfAllowed();
        if (!active) return;
        setPlace(pos.status === LocationResultEnum.Ok ? { lat: pos.lat, lng: pos.lng } : undefined);
        setIsPlaceChecked(true);
      })();
      return () => {
        active = false;
      };
    }, [loadingSettings, savedPlaceKey, isEnabled]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  const directory = useChainDirectoryQuery();
  const local = useMemo(() => localStores(directory.data, place), [directory.data, place]);
  const start = place && 'lat' in place ? place : undefined;
  const town = place && 'town' in place ? place.town : start ? t('Route.you') : undefined;
  return { place, setPlace, local, start, town, isPlaceChecked, isLoading: directory.isLoading };
};
