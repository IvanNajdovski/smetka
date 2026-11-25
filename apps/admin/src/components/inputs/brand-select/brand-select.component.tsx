'use client';

import { useState } from 'react';

import { useBrandSearchQuery } from '@/api/queries/admin/admin.queries';
import { BaseCombobox } from '@/components/inputs/base-combobox/base-combobox.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';

import { NO_BRAND_OPTION } from './brand-select.constants';
import type { IBrandSelectProps } from './brand-select.types';

// a form's brand field: the brand's name with "Change", which opens a
// server-side search (any of the brand's names, either script) and a
// "No brand" choice. Saving is the form's job.
export const BrandSelect = ({ label, value, onChange, disabled }: IBrandSelectProps) => {
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 300);
  const searchQuery = useBrandSearchQuery(debouncedQuery, editing);

  const options = [
    { value: NO_BRAND_OPTION, label: '— No brand —' },
    ...(searchQuery.data ?? []).map((b) => ({
      value: b.id,
      label: b.canonicalNameEn && b.canonicalNameEn !== b.canonicalName ? `${b.canonicalName} (${b.canonicalNameEn})` : b.canonicalName,
    })),
  ];

  const handleSelect = (picked: string) => {
    if (!picked) return;
    if (picked === NO_BRAND_OPTION) onChange(null);
    else onChange({ id: picked, name: searchQuery.data?.find((b) => b.id === picked)?.canonicalName ?? picked });
    setEditing(false);
    setQuery('');
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-ink-2">{label}</span>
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
              placeholder="Search brands…"
              emptyText="No brand by that name"
              autoFocus
            />
          </div>
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-slate hover:text-foreground">
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex min-h-9 items-center gap-2 text-sm">
          <span className={value ? 'font-medium text-foreground' : 'italic text-slate'}>{value?.name ?? 'No brand'}</span>
          <button type="button" onClick={() => setEditing(true)} disabled={disabled} className="text-xs text-teal hover:underline disabled:opacity-50">
            Change
          </button>
        </div>
      )}
    </div>
  );
};
