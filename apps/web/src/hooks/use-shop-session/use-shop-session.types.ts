import type { IShoppingListItem, TShoppingListProduct } from '@/context/shopping-list/ShoppingList.context.types';

/** a signed-in shopper's picks before "Start shopping" (kept in the browser) */
export interface IShopDraft {
  listIds: string[];
  /** the picked lists' products left out of this trip (the lists keep them) */
  excluded: string[];
  /** products added that no picked list has */
  extras: IShoppingListItem[];
  /** quantities changed for this trip, by product */
  qty: Record<string, number>;
  budget: number | null;
}

/** one of the account's lists, as a chip on /shop's first step */
export interface IShopSessionSource {
  id: string;
  name: string;
  /** products still to buy on it */
  count: number;
  isPicked: boolean;
}

export type TShopSessionMode = 'guest' | 'draft' | 'trip';

export interface IShopSession {
  mode: TShopSessionMode;
  /** the browser's session, or the account's lists and draft, are read */
  isReady: boolean;
  /** starting, finishing or starting over */
  isBusy: boolean;
  /** signed in: edits still being written; Start and Finish wait for them */
  isSaving: boolean;
  items: IShoppingListItem[];
  /** left out of this trip; can be put back */
  removed: IShoppingListItem[];
  /** signed in: the lists to shop from */
  sources: IShopSessionSource[];
  budget: number | null;
  add: (product: TShoppingListProduct) => void;
  remove: (id: string) => void;
  restore: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  toggleChecked: (id: string) => void;
  /** a list on or off this shopping; resolves false when a trip couldn't be changed */
  toggleSource: (id: string) => Promise<boolean>;
  /** "Shop now" on a list: a new draft of that list alone */
  pickOnly: (id: string) => void;
  setBudget: (value: number | null) => void;
  /** signed in: the draft becomes the account's trip; resolves false on failure */
  start: () => Promise<boolean>;
  finish: () => Promise<boolean>;
  /** the last finish undone (signed in, while canUndoFinish) */
  undoFinish: () => Promise<boolean>;
  canUndoFinish: boolean;
  /** Undo's time is up */
  forgetFinish: () => void;
  startOver: () => Promise<void>;
  /** unpicks every list and takes every product off (a trip ends); the lists
   *  themselves stay as they are. False when the trip couldn't be deleted */
  clear: () => Promise<boolean>;
  /** there is something to cancel */
  canCancel: boolean;
  /** ends this shopping on any step, with nothing ticked on the lists; rejects when the trip couldn't be deleted */
  cancel: () => Promise<void>;
  /** signed in: the products as a new list; resolves to its id */
  saveAsList: (name: string) => Promise<string>;
  has: (id: string) => boolean;
}
