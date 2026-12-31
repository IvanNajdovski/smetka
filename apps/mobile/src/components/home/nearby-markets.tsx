import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { ChainRail } from '@/components/discovery/discovery';

import { NearbyMap } from './nearby-map';
import { useNearbyStores } from './use-nearby-stores';

// The markets nearby (all of them while the place isn't known) and their map;
// a tapped market opens the map on its stores
export const NearbyMarkets = () => {
  const nearby = useNearbyStores();
  // the open map, on one market or all of them
  const [map, setMap] = useState<{ chainId?: string }>();
  // the place and the stores are known: the place picker doesn't flash before the map
  const isMapReady = nearby.isPlaceChecked && !nearby.isLoading;
  // left while still looking for the shopper: the map doesn't open by itself on the way back
  useFocusEffect(useCallback(() => () => setMap(undefined), []));

  return (
    <>
      <ChainRail
        local={nearby.local.map((s) => s.chain.id)}
        map={{ isLoading: !!map && !isMapReady, open: () => setMap({}) }}
        onSelect={nearby.local.length ? (chainId) => setMap({ chainId }) : undefined}
      />
      <NearbyMap nearby={nearby} map={isMapReady ? map : undefined} onClose={() => setMap(undefined)} />
    </>
  );
};
