'use client';

import { useState } from 'react';

import type { TDistributorCountry } from '@smetka/shared-types';

import {
  useAddBrandDistributorMutation,
  useCreateManufacturerMutation,
  useManufacturerSearchQuery,
  useRemoveBrandDistributorMutation,
} from '@/api/queries/admin/admin.queries';

import { BaseCombobox } from '@/components/inputs/base-combobox/base-combobox.component';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { CREATE_OPTION_PREFIX } from '@/components/inputs/manufacturer-picker/manufacturer-picker.constants';
import { FormBanner } from '@smetka/ui';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { COUNTRY_OPTIONS, INPUT_CLASS } from './brand-distributors.constants';
import type { IBrandDistributorsProps } from './brand-distributors.types';

// "Distributed by" rows on a brand card (brand_distributors): who distributes
// the brand, per country (MK first, else one in the region), with the
// evidence link. "Add" searches companies (or creates one as a distributor),
// then takes the country and the source URL.
export const BrandDistributors = ({ brandId, distributors }: IBrandDistributorsProps) => {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [company, setCompany] = useState<{ id: string; name: string } | null>(null);
  const [country, setCountry] = useState<TDistributorCountry>('MK');
  const [sourceUrl, setSourceUrl] = useState('');

  const debouncedQuery = useDebounce(query, 300);
  const searchQuery = useManufacturerSearchQuery(debouncedQuery, adding && !company);
  const addMutation = useAddBrandDistributorMutation();
  const removeMutation = useRemoveBrandDistributorMutation();
  const createManufacturerMutation = useCreateManufacturerMutation();

  const trimmedQuery = query.trim();
  const results = searchQuery.data ?? [];
  const hasExactMatch = results.some((m) => m.name.toLowerCase() === trimmedQuery.toLowerCase());
  const options = [
    ...results.map((m) => ({ value: m.id, label: m.country ? `${m.name} (${m.country})` : m.name })),
    ...(trimmedQuery && !hasExactMatch
      ? [{ value: `${CREATE_OPTION_PREFIX}${trimmedQuery}`, label: `+ Create “${trimmedQuery}” as a distributor` }]
      : []),
  ];
  const error = addMutation.error ?? removeMutation.error ?? createManufacturerMutation.error;
  const saving = addMutation.isPending || createManufacturerMutation.isPending;

  const reset = () => {
    setAdding(false);
    setQuery('');
    setCompany(null);
    setCountry('MK');
    setSourceUrl('');
  };

  const handleSelect = async (value: string) => {
    if (!value) return;
    if (value.startsWith(CREATE_OPTION_PREFIX)) {
      const created = await createManufacturerMutation.mutateAsync({
        name: value.slice(CREATE_OPTION_PREFIX.length),
        kind: 'distributor',
      });
      setCompany({ id: created.id, name: created.name });
      return;
    }
    const picked = results.find((m) => m.id === value);
    if (picked) setCompany({ id: picked.id, name: picked.name });
  };

  const handleSave = () => {
    if (!company) return;
    addMutation.mutate(
      { brandId, body: { companyId: company.id, country, sourceUrl: sourceUrl.trim() || null } },
      { onSuccess: reset },
    );
  };

  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-slate">Distributed by</span>
        {distributors.length ? null : <span className="italic text-slate">unknown</span>}
        {adding ? null : (
          <button type="button" onClick={() => setAdding(true)} className="text-teal hover:underline">
            Add
          </button>
        )}
      </div>
      {distributors.length ? (
        <ul className="flex flex-col gap-1">
          {distributors.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="rounded bg-surface px-1 font-mono text-[10px] text-slate">{d.country}</span>
              <span className="font-medium text-foreground">{d.companyName}</span>
              {d.sourceUrl ? (
                <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="text-teal hover:underline">
                  source
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => removeMutation.mutate({ brandId, distributorId: d.id })}
                disabled={removeMutation.isPending}
                className="text-slate hover:text-danger disabled:opacity-50"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {adding ? (
        <div className="flex flex-col gap-1.5">
          {company ? (
            <div className="flex items-center gap-2">
              <span className="font-medium text-foreground">{company.name}</span>
              <button type="button" onClick={() => setCompany(null)} className="text-slate hover:text-foreground">
                Change
              </button>
            </div>
          ) : (
            <BaseCombobox
              options={options}
              value=""
              onChange={handleSelect}
              query={query}
              onQueryChange={setQuery}
              loading={searchQuery.isLoading}
              disabled={saving}
              placeholder="Search companies…"
              emptyText="Type a name to create one"
            />
          )}
          <div className="flex items-center gap-2">
            <div className="w-20 shrink-0">
              <BaseSelect
                aria-label="Country"
                value={country}
                onChange={(e) => setCountry(e.target.value as TDistributorCountry)}
                options={COUNTRY_OPTIONS}
              />
            </div>
            <input
              type="url"
              aria-label="Source URL"
              placeholder="Source URL (the evidence)"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={!company || saving}
              className="font-medium text-teal hover:underline disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={reset} className="text-slate hover:text-foreground">
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {error ? <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Could not save the distributor.')}</FormBanner> : null}
    </div>
  );
};
