import type { IProductPage } from '@smetka/shared-types';

export interface IProductPageProps {
  goldProductId: string;
  /** rendered on the server (`app/products/[id]/page.tsx`) */
  initialData?: IProductPage;
}
