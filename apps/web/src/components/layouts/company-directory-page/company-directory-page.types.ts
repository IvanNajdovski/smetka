import type { ICompanyDirectory } from '@smetka/shared-types';

export interface ICompanyDirectoryPageProps {
  /** the first page without a search or filter, rendered on the server */
  initialPage?: ICompanyDirectory;
}
