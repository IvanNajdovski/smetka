import type { ILandingBrandRow, ILandingDepartmentRef } from '@smetka/shared-types';

export interface IBrandCategoryRowsProps {
  rows: ILandingBrandRow[];
  isLoading: boolean;
  isError: boolean;
  /** a row's "View all": that department in the "All" view */
  onViewAll: (department: ILandingDepartmentRef) => void;
}
