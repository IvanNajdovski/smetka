import type { ICompanyPage } from '@smetka/shared-types';

export interface ICompanyPageProps {
  companyId: string;
  /** unused while company pages are signed-in only (the server renders no data) */
  initialData?: ICompanyPage;
}
