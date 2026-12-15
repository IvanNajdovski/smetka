import type { IChainStoreAdmin } from '@smetka/shared-types';

export interface IStoreLocationFormProps {
  store: IChainStoreAdmin;
  /** called after a save (the card closes the form) */
  onDone: () => void;
}
