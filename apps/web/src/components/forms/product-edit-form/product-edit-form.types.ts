import type { ICategoryTreeNode } from '@smetka/shared-types';
import type { TUpdateAdminSilverInput } from '@smetka/validation';

import type { IBrandSelectValue } from '@/components/inputs/brand-select/brand-select.types';

/** what the form edits, as loaded (a silver row or a gold product) */
export interface IProductEditValues {
  canonicalName: string;
  canonicalNameEn?: string;
  brand: IBrandSelectValue | null;
  categoryId?: string;
  categoryName?: string;
  variant?: string;
  sizeValue?: number;
  sizeUnit?: string;
  packageSize?: number;
  saleType: string;
  /** listing-only fields (silver): shown when `listing` is set */
  packaging?: string;
  barcode?: string;
  chainSku?: string;
}

/** the changed fields only; gold ignores the listing-only ones */
export type TProductEditChanges = TUpdateAdminSilverInput;

export interface IProductEditFormProps {
  values: IProductEditValues;
  categories: ICategoryTreeNode[];
  /** a silver listing: also packaging, barcode and chain code */
  listing?: boolean;
  onSave: (changes: TProductEditChanges) => void;
  saving: boolean;
  /** the API's message for a failed save */
  error?: string;
  /** shown under the Save button after a save, e.g. "Saved" */
  notice?: string;
}

/** the form's own state: every field as typed */
export interface IProductEditDraft {
  canonicalName: string;
  canonicalNameEn: string;
  brand: IBrandSelectValue | null;
  categoryId: string;
  categoryName: string;
  variant: string;
  sizeValue: string;
  sizeUnit: string;
  packageSize: string;
  saleType: string;
  packaging: string;
  barcode: string;
  chainSku: string;
}
