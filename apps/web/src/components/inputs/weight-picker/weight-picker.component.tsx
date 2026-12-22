'use client';

import { useState } from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { useLocale, useTranslations } from 'next-intl';
import { formatWeight, gramsToQty, WEIGHT_PRESETS } from '@smetka/api-client';

import type { IWeightPickerProps } from './weight-picker.types';

// How much of a product sold by weight, between a list line's − and +: the
// weight is a button that opens quick picks and a field for the exact grams.
export const WeightPicker = ({ qty, name, onChange }: IWeightPickerProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const [grams, setGrams] = useState('');
  const typed = gramsToQty(grams);

  return (
    <Popover>
      <PopoverButton
        onClick={() => setGrams('')}
        aria-label={t('weightOf', { name, weight: formatWeight(qty, locale) })}
        className="min-w-13 rounded-control px-1 py-1.5 text-center text-sm font-semibold whitespace-nowrap text-teal tabular-nums hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
      >
        {formatWeight(qty, locale)}
      </PopoverButton>
      <PopoverPanel
        focus
        anchor={{ to: 'bottom end', gap: 8, padding: 12 }}
        className="z-30 w-72 max-w-[calc(100vw-1.5rem)] rounded-card border border-line bg-surface p-3 shadow-lg focus:outline-none"
      >
        {({ close }) => (
          <>
            <div className="flex flex-wrap gap-1.5">
              {WEIGHT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={preset === qty}
                  onClick={() => {
                    onChange(preset);
                    close();
                  }}
                  className="rounded-chip border border-line px-3 py-1.5 text-sm font-medium text-foreground tabular-nums hover:bg-background aria-pressed:border-teal aria-pressed:bg-teal-soft aria-pressed:text-teal focus-visible:outline-2 focus-visible:outline-teal"
                >
                  {formatWeight(preset, locale)}
                </button>
              ))}
            </div>
            <form
              className="mt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (typed === undefined) return;
                onChange(typed);
                close();
              }}
            >
              <label className="block text-xs text-slate">
                {t('weightExact')}
                <span className="mt-1 flex gap-2">
                  <input
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={5}
                    value={grams}
                    placeholder={String(Math.round(qty * 1000))}
                    onChange={(e) => setGrams(e.target.value.replace(/\D/g, ''))}
                    className="min-w-0 flex-1 rounded-control border border-line bg-background px-3 py-2 text-base text-foreground tabular-nums focus-visible:outline-2 focus-visible:outline-teal"
                  />
                  <button
                    type="submit"
                    disabled={typed === undefined}
                    className="shrink-0 rounded-control bg-teal px-3 py-2 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    {t('weightSet')}
                  </button>
                </span>
              </label>
            </form>
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
};
