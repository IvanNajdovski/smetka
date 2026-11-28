import type { ILandingBrandDirectory } from '@smetka/shared-types';

export interface IBrandDirectoryPageProps {
  /** the first page without a search, rendered on the server */
  initialPage?: ILandingBrandDirectory;
}
