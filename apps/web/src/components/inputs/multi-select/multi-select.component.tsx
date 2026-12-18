'use client';

import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { ChevronDownIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

interface IMultiSelectProps<T extends string> {
  label: string;
  allLabel: string;
  options: readonly { value: T; label: string }[];
  value: readonly T[];
  onChange: (next: T[]) => void;
}

// An empty selection leaves the results unrestricted.
export function MultiSelect<T extends string>({ label, allLabel, options, value, onChange }: IMultiSelectProps<T>) {
  const t = useTranslations('MultiSelect');
  const selected = value.map((key) => options.find((option) => option.value === key)?.label ?? key);
  const [first, ...rest] = selected;

  return (
    <Popover className="relative">
      <PopoverButton
        aria-label={`${label}, ${selected.join(', ') || allLabel}`}
        className="group flex min-h-10 w-full items-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-medium hover:border-teal focus-visible:outline-teal"
      >
        <span className="truncate">{first ?? label}</span>
        {rest.length > 0 && (
          <span className="whitespace-nowrap rounded-control bg-teal-soft px-2 py-1 text-xs text-teal">
            {t('more', { count: rest.length })}
            <span
              aria-hidden
              className="pointer-events-none absolute left-0 top-full z-50 mt-1 hidden w-max max-w-full rounded-control bg-foreground px-3 py-2 whitespace-normal text-paper group-hover:block group-focus-visible:block group-data-open:hidden"
            >
              {rest.join(', ')}
            </span>
          </span>
        )}
        <ChevronDownIcon aria-hidden className="ml-auto size-4 shrink-0" />
      </PopoverButton>
      <PopoverPanel
        anchor={{ to: 'bottom start', gap: 6, padding: 10 }}
        className="z-50 w-64 max-w-[90vw] rounded-card border border-line bg-surface p-1 text-sm shadow-lg"
      >
        <fieldset>
          <legend className="sr-only">{label}</legend>
          <button
            type="button"
            aria-pressed={!value.length}
            onClick={() => onChange([])}
            className="w-full rounded-control px-3 py-3 text-left font-medium hover:bg-teal-soft aria-pressed:text-teal"
          >
            {allLabel}
          </button>
          {options.map((option) => {
            const checked = value.includes(option.value);
            return (
              <label
                key={option.value}
                className="flex cursor-pointer items-center gap-3 rounded-control px-3 py-3 hover:bg-teal-soft"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  className="size-4 accent-teal"
                  onChange={() =>
                    onChange(checked ? value.filter((key) => key !== option.value) : [...value, option.value])
                  }
                />
                {option.label}
              </label>
            );
          })}
        </fieldset>
      </PopoverPanel>
    </Popover>
  );
}
