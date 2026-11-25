import type { ReactNode } from 'react';

import type { TAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';

export interface IAdminDataFilter {
  /** the API's quick-filter key (`noSize`, `noImage`…) */
  key: string;
  label: string;
}

export interface IAdminDataListProps {
  title: string;
  description?: ReactNode;
  /** the search box's placeholder, e.g. "Search by any name or barcode…" */
  searchPlaceholder: string;
  filters: IAdminDataFilter[];
  /** how many rows each filter would leave (the API's `filterCounts`) */
  filterCounts?: Partial<Record<string, number>>;
  params: TAdminListParams;
  total?: number;
  pageSize: number;
  isLoading: boolean;
  /** a newer page is on its way (the old one stays shown, dimmed) */
  isFetching?: boolean;
  isEmpty: boolean;
  /** controls beside the search (a chain select, "Add manufacturer") */
  toolbar?: ReactNode;
  /** the rows: a table or a card grid */
  children: ReactNode;
}

/** a Data section's list, also shown on To review with one filter fixed
 *  (`unreleased`): the fixed filter always applies and its chip is hidden */
export interface IAdminListViewProps {
  fixedFilter?: string;
  title?: string;
  description?: ReactNode;
}
