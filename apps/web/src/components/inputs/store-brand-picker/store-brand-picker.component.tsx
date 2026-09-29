'use client';

import { useState } from 'react';

import { useChainsQuery, useUpdateBrandMutation } from '@/api/queries/admin/admin.queries';

import { BaseCombobox } from '@/components/inputs/base-combobox/base-combobox.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IStoreBrandPickerProps } from './store-brand-picker.types';

// "Store brand of" row on a brand card, next to "Made by": marks a brand as a
// retail chain's own label. Set it only when the chain itself says so —
// selling at one chain only doesn't make a brand its own label. The chain
// list is short, so it's fetched once and filtered here.
export const StoreBrandPicker = ({ brandId, chainId, chainName }: IStoreBrandPickerProps) => {
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');

  const chainsQuery = useChainsQuery();
  const updateBrandMutation = useUpdateBrandMutation();

  const options = (chainsQuery.data ?? [])
    .filter((chain) => chain.name.toLowerCase().includes(query.trim().toLowerCase()))
    .map((chain) => ({ value: chain.id, label: chain.name }));

  const setChain = (nextId: string | null) => {
    updateBrandMutation.mutate(
      { brandId, body: { privateLabelChainId: nextId } },
      {
        onSuccess: () => {
          setEditing(false);
          setQuery('');
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-1.5">
      {editing ? (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <BaseCombobox
              options={options}
              value=""
              onChange={(value) => value && setChain(value)}
              query={query}
              onQueryChange={setQuery}
              loading={chainsQuery.isLoading}
              disabled={updateBrandMutation.isPending}
              placeholder="Pick the chain…"
              emptyText="No chain with that name"
            />
          </div>
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-slate hover:text-foreground">
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="text-slate">Store brand of</span>
          <span className={chainName ? 'font-medium text-foreground' : 'italic text-slate'}>{chainName ?? 'none'}</span>
          <button type="button" onClick={() => setEditing(true)} className="text-teal hover:underline">
            {chainId ? 'Change' : 'Set'}
          </button>
          {chainId ? (
            <button
              type="button"
              onClick={() => setChain(null)}
              disabled={updateBrandMutation.isPending}
              className="text-slate hover:text-danger disabled:opacity-50"
            >
              Remove
            </button>
          ) : null}
        </div>
      )}
      {updateBrandMutation.error ? (
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(updateBrandMutation.error, 'Could not save the chain.')}</FormBanner>
      ) : null}
    </div>
  );
};
