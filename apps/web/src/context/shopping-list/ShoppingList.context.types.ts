import type { ReactNode } from 'react';

import type { IListPreferences, ILandingDepartmentRef } from '@smetka/shared-types';

/** one line of the shopping list; name and photo are kept from when it was
 *  added, so the line still shows when the product has no price today */
export interface IShoppingListItem {
  id: string;
  /** pieces, or kilograms when the product is sold by weight */
  qty: number;
  /** set by the server, or learnt from today's products (withByWeight) */
  byWeight?: boolean;
  checked: boolean;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  addedAt: number;
  /** the product's department, learnt from the API (the list's groups) */
  department?: ILandingDepartmentRef;
}

export type TShoppingListProduct = Pick<IShoppingListItem, 'id' | 'name' | 'nameEn' | 'imageUrl'>;

/** a signed-in user's list, as the switcher shows it */
export interface IShoppingListSummary extends IListPreferences {
  id: string;
  name: string;
  tripSources?: import('@smetka/shared-types').ITripSource[];
  count: number;
  items: IShoppingListItem[];
  updatedAt: string;
  /** the read-only share link's code; absent when not shared */
  shareToken?: string;
}

export interface IShoppingListContextValue {
  saveState: import('./list-sync').SaveState;
  retrySave: () => void;
  conflictId?: string;
  resolveConflict: (mine: boolean) => void;
  undoRemoval?: () => void;
  items: IShoppingListItem[];
  /** signed in, with the lists loaded: lines are saved to the account */
  isSaved: boolean;
  /** signed in, but the lists couldn't be loaded; retryLoad tries again */
  isLoadFailed: boolean;
  retryLoad: () => void;
  /** the account's lists (empty when signed out) and the open one */
  lists: IShoppingListSummary[];
  currentListId?: string;
  /** signed in: the trip under way (a list row with tripSources, kept off
   *  `lists`; /shop shows it) */
  trip?: import('@smetka/shared-types').ISavedShoppingList;
  /** writes lines or settings of any of the account's lists (the trip too) */
  editList: (
    id: string,
    change: Partial<Pick<import('@smetka/shared-types').ISavedShoppingList, 'items' | 'budget' | 'preferredChainId'>>,
  ) => void;
  organize: (input: import('@smetka/validation').TOrganizeListsInput) => Promise<string>;
  switchList: (id: string) => void;
  /** a new list, empty or started from the user's favourites, opened at once */
  /** resolves to the new list's id (now open) */
  createList: (name: string, fromFavourites: boolean, preferences?: IListPreferences) => Promise<string>;
  renameList: (name: string, preferences?: IListPreferences) => void;
  /** a saved list's read-only share link on or off; resolves to its code (undefined when off) */
  setShared: (id: string, isShared: boolean) => Promise<string | undefined>;
  /** a new list holding these lines (a shared list's copy); resolves to its id, now open */
  importList: (name: string, items: IShoppingListItem[], preferences?: IListPreferences) => Promise<string>;
  /** deletes a list (the open one by default; then the next opens, a new
   *  empty one if none is left) */
  /** resolves to the list now open */
  deleteList: (id?: string) => Promise<string | undefined>;
  /** takes several lines off at once (a section's Clear) */
  removeMany: (ids: string[]) => void;
  /** false until the browser's saved list is read (the server renders none) */
  isHydrated: boolean;
  has: (id: string) => boolean;
  add: (product: TShoppingListProduct) => void;
  remove: (id: string) => void;
  /** add when not on the list, else take it off */
  toggle: (product: TShoppingListProduct) => void;
  setQty: (id: string, qty: number) => void;
  toggleChecked: (id: string) => void;
  repeatList: () => void;
  clearChecked: () => void;
  /** keeps each line's department as the API last gave it */
  rememberDepartments: (byId: Map<string, ILandingDepartmentRef>) => void;
  clear: () => void;
}

export interface IShoppingListProviderProps {
  children: ReactNode;
}
