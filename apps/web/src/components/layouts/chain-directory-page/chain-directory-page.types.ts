import type { IChainDirectory } from '@smetka/shared-types';

export interface IChainDirectoryPageProps {
  /** rendered on the server; the client refetches when it's missing */
  initialData?: IChainDirectory;
}
