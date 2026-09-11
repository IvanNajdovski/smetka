import type { IBrand } from '@smetka/shared-types';

export interface IBrandAdminCardProps {
  brand: IBrand;
  selected: boolean;
  onToggleSelect: () => void;
}
