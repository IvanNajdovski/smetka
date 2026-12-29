export interface IPriceVerdictProps {
  productId: string;
  /** the price shown beside it: says nothing when it isn't the lowest today */
  price: number;
  /** the product page's chip: only "Lowest / Highest in ..." */
  asBadge?: boolean;
}
