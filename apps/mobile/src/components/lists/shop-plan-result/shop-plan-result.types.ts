import type { IShopPlanResult } from '@smetka/shared-types';

export interface IShopPlanResultProps {
  result: IShopPlanResult;
  locale: string;
  total: number;
  start?: { lat: number; lng: number };
}
