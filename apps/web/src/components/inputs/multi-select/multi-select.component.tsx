'use client';

import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { ChevronDownIcon, FunnelIcon } from '@heroicons/react/20/solid';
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
    <Popover className="@container relative">
      <PopoverButton
        aria-label={`${label}, ${selected.join(', ') || allLabel}`}
        className="group flex min-h-10 w-full items-center justify-center gap-1 rounded-control border border-line bg-surface px-1 text-xs @[12rem]:gap-2 @[12rem]:px-3 @[12rem]:text-sm font-medium hover:border-teal focus-visible:outline-teal"
      >
        <span className="hidden truncate @[10rem]:inline">{first ?? allLabel}</span>
        <span className="hidden @[6.5rem]:inline @[10rem]:hidden">{label}</span>
        <FunnelIcon aria-hidden className="size-4 shrink-0 @[6.5rem]:hidden" />
        {first && (
          <span className="rounded-control text-teal @[4rem]:bg-teal-soft @[4rem]:px-1.5 @[4rem]:py-0.5 @[10rem]:hidden">
            {selected.length}
          </span>
        )}
        {rest.length > 0 && (
          <span className="hidden whitespace-nowrap rounded-control bg-teal-soft px-1 py-1 text-xs text-teal @[10rem]:inline">
            {t('more', { count: rest.length })}
          </span>
        )}
        {first && (
          <span
            aria-hidden
            className="pointer-events-none absolute top-full z-50 mt-1 hidden w-max max-w-48 rounded-control bg-foreground px-3 py-2 text-xs whitespace-normal text-paper group-hover:block group-focus-visible:block group-data-open:hidden"
          >
            <span className="@[10rem]:hidden">{selected.join(', ')}</span>
            <span className="hidden @[10rem]:inline">{rest.length ? rest.join(', ') : first}</span>
          </span>
        )}
        <ChevronDownIcon aria-hidden className="hidden size-4 shrink-0 @[6.5rem]:block @[10rem]:ml-auto" />
      </PopoverButton>
      <PopoverPanel
        anchor={{ to: 'bottom start', gap: 6, padding: 10 }}
        className="z-50 max-h-80 w-(--button-width) min-w-64 max-w-[90vw] overflow-y-auto rounded-card border border-line bg-surface p-1 text-sm shadow-lg"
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
