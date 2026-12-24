import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { BrowseLinkButton } from '@/components/buttons/browse-link-button/browse-link-button.component';

import { NearbyMap } from './nearby-map';
import { useNearbyStores } from './use-nearby-stores';

// Search > Browse: every store nearby on a full-screen map
export const MapLink = () => {
  const t = useTranslations();
  const nearby = useNearbyStores();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <BrowseLinkButton title={t('Dashboard.map')} text={t('Browse.mapText')} onPress={() => setIsOpen(true)} />
      <NearbyMap nearby={nearby} map={isOpen ? {} : undefined} onClose={() => setIsOpen(false)} />
    </>
  );
};
