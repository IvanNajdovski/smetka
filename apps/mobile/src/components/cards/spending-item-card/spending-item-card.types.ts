import type { ISpendingItem } from '@smetka/shared-types';

export interface ISpendingItemCardProps {
  item: ISpendingItem;
  onPress: () => void;
}
