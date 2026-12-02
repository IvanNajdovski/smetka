'use client';

import { useState } from 'react';

import {
  useCreateManufacturerMutation,
  useManufacturerSearchQuery,
  useUpdateBrandMutation,
} from '@/api/queries/admin/admin.queries';

import { BaseCombobox } from '@/components/inputs/base-combobox/base-combobox.component';
import { FormBanner } from '@smetka/ui';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { CREATE_OPTION_PREFIX } from './manufacturer-picker.constants';
import type { IManufacturerPickerProps } from './manufacturer-picker.types';

// "Made by" row on a brand card: shows the brand's manufacturer, and on
// "Set"/"Change" turns into a server-filtered search (BaseCombobox) whose
// last option creates a new manufacturer from the typed name — so linking
// Livada to a maker that doesn't exist yet is one step, not a trip to the
// Manufacturers page. With role="distributor" it edits the brand's distributor
// the same way.
export const ManufacturerPicker = ({ brandId, manufacturerId, manufacturerName, role = 'maker' }: IManufacturerPickerProps) => {
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');

  const debouncedQuery = useDebounce(query, 300);
  const searchQuery = useManufacturerSearchQuery(debouncedQuery, editing);
  const updateBrandMutation = useUpdateBrandMutation();
  const createManufacturerMutation = useCreateManufacturerMutation();

  const trimmedQuery = query.trim();
  const results = searchQuery.data ?? [];
  const hasExactMatch = results.some((m) => m.name.toLowerCase() === trimmedQuery.toLowerCase());
  const options = [
    ...results.map((m) => ({ value: m.id, label: m.country ? `${m.name} (${m.country})` : m.name })),
    ...(trimmedQuery && !hasExactMatch
      ? [{ value: `${CREATE_OPTION_PREFIX}${trimmedQuery}`, label: `+ Create “${trimmedQuery}”` }]
      : []),
  ];
  const error = updateBrandMutation.error ?? createManufacturerMutation.error;
  const saving = updateBrandMutation.isPending || createManufacturerMutation.isPending;

  const setManufacturer = (nextId: string | null) => {
    updateBrandMutation.mutate(
      { brandId, body: role === 'distributor' ? { distributorId: nextId } : { manufacturerId: nextId } },
      {
        onSuccess: () => {
          setEditing(false);
          setQuery('');
        },
      },
    );
  };

  const handleSelect = async (value: string) => {
    if (!value) return;
    if (value.startsWith(CREATE_OPTION_PREFIX)) {
      const created = await createManufacturerMutation.mutateAsync({
        name: value.slice(CREATE_OPTION_PREFIX.length),
        ...(role === 'distributor' ? { kind: 'distributor' as const } : {}),
      });
      setManufacturer(created.id);
      return;
    }
    setManufacturer(value);
  };

  return (
    <div className="flex flex-col gap-1.5">
      {editing ? (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <BaseCombobox
              options={options}
              value=""
              onChange={handleSelect}
              query={query}
              onQueryChange={setQuery}
              loading={searchQuery.isLoading}
              disabled={saving}
              placeholder={role === 'distributor' ? 'Search companies…' : 'Search manufacturers…'}
              emptyText="Type a name to create one"
            />
          </div>
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-slate hover:text-foreground">
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="text-slate">{role === 'distributor' ? 'Distributor' : 'Made by'}</span>
          <span className={manufacturerName ? 'font-medium text-foreground' : 'italic text-slate'}>
            {manufacturerName ?? 'unknown'}
          </span>
          <button type="button" onClick={() => setEditing(true)} className="text-teal hover:underline">
            {manufacturerId ? 'Change' : 'Set'}
          </button>
          {manufacturerId ? (
            <button
              type="button"
              onClick={() => setManufacturer(null)}
              disabled={saving}
              className="text-slate hover:text-danger disabled:opacity-50"
            >
              Remove
            </button>
          ) : null}
        </div>
      )}
      {error ? <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, role === 'distributor' ? 'Could not save the distributor.' : 'Could not save the manufacturer.')}</FormBanner> : null}
    </div>
  );
};
