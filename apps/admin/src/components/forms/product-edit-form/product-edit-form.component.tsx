'use client';

import { useMemo, useState } from 'react';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BrandSelect } from '@/components/inputs/brand-select/brand-select.component';
import { CategoryPicker } from '@/components/inputs/category-picker/category-picker.component';
import { FormBanner, FormField } from '@smetka/ui';
import { FormSelect } from '@/components/inputs/form-select/form-select.component';

import { SALE_TYPE_OPTIONS, SIZE_UNIT_OPTIONS } from './product-edit-form.constants';
import { changesOf, followServer, toDraft } from './product-edit-form.helpers';
import type { IProductEditDraft, IProductEditFormProps } from './product-edit-form.types';

// every editable field of a silver row or gold product; Save sends only the
// fields that changed. The parent remounts it (key) after a save, so the
// draft starts again from what the API returned. When the product changes
// underneath (a split recomputes the brand), fields nobody touched follow it,
// so Save never writes the old value back.
export const ProductEditForm = ({ values, categories, listing = false, onSave, saving, error, notice }: IProductEditFormProps) => {
  const [draft, setDraft] = useState<IProductEditDraft>(() => toDraft(values));
  const [seen, setSeen] = useState<IProductEditDraft>(() => toDraft(values));
  const [pickingCategory, setPickingCategory] = useState(false);

  const initial = useMemo(() => toDraft(values), [values]);
  // set during render: React's pattern for state that follows a changed prop
  if (Object.keys(changesOf(seen, initial, listing)).length > 0) {
    setSeen(initial);
    setDraft(followServer(draft, seen, initial));
  }
  const changes = useMemo(() => changesOf(initial, draft, listing), [initial, draft, listing]);
  const changed = Object.keys(changes).length > 0;
  const categoryNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const department of categories) {
      for (const sub of department.subcategories) names.set(sub.id, `${department.name} › ${sub.name}`);
    }
    return names;
  }, [categories]);

  const set = <K extends keyof IProductEditDraft>(key: K) => (value: IProductEditDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) onSave(changes);
      }}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FormField label="Name (Macedonian)" name="canonicalName" value={draft.canonicalName} onChange={set('canonicalName')} />
        <FormField label="Name (English)" name="canonicalNameEn" value={draft.canonicalNameEn} onChange={set('canonicalNameEn')} />
        <BrandSelect label="Brand" value={draft.brand} onChange={set('brand')} disabled={saving} />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Category</span>
          {pickingCategory ? (
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <CategoryPicker
                  categories={categories}
                  autoFocus
                  onPick={(id) => {
                    setDraft((d) => ({ ...d, categoryId: id, categoryName: categoryNames.get(id) ?? id }));
                    setPickingCategory(false);
                  }}
                />
              </div>
              <button type="button" onClick={() => setPickingCategory(false)} className="text-xs text-slate hover:text-foreground">
                Cancel
              </button>
            </div>
          ) : (
            <div className="flex min-h-9 items-center gap-2 text-sm">
              <span className={draft.categoryId ? 'font-medium text-foreground' : 'italic text-slate'}>
                {draft.categoryName || 'No category'}
              </span>
              <button type="button" onClick={() => setPickingCategory(true)} className="text-xs text-teal hover:underline">
                Change
              </button>
            </div>
          )}
        </div>
        <FormField label="Variant (flavour, scent, colour…)" name="variant" value={draft.variant} onChange={set('variant')} />
        <FormSelect label="Sold as" name="saleType" value={draft.saleType} onChange={set('saleType')} options={SALE_TYPE_OPTIONS} />
        <div className="grid grid-cols-3 gap-3">
          <FormField label="Size" name="sizeValue" type="number" value={draft.sizeValue} onChange={set('sizeValue')} />
          <FormSelect label="Unit" name="sizeUnit" value={draft.sizeUnit} onChange={set('sizeUnit')} options={SIZE_UNIT_OPTIONS} />
          <FormField label="Pack of" name="packageSize" type="number" value={draft.packageSize} onChange={set('packageSize')} />
        </div>
        {listing ? (
          <>
            <FormField label="Packaging" name="packaging" value={draft.packaging} onChange={set('packaging')} />
            <FormField label="Barcode" name="barcode" value={draft.barcode} onChange={set('barcode')} />
            <FormField label="Chain code" name="chainSku" value={draft.chainSku} onChange={set('chainSku')} />
          </>
        ) : null}
      </div>
      {error ? <FormBanner tone="error">{error}</FormBanner> : null}
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton variant="primary" onClick={() => changed && onSave(changes)} disabled={!changed} loading={saving}>
          Save
        </ActionButton>
        {changed ? (
          <ActionButton variant="neutral" onClick={() => setDraft(initial)}>
            Discard changes
          </ActionButton>
        ) : notice ? (
          <span className="text-sm text-teal">{notice}</span>
        ) : null}
      </div>
    </form>
  );
};
