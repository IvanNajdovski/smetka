import type { IBrandPage } from '@smetka/shared-types';

export interface IBrandPageProps {
  brandId: string;
  /** rendered on the server (`app/brands/[id]/page.tsx`) */
  initialData?: IBrandPage;
}
