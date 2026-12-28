import type { ILandingDepartmentRef } from './landing';

/** one line of a shopping list; name and photo are kept from when it was
 *  added, so the line still shows when the product has no price today */
export interface IShoppingListLine {
  /** the gold product */
  id: string;
  /** pieces, or kilograms when `byWeight` (0.3 = 300 g) */
  qty: number;
  /** the product is sold by weight; set by the server, ignored when sent */
  byWeight?: boolean;
  /** in the basket: a trip's lines only, always false on a list */
  checked: boolean;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  addedAt: number;
  /** the product's department, learnt from the API (the list's groups) */
  department?: ILandingDepartmentRef;
}

/** a signed-in user's saved list */
export interface ITripSource {
  id: string;
  name: string;
  lines: Pick<IShoppingListLine, 'id' | 'qty' | 'addedAt'>[];
}

export interface IListPreferences {
  icon?: string | null;
  accent?: string | null;
  budget?: number | null;
  pinned?: boolean;
  archived?: boolean;
  forKids?: boolean;
  preferredChainId?: string | null;
}

export interface ISavedShoppingList extends IListPreferences {
  tripSources?: ITripSource[];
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
