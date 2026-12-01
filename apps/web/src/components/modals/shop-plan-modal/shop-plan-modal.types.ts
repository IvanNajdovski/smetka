export type TShopPlanModalConfig = Record<string, never>;

export interface IShopPlanModalProps {
  config: TShopPlanModalConfig;
  onClose: () => void;
}

export type TShopLocation =
  | { status: 'locating' }
  | { status: 'found'; lat: number; lng: number }
  | { status: 'unavailable' };

export type TStoreCount = 1 | 2 | 3;
