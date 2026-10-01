import type { IReceiptSummary } from '@smetka/shared-types';

export interface IReceiptCardProps {
  receipt: IReceiptSummary;
  onPress: () => void;
}
