import type { ReactNode } from 'react';
import type { ILandingCompareProduct } from '@smetka/shared-types';

export interface ICompareProductListProps {
  /** one department (categories id); every department when omitted */
  departmentId?: string;
  /** only what this chain sells (slug), its promotions first */
  chain?: string;
  /** one brand's products (the brand page) */
  brandId?: string;
  /** the brands a company makes or distributes (the company page) */
  companyId?: string;
  /** one subcategory (the brand page's category chips) */
  categoryId?: string;
  /** one seasonal collection's products (its slug) */
  collection?: string;
  /** only the logged-in user's followed products ("My products") */
  followed?: boolean;
  /** shown when nothing is listed and no search is typed */
  emptyText?: string;
  /** the grid's accessible name; the search box is "Search {label}" */
  label: string;
  /** actions under each card (My products: the bell and Remove) */
  cardFooter?: (product: ILandingCompareProduct) => ReactNode;
  /** beside the search box (the "By category | All" toggle) */
  toolbar?: ReactNode;
  /** between the search and the products (category chips) */
  filters?: ReactNode;
  /** the "By category" rows, shown instead of the grid while
   *  `showRows`; during a search they hold only its matches (`onSearchChange`) */
  rowsView?: ReactNode;
  /** the search in use (undefined while the box is empty or too short), for
   *  the page's own rows query */
  onSearchChange?: (q: string | undefined) => void;
  showRows?: boolean;
  /** a view switch is rendering: this placeholder (indicators/product-list-skeleton) instead of the old view */
  pendingSkeleton?: ReactNode;
}
