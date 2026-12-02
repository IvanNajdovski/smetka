import type { ReactNode } from 'react';

import type { ILandingDepartmentRef } from '@smetka/shared-types';

/** one line of the shopping list; name and photo are kept from when it was
 *  added, so the line still shows when the product has no price today */
export interface IShoppingListItem {
  id: string;
  qty: number;
  checked: boolean;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  addedAt: number;
  /** the product's department, learnt from the API (the list's groups) */
  department?: ILandingDepartmentRef;
}

export type TShoppingListProduct = Pick<IShoppingListItem, 'id' | 'name' | 'nameEn' | 'imageUrl'>;

export interface IShoppingListContextValue {
  items: IShoppingListItem[];
  /** false until the browser's saved list is read (the server renders none) */
  isHydrated: boolean;
  has: (id: string) => boolean;
  add: (product: TShoppingListProduct) => void;
  remove: (id: string) => void;
  /** add when not on the list, else take it off */
  toggle: (product: TShoppingListProduct) => void;
  setQty: (id: string, qty: number) => void;
  toggleChecked: (id: string) => void;
  clearChecked: () => void;
  /** keeps each line's department as the API last gave it */
  rememberDepartments: (byId: Map<string, ILandingDepartmentRef>) => void;
  clear: () => void;
}

export interface IShoppingListProviderProps {
  children: ReactNode;
}
