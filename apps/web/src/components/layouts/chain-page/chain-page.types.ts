import type { IChainPage } from '@smetka/shared-types';

export interface IChainPageProps {
  chainSlug: string;
  /** rendered on the server; undefined when the API was down then */
  initialData?: IChainPage;
}
