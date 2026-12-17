import type { ICollectionList } from '@smetka/shared-types';

export interface ICollectionDirectoryPageProps {
  /** the server-rendered list; none when the build or the API couldn't fetch it */
  initialList?: ICollectionList;
}
