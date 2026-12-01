export interface IShopProductSearchProps {
  /** back to "Select products" (the added products are in its list) */
  onDone: () => void;
  /** opened from a department's + on "Select products": that department picked */
  initialDepartmentId?: string;
}
