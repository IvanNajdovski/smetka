export interface IPaginationProps {
  /** zero-based current page */
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}

/** a page number, or a gap ("…") between non-adjacent numbers */
export type TPageItem = number | 'gap';
