'use client';

import { useState } from 'react';

import {
  useBrandSearchQuery,
  useCreateBrandMutation,
  useResolveBrandMutation,
} from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { BaseCombobox } from '../base-combobox/base-combobox.component';
import { FormBanner } from '../form-banner/form-banner.component';
import type { IBrandPickerProps } from './brand-picker.types';

type TMode = 'choose' | 'link' | 'create';

// Sets one silver row's brand: link an existing brand, create a new one
// (prefilled from the extracted brand text), or mark it unbranded. Uses the
// same resolve-brand endpoint the old Resolve page did — the picked brand is
// also learned as an alias for the row's extracted brand text.
export const BrandPicker = ({ productId, brandRaw, onResolved, onCancel }: IBrandPickerProps) => {
  const resolveBrandMutation = useResolveBrandMutation();
  const createBrandMutation = useCreateBrandMutation();

  const [mode, setMode] = useState<TMode>('choose');
  const [brandQuery, setBrandQuery] = useState(brandRaw ?? '');
  const [brandId, setBrandId] = useState('');
  const [newBrandName, setNewBrandName] = useState(brandRaw ?? '');

  const debouncedBrandQuery = useDebounce(brandQuery, 300);
  const brandSearchQuery = useBrandSearchQuery(debouncedBrandQuery, mode === 'link');

  const error = resolveBrandMutation.error ?? createBrandMutation.error;

  const linkBrand = () => {
    const picked = brandSearchQuery.data?.find((b) => b.id === brandId);
    if (!picked) return;
    resolveBrandMutation.mutate(
      { productId, body: { brandId } },
      { onSuccess: () => onResolved({ brandName: picked.canonicalName, unbranded: false }) },
    );
  };
  const createAndLink = async () => {
    const name = newBrandName.trim();
    if (!name) return;
    const brand = await createBrandMutation.mutateAsync({ canonicalName: name, websiteUrl: null });
    resolveBrandMutation.mutate(
      { productId, body: { brandId: brand.id } },
      { onSuccess: () => onResolved({ brandName: brand.canonicalName, unbranded: false }) },
    );
  };
  const markUnbranded = () =>
    resolveBrandMutation.mutate(
      { productId, body: { unbranded: true } },
      { onSuccess: () => onResolved({ unbranded: true }) },
    );

  return (
    <div className="mt-1 space-y-2">
      {mode === 'choose' ? (
        <div className="flex flex-wrap gap-2">
          <ActionButton variant="neutral" onClick={() => setMode('link')}>
            Link brand
          </ActionButton>
          <ActionButton variant="neutral" onClick={() => setMode('create')}>
            New brand
          </ActionButton>
          <ActionButton variant="reject" onClick={markUnbranded} loading={resolveBrandMutation.isPending}>
            Unbranded
          </ActionButton>
          <ActionButton variant="neutral" onClick={onCancel}>
            Cancel
          </ActionButton>
        </div>
      ) : mode === 'link' ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-56">
            <BaseCombobox
              options={(brandSearchQuery.data ?? []).map((b) => ({ value: b.id, label: b.canonicalName }))}
              value={brandId}
              onChange={setBrandId}
              query={brandQuery}
              onQueryChange={setBrandQuery}
              loading={brandSearchQuery.isLoading}
              placeholder="Search brands…"
              emptyText="No matching brand"
            />
          </div>
          <ActionButton variant="approve" onClick={linkBrand} disabled={!brandId} loading={resolveBrandMutation.isPending}>
            Set
          </ActionButton>
          <ActionButton variant="neutral" onClick={() => setMode('choose')}>
            Back
          </ActionButton>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newBrandName}
            onChange={(e) => setNewBrandName(e.target.value)}
            placeholder="Brand name"
            className="w-48 rounded-lg border border-line bg-background px-2 py-1.5 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
          />
          <ActionButton
            variant="approve"
            onClick={createAndLink}
            disabled={!newBrandName.trim()}
            loading={createBrandMutation.isPending || resolveBrandMutation.isPending}
          >
            Create & set
          </ActionButton>
          <ActionButton variant="neutral" onClick={() => setMode('choose')}>
            Back
          </ActionButton>
        </div>
      )}
      {error ? (
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Could not set the brand — try again.')}</FormBanner>
      ) : null}
    </div>
  );
};
