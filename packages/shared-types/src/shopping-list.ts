import type { ILandingDepartmentRef } from './landing';

/** one line of a shopping list; name and photo are kept from when it was
 *  added, so the line still shows when the product has no price today */
export interface IShoppingListLine {
  /** the gold product */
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

/** a signed-in user's saved list */
export interface ISavedShoppingList {
  id: string;
  name: string;
  items: IShoppingListLine[];
  updatedAt: string;
  /** the read-only share link's code; absent when not shared */
  shareToken?: string;
}

/** a list opened from its share link: name and lines, nothing about the owner */
export interface ISharedShoppingList {
  name: string;
  items: IShoppingListLine[];
  updatedAt: string;
}
