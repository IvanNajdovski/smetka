import type { ILandingCompareProduct } from '@smetka/shared-types';
import type { ReactElement } from 'react';

export interface IProductListProps {
  products: ILandingCompareProduct[];
  /** no rows for this filter yet: skeletons instead of `products` */
  isLoading: boolean;
  isError: boolean;
  errorText: string;
  /** a "try again" button under the error (after a failed next page, only its label is used) */
  retry?: { label: string; onPress: () => void };
  /** shown when loaded and empty */
  emptyText?: string;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  /** the next page failed: `errorText` and a retry after the last product */
  isNextPageError?: boolean;
  /** scrolls with the list (a page's header, filters) */
  header?: ReactElement;
  /** after the last product (never between pages) */
  footer?: ReactElement;
  /** tap-to-dismiss the keyboard (a search above) */
  dismissKeyboardOnScroll?: boolean;
}
