import type { ReactNode } from 'react';

import type { IReceiptWithLines } from '@smetka/shared-types';

export interface IReceiptListButtonProps {
  receipt: IReceiptWithLines;
  /** a new list's name (the receipt's own: chain, day) */
  newListName: string;
  /** beside the button (the receipt's menu) */
  children?: ReactNode;
}
