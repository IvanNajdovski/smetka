'use client';

import { Switch } from '@headlessui/react';

import type { IFilterChipProps } from './filter-chip.types';

// an on/off list filter shown as a pill — a Headless UI Switch underneath,
// so it's a real toggle for keyboard and screen readers.
export const FilterChip = ({ label, checked, onChange, count }: IFilterChipProps) => (
  <Switch
    checked={checked}
    onChange={onChange}
    className="rounded-chip border border-line bg-surface px-3 py-1 text-sm text-ink-2 transition-colors hover:border-ink-2/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-checked:border-teal/30 data-checked:bg-teal-soft data-checked:font-medium data-checked:text-teal"
  >
    {label}
    {count !== undefined ? <span className="ml-1.5 tabular-nums opacity-70">{count.toLocaleString()}</span> : null}
  </Switch>
);
