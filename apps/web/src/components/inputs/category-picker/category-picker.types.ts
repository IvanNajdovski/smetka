import type { ICategoryTreeNode } from '@smetka/shared-types';

export interface ICategoryPickerProps {
  /** the full category tree (departments with their subcategories) */
  categories: ICategoryTreeNode[];
  /** called with the picked subcategory's id */
  onPick: (categoryId: string) => void;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}
