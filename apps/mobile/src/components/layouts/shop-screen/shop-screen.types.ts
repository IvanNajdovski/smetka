import type { IShopChoice } from '@/hooks/use-shop-plan/use-shop-plan.helpers';

export enum ShopStepEnum {
  Products = 0,
  Where = 1,
  Shopping = 2,
}

export interface IShopScreenProps {
  /** a list's "Shop now": that list alone */
  listId?: string;
  /** open on Where to shop instead of the first step */
  opensWhere?: boolean;
  /** called once `listId` and `opensWhere` have been applied */
  onLinkApplied: () => void;
}

/** the picked store and the day it was picked (YYYY-MM-DD) */
export interface IDatedChoice {
  day: string;
  choice: IShopChoice;
}
