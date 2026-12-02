import type { IShopPlanItem, IShopPlanStore } from '@smetka/shared-types';

export interface IShopPlanOtherStoresProps {
  /** the one-store answer's store, which the others are compared with */
  chosen: IShopPlanStore;
  /** one store per other chain (`IShopPlanResult.others`) */
  others: IShopPlanStore[];
  products: IShopPlanItem[];
  /** the row shown on the map instead of the answer */
  selectedId?: string;
  /** a row tapped: show it on the map (the selected one again: back) */
  onSelect: (storeId: string) => void;
}
