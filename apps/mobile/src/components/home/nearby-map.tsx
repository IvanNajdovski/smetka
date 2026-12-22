import { HomeLocation } from './home-location';
import { HomeMap } from './home-map';
import type { useNearbyStores } from './use-nearby-stores';

interface Props {
  nearby: ReturnType<typeof useNearbyStores>;
  /** open while set, on one market or all of them */
  map?: { chainId?: string };
  onClose: () => void;
}
// The map of the stores nearby; with none, it asks for a place first
export const NearbyMap = ({ nearby, map, onClose }: Props) => {
  if (!map) return null;
  if (nearby.local.length > 0)
    return <HomeMap stores={nearby.local} start={nearby.start} chainId={map.chainId} onClose={onClose} />;
  return <HomeLocation place={nearby.place} onChoose={nearby.setPlace} onClose={onClose} loading={nearby.isLoading} />;
};
