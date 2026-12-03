import type { ILandingCompareProduct } from '@smetka/shared-types';
import type { ReactElement, ReactNode } from 'react';

export interface IProductListProps {
  products: ILandingCompareProduct[];
  isLoading: boolean;
  isError: boolean;
  errorText: string;
  /** shown when loaded and empty */
  emptyText?: string;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  /** scrolls with the list (a page's header, filters) */
  header?: ReactElement;
  /** more buttons on a row (My products' bell) */
  renderActions?: (product: ILandingCompareProduct) => ReactNode;
  /** tap-to-dismiss the keyboard (a search above) */
  dismissKeyboardOnScroll?: boolean;
}
