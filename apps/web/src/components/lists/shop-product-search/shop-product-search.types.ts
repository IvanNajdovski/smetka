export interface IShopProductSearchProps {
  /** closes the search (the added products are on the list) */
  onDone: () => void;
  /** a department picked from the start */
  initialDepartmentId?: string;
}
