export interface IProductsLoadFailedProps {
  onRetry: () => void;
  /** what didn't load, when it isn't products */
  text?: string;
}
