import type { ILandingOffer, IProductChainStores } from '@smetka/shared-types';

export interface IChainOfferCardProps {
  size?: { value: number; unit: string; packageSize: number };
  offer: ILandingOffer;
  isCheapest: boolean;
  /** the chain's stores, once loaded (Stores opened) */
  stores?: IProductChainStores;
  isStoresOpen: boolean;
  isStoresLoading: boolean;
  hasStoresError: boolean;
  onToggleStores: () => void;
}
