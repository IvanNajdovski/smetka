import type { IListPreferences, ILandingDepartmentRef } from '@smetka/shared-types';
import type { ReactNode } from 'react';

/** one line of the shopping list (apps/web's shape); name and photo are kept
 *  from when it was added, so the line still shows when the product has no
 *  price today */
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
  department?: ILandingDepartmentRef;
}

export type TShoppingListProduct = Pick<IShoppingListItem, 'id' | 'name' | 'nameEn' | 'imageUrl'>;

/** one of a signed-in user's lists, as the switcher shows it */
export interface IShoppingListSummary extends IListPreferences {
  id: string;
  /** default names in the app's language */
  name: string;
  tripSources?: import('@smetka/shared-types').ITripSource[];
  count: number;
  items: IShoppingListItem[];
  remaining: number;
  shareToken?: string;
}

/** signed in: edits sent, being sent, or not got through (kept on the
 *  phone and retried; usually no connection) */
export type TListSaveState = 'saved' | 'saving' | 'failed';

export interface IShoppingListContextValue {
  /** the open list's lines: the account's open list signed in, else the phone's */
  items: IShoppingListItem[];
  /** false until the phone's saved list is read */
  isHydrated: boolean;
  /** signed in with the lists loaded: edits are saved to the account */
  isSaved: boolean;
  /** signed in, but the lists couldn't be loaded; retryLoad tries again */
  isLoadFailed: boolean;
  retryLoad: () => void;
  /** the account's lists (empty signed out), last changed first; never trips */
  lists: IShoppingListSummary[];
  /** signed in: the trip under way (a list row with tripSources, kept off
   *  `lists`; the Shopping screen shows it), the newest unfinished one */
  trip?: IShoppingListSummary;
  /** of all the lists together (a trip starts only once all are saved) */
  saveState: TListSaveState;
  /** of the open list alone, 'saving' from the moment it's edited */
  openSaveState: TListSaveState;
  /** writes lines or the budget of any of the account's lists (the trip too) */
  editList: (id: string, patch: { items?: IShoppingListItem[]; budget?: number | null }) => void;
  /** a new list holding these lines (not opened); resolves to its id */
  importList: (name: string, items: IShoppingListItem[]) => Promise<string>;
  currentListId?: string;
  setShared: (id: string, enabled: boolean) => Promise<void>;
  organize: (input: import('@smetka/validation').TOrganizeListsInput) => Promise<string>;
  switchList: (id: string) => void;
  /** a new list, empty or from the user's favourites, opened at once */
  createList: (name: string, fromFavourites: boolean, preferences?: IListPreferences) => Promise<void>;
  renameList: (name: string, preferences?: IListPreferences) => Promise<void>;
  /** deletes a list (the open one by default); the next opens (a new empty
   *  one if none is left) */
  deleteList: (id?: string) => Promise<void>;
  has: (id: string) => boolean;
  addMany: (items: IShoppingListItem[]) => void;
  add: (product: TShoppingListProduct) => void;
  remove: (id: string) => void;
  /** add when not on the list, else take it off */
  toggle: (product: TShoppingListProduct) => void;
  setQty: (id: string, qty: number) => void;
  toggleChecked: (id: string) => void;
  clear: () => void;
  /** takes the ticked lines off (a guest's Finish) */
  clearChecked: () => void;
}

export interface IShoppingListProviderProps {
  children: ReactNode;
}
