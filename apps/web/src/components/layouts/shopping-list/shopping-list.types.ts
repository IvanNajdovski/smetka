export interface IShoppingListProps {
  /** a signed-in user's saved list (/list/<id>); none on /list */
  listId?: string;
}

/** the list page's two tabs, in their order */
export enum ShoppingListTabEnum {
  Items = 0,
  WhereToBuy = 1,
}
