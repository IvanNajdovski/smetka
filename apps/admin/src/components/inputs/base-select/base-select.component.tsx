'use client';

import { Select } from '@headlessui/react';

import type { TBaseSelectProps } from './base-select.types';

// Headless UI's Select (a native <select>, so the platform's own picker on
// phones) styled like BaseInput
export const BaseSelect = ({ options, className, ...props }: TBaseSelectProps) => (
  <Select
    {...props}
    className={`w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-teal focus:ring-2 focus:ring-teal/20 data-disabled:opacity-50 ${className ?? ''}`}
  >
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </Select>
);
