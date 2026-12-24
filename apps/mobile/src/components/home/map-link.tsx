import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslations } from 'use-intl';

import { BrowseLinkButton } from '@/components/buttons/browse-link-button/browse-link-button.component';

import { NearbyMap } from './nearby-map';
import { useNearbyStores } from './use-nearby-stores';

// Search > Browse: every store nearby on a full-screen map. The phone's
// position is looked up on the tap, not when Search opens; the row shows a
// spinner until then, so the place picker doesn't flash before the map
export const MapLink = () => {
  const t = useTranslations();
  const [isOpen, setIsOpen] = useState(false);
  const nearby = useNearbyStores(isOpen);

  // left while still looking: the map doesn't open by itself on the way back
  useFocusEffect(useCallback(() => () => setIsOpen(false), []));

  return (
    <>
      <BrowseLinkButton
        title={t('Dashboard.map')}
        text={t('Browse.mapText')}
        isLoading={isOpen && !nearby.isPlaceChecked}
        onPress={() => setIsOpen(true)}
      />
      <NearbyMap nearby={nearby} map={isOpen && nearby.isPlaceChecked ? {} : undefined} onClose={() => setIsOpen(false)} />
    </>
  );
};
