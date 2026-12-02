import type { IShopPlanItem, IShopPlanStore } from '@smetka/shared-types';

export interface IShopPlanOtherStoresProps {
  /** the one-store answer's store, which the others are compared with */
  chosen: IShopPlanStore;
  /** one store per other chain (`IShopPlanResult.others`) */
  others: IShopPlanStore[];
  products: IShopPlanItem[];
}
