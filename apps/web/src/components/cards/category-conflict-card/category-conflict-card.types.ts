import type { ICategoryConflict, ICategoryTreeNode } from '@smetka/shared-types';

export interface ICategoryConflictCardProps {
  conflict: ICategoryConflict;
  /** the full category tree, for "none of these" */
  categories: ICategoryTreeNode[];
  /** called once the conflict is settled — the page drops it */
  onResolved: (goldProductId: string) => void;
}
