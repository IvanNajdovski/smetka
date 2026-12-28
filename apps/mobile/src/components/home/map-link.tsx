import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';

import { NearbyMap } from './nearby-map';
import { useNearbyStores } from './use-nearby-stores';

interface Props {
  /** only this chain's stores, however far; left out: every store nearby */
  chainId?: string;
  /** the row or button that opens the map */
  children: (map: { isLoading: boolean; open: () => void }) => ReactNode;
}

// In Profile, the chains list and a chain's page: the stores on a full-screen map. The
// phone's position is looked up on the tap, not when the screen opens; a
// spinner shows until then, so the place picker doesn't flash before the map
export const MapLink = ({ chainId, children }: Props) => {
  const [isOpen, setIsOpen] = useState(false);
  const nearby = useNearbyStores(isOpen, chainId);
  // the place and the stores are known
  const isReady = nearby.isPlaceChecked && !nearby.isLoading;
  const isLoading = isOpen && !isReady;
  const open = () => setIsOpen(true);

  // left while still looking: the map doesn't open by itself on the way back
  useFocusEffect(useCallback(() => () => setIsOpen(false), []));

  return (
    <>
      {children({ isLoading, open })}
      <NearbyMap nearby={nearby} map={isOpen && isReady ? {} : undefined} onClose={() => setIsOpen(false)} />
    </>
  );
};
