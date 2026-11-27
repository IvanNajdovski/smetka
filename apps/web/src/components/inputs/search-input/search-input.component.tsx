'use client';

import { MagnifyingGlassIcon } from '@heroicons/react/20/solid';

import type { ISearchInputProps } from './search-input.types';

// a product-name search box with a magnifier; the caller debounces
export const SearchInput = ({ value, onChange, label, placeholder, className = '' }: ISearchInputProps) => (
  <div className={`relative ${className}`}>
    <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate" />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      placeholder={placeholder}
      className="w-full rounded-control border border-line bg-surface py-2.5 pr-3.5 pl-9 text-base text-foreground outline-none sm:text-sm transition-colors placeholder:text-slate focus:border-teal focus:ring-2 focus:ring-teal/20"
    />
  </div>
);
