import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { savedShopPlace } from '@/utils/helpers/shop-place.helpers';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';

import { localStores, type Place } from './home-place';

// Where the shopper is (Home and Search's map): the saved shopping place, else
// the phone's position when location was allowed before, and the stores near it
export const useNearbyStores = () => {
  const t = useTranslations();
  const { town: savedTown, busy: loadingSettings, shop } = useUserSettings();
  const savedPlace = savedShopPlace(shop, savedTown);
  // re-run the place lookup only when the saved place itself changes
  const savedPlaceKey = JSON.stringify(savedPlace ?? null);
  const [place, setPlace] = useState<Place>();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        if (loadingSettings) return;
        // the saved shopping place first (docs/shopping-flow.md, section 3)
        if (savedPlace) {
          setPlace('town' in savedPlace ? { town: savedPlace.town } : { lat: savedPlace.lat, lng: savedPlace.lng });
          return;
        }
        const pos = await LocationServices.getPositionIfAllowed();
        if (active) setPlace(pos.status === LocationResultEnum.Ok ? { lat: pos.lat, lng: pos.lng } : undefined);
      })();
      return () => {
        active = false;
      };
    }, [loadingSettings, savedPlaceKey]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  const directory = useChainDirectoryQuery();
  const local = useMemo(() => localStores(directory.data, place), [directory.data, place]);
  const start = place && 'lat' in place ? place : undefined;
  const town = place && 'town' in place ? place.town : start ? t('Route.you') : undefined;
  return { place, setPlace, local, start, town, isLoading: directory.isLoading };
};
