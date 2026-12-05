export type TShopStoreTabTone = 'teal' | 'amber' | 'neutral';

export interface IShopStoreTab {
  /** a store id, or 'mix' for the cheapest split over several stores */
  id: string;
  title: string;
  /** under the title: the store's branch and distance, or how many stores */
  subtitle?: string;
  /** the chains' logos (one for a store, each stop's for the mix) */
  logos: { url?: string; onDark?: boolean; name?: string }[];
  total: number;
  /** how many of the list's products it covers, of `productCount` */
  found: number;
  productCount: number;
  /** what the products both it and the cheapest store have cost here, or the mix's saving */
  badge?: { text: string; tone: TShopStoreTabTone };
  /** the cheapest single store, marked Best */
  isBest?: boolean;
  isMix?: boolean;
}

export interface IShopStoreTabsProps {
  tabs: IShopStoreTab[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** the tab panel the tabs control */
  panelId: string;
}
