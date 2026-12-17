import type { ICollectionPage } from '@smetka/shared-types';

export interface ICollectionPageProps {
  slug: string;
  /** the server-rendered header and chips */
  initialPage: ICollectionPage;
}
