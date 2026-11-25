/** Theme tokens (global.css) the receipt mark is drawn in. */
export type TReceiptToken = 'foreground' | 'slate' | 'teal' | 'surface';

export interface IReceiptReadingLoaderProps {
  label?: string;
}

export interface IReceiptLine {
  d: string;
  token: TReceiptToken;
  strokeWidth: number;
  strokeDasharray?: string;
  /** Fraction of the loop at which the scan band reaches this line. */
  litAt: number;
}
