import type { IProductEditDraft, IProductEditValues, TProductEditChanges } from './product-edit-form.types';
import { UNIT_TYPE_OF } from './product-edit-form.constants';

export const toDraft = (v: IProductEditValues): IProductEditDraft => ({
  canonicalName: v.canonicalName,
  canonicalNameEn: v.canonicalNameEn ?? '',
  brand: v.brand,
  categoryId: v.categoryId ?? '',
  categoryName: v.categoryName ?? '',
  variant: v.variant ?? '',
  sizeValue: v.sizeValue != null ? String(v.sizeValue) : '',
  sizeUnit: v.sizeUnit ?? '',
  packageSize: v.packageSize != null ? String(v.packageSize) : '',
  saleType: v.saleType,
  packaging: v.packaging ?? '',
  barcode: v.barcode ?? '',
  chainSku: v.chainSku ?? '',
});

const numberOrNull = (text: string) => (text.trim() === '' ? null : Number(text.replace(',', '.')));

/** the fields that differ from what was loaded, in the API's shape */
export const changesOf = (before: IProductEditDraft, after: IProductEditDraft, listing: boolean): TProductEditChanges => {
  const out: TProductEditChanges = {};
  const text = (key: 'canonicalNameEn' | 'variant' | 'packaging' | 'barcode' | 'chainSku') =>
    after[key].trim() !== before[key].trim() ? after[key].trim() || null : undefined;
  if (after.canonicalName.trim() !== before.canonicalName.trim()) out.canonicalName = after.canonicalName.trim();
  const en = text('canonicalNameEn');
  if (en !== undefined) out.canonicalNameEn = en;
  if ((after.brand?.id ?? null) !== (before.brand?.id ?? null)) out.brandId = after.brand?.id ?? null;
  if (after.categoryId && after.categoryId !== before.categoryId) out.categoryId = after.categoryId;
  const variant = text('variant');
  if (variant !== undefined) out.variant = variant;
  if (after.sizeValue.trim() !== before.sizeValue.trim()) out.sizeValue = numberOrNull(after.sizeValue);
  if (after.sizeUnit !== before.sizeUnit) {
    out.sizeUnit = (after.sizeUnit || null) as TProductEditChanges['sizeUnit'];
    out.unitType = after.sizeUnit ? UNIT_TYPE_OF[after.sizeUnit] : null;
  }
  if (after.packageSize.trim() !== before.packageSize.trim()) out.packageSize = numberOrNull(after.packageSize);
  if (after.saleType !== before.saleType) out.saleType = after.saleType as TProductEditChanges['saleType'];
  if (listing) {
    for (const key of ['packaging', 'barcode', 'chainSku'] as const) {
      const value = text(key);
      if (value !== undefined) out[key] = value;
    }
  }
  return out;
};
