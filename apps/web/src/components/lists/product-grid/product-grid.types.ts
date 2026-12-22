import type { ReactNode } from 'react';
import type { ILandingCompareProduct } from '@smetka/shared-types';

export interface IProductGridProps {
  /** deals-style products: each card lists every chain's price */
  products: ILandingCompareProduct[];
  /** the grid's accessible name */
  label: string;
  /** the first page is still loading: skeleton cards */
  isLoading: boolean;
  /** the last request failed; what's already loaded stays up */
  isError: boolean;
  /** the failed request was the next page: says so beside the button */
  isLoadMoreError?: boolean;
  /** asks again when nothing could be loaded */
  onRetry?: () => void;
  /** an older result stays up while a new filter or search loads */
  isStale?: boolean;
  /** every product in the filter, every page */
  total: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
  /** shown when nothing is listed */
  emptyText: string;
  /** the subcategory the list is narrowed to (cards don't repeat it) */
  currentCategoryId?: string;
  /** actions under each card (My products) */
  cardFooter?: (product: ILandingCompareProduct) => ReactNode;
}
