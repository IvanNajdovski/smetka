'use client';

import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react';
import { CheckIcon, ChevronUpDownIcon } from '@heroicons/react/16/solid';

import type { IBaseMultiSelectProps } from './base-multi-select.types';

// Headless UI's Listbox with `multiple`, styled like BaseSelect. Nothing
// picked means all; picking every option collapses back to all, so the
// caller's URL stays short
export const BaseMultiSelect = ({ options, value, onChange, allLabel, className, ...props }: IBaseMultiSelectProps) => {
  const picked = value.filter((v) => options.some((o) => o.value === v));
  const all = picked.length === 0 || picked.length === options.length;
  const label = all ? allLabel : options.filter((o) => picked.includes(o.value)).map((o) => o.label).join(', ');

  return (
    <Listbox
      multiple
      value={all ? options.map((o) => o.value) : picked}
      onChange={(next: string[]) => onChange(next.length === options.length ? [] : next)}
    >
      <div className={`relative ${className ?? ''}`}>
        <ListboxButton
          aria-label={props['aria-label']}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left text-sm text-foreground outline-none transition-colors focus:border-teal focus:ring-2 focus:ring-teal/20"
        >
          <span className="truncate">{label}</span>
          <ChevronUpDownIcon aria-hidden className="size-4 shrink-0 text-slate" />
        </ListboxButton>
        <ListboxOptions
          anchor={{ to: 'bottom start', gap: 4 }}
          className="z-50 w-(--button-width) rounded-lg border border-line bg-surface p-1 shadow-lg outline-none"
        >
          {options.map((o) => (
            <ListboxOption
              key={o.value}
              value={o.value}
              className="group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground select-none data-focus:bg-line/60"
            >
              <CheckIcon aria-hidden className="invisible size-4 text-teal group-data-selected:visible" />
              {o.label}
            </ListboxOption>
          ))}
        </ListboxOptions>
      </div>
    </Listbox>
  );
};
