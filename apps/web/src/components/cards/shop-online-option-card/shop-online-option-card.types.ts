import type { TShopPlanState } from '@/hooks/use-shop-plan/use-shop-plan.hook';

export interface IShopOnlineOptionCardProps {
  shop: Pick<TShopPlanState, 'result' | 'products' | 'productCount'>;
}
