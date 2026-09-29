'use client';

import { useState } from 'react';

import type { TSetSaleTypeInput } from '@smetka/validation';

import {
  useBrandSearchQuery,
  useCreateBrandMutation,
  useResolveBrandMutation,
  useSetSaleTypeMutation,
} from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BaseCombobox } from '@/components/inputs/base-combobox/base-combobox.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IUnresolvedProductCardProps } from './unresolved-product-card.types';

const SALE_TYPE_OPTIONS: { value: TSetSaleTypeInput['saleType']; label: string; hint: string }[] = [
  { value: 'raw_bulk', label: 'Raw · bulk', hint: 'sold loose by weight, no fixed package' },
  { value: 'prepared', label: 'Prepared', hint: 'cooked / ready-to-eat / heavily processed' },
  { value: 'packaged', label: 'Packaged', hint: 'fixed-size retail package' },
];

type TMode = 'view' | 'link' | 'create';

export const UnresolvedProductCard = ({ product, kind }: IUnresolvedProductCardProps) => {
  const [mode, setMode] = useState<TMode>('view');
  const [brandQuery, setBrandQuery] = useState('');
  const [brandId, setBrandId] = useState('');
  const [newBrandName, setNewBrandName] = useState(product.brandRaw ?? '');
  const [newBrandWebsite, setNewBrandWebsite] = useState('');

  const debouncedBrandQuery = useDebounce(brandQuery, 300);
  const brandSearchQuery = useBrandSearchQuery(debouncedBrandQuery, mode === 'link');

  const resolveBrandMutation = useResolveBrandMutation();
  const createBrandMutation = useCreateBrandMutation();
  const setSaleTypeMutation = useSetSaleTypeMutation();

  const error = resolveBrandMutation.error ?? createBrandMutation.error ?? setSaleTypeMutation.error;

  const reset = () => {
    setMode('view');
    setBrandQuery('');
    setBrandId('');
    setNewBrandWebsite('');
  };

  const handleConfirmLink = () => {
    if (!brandId) return;
    resolveBrandMutation.mutate({ productId: product.id, body: { brandId } }, { onSuccess: reset });
  };

  const handleMarkUnbranded = () => {
    resolveBrandMutation.mutate({ productId: product.id, body: { unbranded: true } });
  };

  const handleCreateAndLink = async () => {
    if (!newBrandName.trim()) return;
    const brand = await createBrandMutation.mutateAsync({
      canonicalName: newBrandName.trim(),
      websiteUrl: newBrandWebsite.trim() || null,
    });
    resolveBrandMutation.mutate({ productId: product.id, body: { brandId: brand.id } }, { onSuccess: reset });
  };

  return (
    <div className="rounded-lg border border-ink-2/10 bg-surface p-4">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-medium text-foreground">{product.rawString}</span>
        <span className="font-mono text-xs uppercase text-ink-2">{product.chainSlug}</span>
        {product.categoryName ? <span className="text-xs text-slate">{product.categoryName}</span> : null}
        {product.brandRaw ? (
          <span className="rounded-full bg-teal/10 px-2 py-0.5 text-xs font-medium text-teal">
            brand hint: {product.brandRaw}
          </span>
        ) : null}
      </div>

      {kind === 'saleType' ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {SALE_TYPE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              title={option.hint}
              onClick={() => setSaleTypeMutation.mutate({ productId: product.id, body: { saleType: option.value } })}
              disabled={setSaleTypeMutation.isPending}
              className="rounded-md border border-ink-2/20 bg-background px-3 py-1.5 text-sm text-foreground hover:border-teal hover:text-teal disabled:opacity-50"
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : mode === 'view' ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton variant="neutral" onClick={() => setMode('link')}>
            Link to brand
          </ActionButton>
          <ActionButton variant="neutral" onClick={() => setMode('create')}>
            Create new brand
          </ActionButton>
          <ActionButton variant="reject" onClick={handleMarkUnbranded} loading={resolveBrandMutation.isPending}>
            Mark unbranded
          </ActionButton>
        </div>
      ) : mode === 'link' ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="w-64">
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
          <ActionButton variant="approve" onClick={handleConfirmLink} disabled={!brandId} loading={resolveBrandMutation.isPending}>
            Confirm
          </ActionButton>
          <ActionButton variant="neutral" onClick={reset}>
            Cancel
          </ActionButton>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newBrandName}
            onChange={(e) => setNewBrandName(e.target.value)}
            placeholder="Brand name"
            className="w-48 rounded-md border border-ink-2/20 bg-background px-2 py-1.5 text-sm text-foreground focus:border-teal focus:outline-none"
          />
          <input
            type="text"
            value={newBrandWebsite}
            onChange={(e) => setNewBrandWebsite(e.target.value)}
            placeholder="https://… (optional)"
            className="w-56 rounded-md border border-ink-2/20 bg-background px-2 py-1.5 text-sm text-foreground focus:border-teal focus:outline-none"
          />
          <ActionButton
            variant="approve"
            onClick={handleCreateAndLink}
            disabled={!newBrandName.trim()}
            loading={createBrandMutation.isPending || resolveBrandMutation.isPending}
          >
            Create &amp; link
          </ActionButton>
          <ActionButton variant="neutral" onClick={reset}>
            Cancel
          </ActionButton>
        </div>
      )}

      {error ? (
        <div className="mt-2">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner>
        </div>
      ) : null}
    </div>
  );
};
