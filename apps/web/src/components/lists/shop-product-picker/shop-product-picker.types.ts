import type { IShopListItem } from '@smetka/shared-types';

export interface IShopProductPickerProps {
  products: IShopListItem[];
  /** the products left out of the trip (all others are ticked) */
  excluded: string[];
  onToggle: (goldProductId: string) => void;
  /** tick (`select`) or untick every product of a department */
  onToggleGroup: (goldProductIds: string[], select: boolean) => void;
  /** a department's +: Add new with that department picked */
  onAddInDepartment: (departmentId: string) => void;
}
