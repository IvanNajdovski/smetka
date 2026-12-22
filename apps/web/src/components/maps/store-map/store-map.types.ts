import type { IChainStore } from '@smetka/shared-types';

export interface IStoreMapProps {
  /** stores with a point (lat/lng); the rest aren't drawn */
  stores: IChainStore[];
  /** the store to fly to and open (from the list beside the map) */
  selectedId?: string;
  /** a pin was clicked */
  onSelect: (storeId: string) => void;
  /** the reader closed this store's popup (a click elsewhere on the map) */
  onDismiss: (storeId: string) => void;
}
