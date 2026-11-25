import type { ILandingCompareProduct, ILandingProduct } from '@smetka/shared-types';

export interface IHighlightProductListProps {
  /** hero: priced at the slide's chain, which the hero already names */
  products: ILandingProduct[] | ILandingCompareProduct[];
  /** list every chain's price on each card (products with `offers`) */
  showOffers?: boolean;
  /** called when the row is scrolled to its end: load the next page */
  onEndReached?: () => void;
}
