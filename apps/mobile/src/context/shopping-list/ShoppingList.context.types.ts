import type { ILandingDepartmentRef } from '@smetka/shared-types';
import type { ReactNode } from 'react';

/** one line of the shopping list (apps/web's shape); name and photo are kept
 *  from when it was added, so the line still shows when the product has no
 *  price today */
export interface IShoppingListItem {
  id: string;
  qty: number;
  checked: boolean;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  addedAt: number;
  department?: ILandingDepartmentRef;
}

export type TShoppingListProduct = Pick<IShoppingListItem, 'id' | 'name' | 'nameEn' | 'imageUrl'>;

export interface IShoppingListContextValue {
  items: IShoppingListItem[];
  /** false until the saved list is read from the phone */
  isHydrated: boolean;
  has: (id: string) => boolean;
  add: (product: TShoppingListProduct) => void;
  remove: (id: string) => void;
  /** add when not on the list, else take it off */
  toggle: (product: TShoppingListProduct) => void;
  setQty: (id: string, qty: number) => void;
  toggleChecked: (id: string) => void;
  clear: () => void;
}

export interface IShoppingListProviderProps {
  children: ReactNode;
}
