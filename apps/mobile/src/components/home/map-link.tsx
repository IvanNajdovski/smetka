import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';

import { MapButton } from '@/components/buttons/map-button/map-button.component';

import { NearbyMap } from './nearby-map';
import { useNearbyStores } from './use-nearby-stores';

interface Props {
  /** another look than the header's button (Profile: a row) */
  children?: (map: { isLoading: boolean; open: () => void }) => ReactNode;
}

// In the pages' headers and Profile: every store nearby on a full-screen map. The
// phone's position is looked up on the tap, not when the screen opens; a
// spinner shows until then, so the place picker doesn't flash before the map
export const MapLink = ({ children }: Props) => {
  const [isOpen, setIsOpen] = useState(false);
  const nearby = useNearbyStores(isOpen);
  const isLoading = isOpen && !nearby.isPlaceChecked;
  const open = () => setIsOpen(true);

  // left while still looking: the map doesn't open by itself on the way back
  useFocusEffect(useCallback(() => () => setIsOpen(false), []));

  return (
    <>
      {children ? children({ isLoading, open }) : <MapButton isLoading={isLoading} onPress={open} />}
      <NearbyMap nearby={nearby} map={isOpen && nearby.isPlaceChecked ? {} : undefined} onClose={() => setIsOpen(false)} />
    </>
  );
};
