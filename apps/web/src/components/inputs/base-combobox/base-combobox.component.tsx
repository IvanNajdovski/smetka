'use client';

import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { CheckIcon, ChevronUpDownIcon } from '@heroicons/react/20/solid';

import type { IBaseComboboxOption, IBaseComboboxProps } from './base-combobox.types';

// same primitive as preprop's apps/web BaseCombobox (identical structure/
// classes: ComboboxButton + chevron, CheckIcon on the selected option) —
// see base-combobox.types.ts for how this one differs (server-filtered
// options, lifted query state, a loading affordance).
export const BaseCombobox = ({
  options,
  value,
  onChange,
  query,
  onQueryChange,
  id,
  name,
  placeholder,
  invalid,
  disabled,
  loading,
  emptyText,
  autoFocus,
}: IBaseComboboxProps) => {
  const selectedOption = options.find((option) => option.value === value) ?? null;

  return (
    <Combobox
      value={selectedOption}
      by="value"
      onChange={(option: IBaseComboboxOption | null) => onChange(option?.value ?? '')}
      onClose={() => onQueryChange('')}
      disabled={disabled}
      invalid={invalid}
      name={name}
      immediate
    >
      <div className="relative">
        <ComboboxInput
          id={id}
          displayValue={(option: IBaseComboboxOption | null) => option?.label ?? ''}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          autoFocus={autoFocus}
          className="w-full rounded-lg border border-ink-2/15 bg-surface px-3.5 py-2.5 text-sm text-ink-2 outline-none transition-colors placeholder:text-slate/50 focus:border-teal focus:ring-2 focus:ring-teal/20 data-invalid:border-danger data-disabled:cursor-not-allowed data-disabled:opacity-50"
        />
        <ComboboxButton className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate">
          <ChevronUpDownIcon className="h-4 w-4" aria-hidden />
        </ComboboxButton>

        <ComboboxOptions
          anchor="bottom start"
          transition
          className="max-h-72 w-[var(--input-width)] overflow-y-auto rounded-lg border border-ink-2/10 bg-background p-1 shadow-lg transition duration-100 ease-out data-leave:opacity-0 [--anchor-gap:6px]"
        >
          {loading ? (
            <div className="px-3 py-2 text-sm text-slate">Searching…</div>
          ) : options.length === 0 ? (
            <div className="px-3 py-2 text-sm text-slate">{query ? (emptyText ?? 'No matches') : null}</div>
          ) : (
            options.map((option) => (
              <ComboboxOption
                key={option.value}
                value={option}
                className="group flex cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-sm text-ink-2 data-focus:bg-teal/10"
              >
                <span>{option.label}</span>
                <CheckIcon className="hidden h-4 w-4 shrink-0 text-teal group-data-selected:block" aria-hidden />
              </ComboboxOption>
            ))
          )}
        </ComboboxOptions>
      </div>
    </Combobox>
  );
};
