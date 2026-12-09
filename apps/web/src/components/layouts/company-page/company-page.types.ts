import type { ICompanyPage } from '@smetka/shared-types';

export interface ICompanyPageProps {
  companyId: string;
  /** rendered on the server (`app/companies/[id]/page.tsx`) */
  initialData?: ICompanyPage;
}
