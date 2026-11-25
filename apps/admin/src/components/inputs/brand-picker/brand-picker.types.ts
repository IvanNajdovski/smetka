export interface IBrandPickerResult {
  /** the brand's display name, or undefined when marked unbranded */
  brandName?: string;
  unbranded: boolean;
}

export interface IBrandPickerProps {
  /** the silver product whose brand is being set */
  productId: string;
  /** brand text extraction found in the raw string — prefills "create" */
  brandRaw?: string;
  onResolved: (result: IBrandPickerResult) => void;
  onCancel: () => void;
}
