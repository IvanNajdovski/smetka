import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useAppResumes } from '@/hooks/use-app-resumes/use-app-resumes.hook';
import { isPinPlace, savedShopPlace } from '@/utils/helpers/shop-place.helpers';
import { isPhonePlace, LivePlaceServices } from '@/utils/services/live-place.services';

import { localStores, type Place } from './home-place';

// Where the shopper is (Home and Search's map): the town they picked, else
// where the phone is now (when location was allowed before), read again on
// every visit and when the app comes back, and the stores near it.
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
  const resumes = useAppResumes();
  const [place, setPlace] = useState<Place>();
  // where the shopper is has been looked up, found or not; asked anew each time it's enabled
  const [isPlaceChecked, setIsPlaceChecked] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        if (!isEnabled) setIsPlaceChecked(false);
        if (loadingSettings) return;
        // a picked place first (docs/shopping-flow.md, section 3)
        if (savedPlace && !isPhonePlace(savedPlace)) {
          setPlace('town' in savedPlace ? { town: savedPlace.town } : { lat: savedPlace.lat, lng: savedPlace.lng });
          setIsPlaceChecked(true);
          return;
        }
        if (!isEnabled) return;
        const now = await LivePlaceServices.read();
        if (!active) return;
        setPlace(now);
        setIsPlaceChecked(true);
      })();
      return () => {
        active = false;
      };
    }, [loadingSettings, savedPlaceKey, isEnabled, resumes]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  const directory = useChainDirectoryQuery();
  const local = useMemo(() => localStores(directory.data, place), [directory.data, place]);
  const start = place && 'lat' in place ? place : undefined;
  const town = place && 'town' in place ? place.town : start ? t(isPinPlace(savedPlace) ? 'YourLocation.chosen' : 'Route.you') : undefined;
  return { place, setPlace, local, start, town, isPlaceChecked, isLoading: directory.isLoading };
};
