import type { IAdminGoldPackItem } from '@smetka/shared-types';

export interface IGoldPackItemListProps {
  /** the pack whose contents these are */
  goldId: string;
  items: IAdminGoldPackItem[];
}
