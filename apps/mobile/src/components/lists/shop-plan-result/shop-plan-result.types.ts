import type { IShopPlanResult } from '@smetka/shared-types';

export interface IShopPlanResultProps {
  result: IShopPlanResult;
  maxStores: number;
  onMaxStores: (value: number) => void;
  locale: string;
  total: number;
}
