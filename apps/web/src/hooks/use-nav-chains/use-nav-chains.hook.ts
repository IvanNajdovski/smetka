import { useMemo } from 'react';
import type { ILandingSlide } from '@smetka/shared-types';

import { useLandingHeroChainsQuery } from '@/api/queries/landing/landing.queries';

// every chain for the header's menus, by name: the hero's quick query, which
// the home page and the footer share, so it costs no extra request
export const useNavChains = (): ILandingSlide['chain'][] => {
  const { data } = useLandingHeroChainsQuery();
  return useMemo(() => (data?.slides ?? []).map((s) => s.chain).sort((a, b) => a.name.localeCompare(b.name, 'mk')), [data]);
};
