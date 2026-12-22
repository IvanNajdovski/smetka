export enum ShopStepEnum {
  Products = 0,
  Where = 1,
  Shopping = 2,
}

export interface IShopScreenProps {
  /** a list's "Shop now": step 1 with that list alone */
  listId?: string;
  /** called once `listId` has been applied */
  onListApplied: () => void;
}
