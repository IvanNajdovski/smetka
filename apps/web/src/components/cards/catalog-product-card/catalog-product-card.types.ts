import type { IGoldProductWithMembers } from '@smetka/shared-types';

export interface ICatalogProductCardProps {
  product: IGoldProductWithMembers;
  selected: boolean;
  onToggleSelect: () => void;
}
