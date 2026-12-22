'use client';

import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { AdjustmentsHorizontalIcon, XMarkIcon } from '@heroicons/react/20/solid';
import { useLocale, useTranslations } from 'next-intl';

import { MultiSelect } from '@/components/inputs/multi-select/multi-select.component';
import { ShopLocationBar } from '@/components/layouts/shop-location-bar/shop-location-bar.component';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IShopSettingsPanelProps, IShopSettingsSummaryProps } from './shop-settings-panel.types';

// what's set, in one line: where from, the chains, the budget
const useSummary = ({ shop, chains, budget }: Pick<IShopSettingsPanelProps, 'shop' | 'chains' | 'budget'>) => {
  const t = useTranslations('Shop');
  const tl = useTranslations('ShoppingList');
  const locale = useLocale();
  const where =
    shop.location.status === 'found'
      ? `${shop.isPin ? t('fromPin') : t('fromLocation')} · ${tl('kmShort', { km: String(shop.maxKm) })}`
      : t('noStart');
  const picked = chains.chains.filter((c) => chains.ids.includes(c.id)).map((c) => c.name);
  const chainText = picked.length === 0 ? t('allChains') : picked.length <= 2 ? picked.join(', ') : t('chainCount', { count: picked.length });
  return [where, chainText, ...(budget ? [t('budgetShort', { amount: formatDenars(budget, locale) })] : [])];
};

// Beside /shop's title: what's set, as one button that opens the panel
export const ShopSettingsSummary = ({ shop, chains, budget, onOpen }: IShopSettingsSummaryProps) => {
  const t = useTranslations('Shop');
  const parts = useSummary({ shop, chains, budget });
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${t('settings')}: ${parts.join(', ')}`}
      className="flex min-h-10 min-w-0 items-center gap-2 rounded-control border border-line bg-surface px-3 py-1.5 text-left text-sm hover:border-teal focus-visible:outline-2 focus-visible:outline-teal"
    >
      <AdjustmentsHorizontalIcon aria-hidden className="size-4 shrink-0 text-teal" />
      <span className="min-w-0 truncate text-ink-2">{parts.join(' · ')}</span>
    </button>
  );
};

// /shop's settings, in a panel from the right: where the trip starts
// (location or pin, and how far, on one line), the chains to prefer (one
// field, "All chains" when none is picked) and this trip's budget, full
// width. Not in the modal registry: it shows the live plan's location, which
// a registry config (fixed when opened) wouldn't follow.
export const ShopSettingsPanel = ({ shop, chains, budget, onBudget, isOpen, onClose }: IShopSettingsPanelProps) => {
  const t = useTranslations('Shop');

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex justify-end">
        <DialogPanel
          transition
          className="flex h-full w-full max-w-sm flex-col overflow-y-auto border-l border-line bg-surface shadow-xl transition duration-200 data-closed:translate-x-8 data-closed:opacity-0"
        >
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <AdjustmentsHorizontalIcon aria-hidden className="size-5 shrink-0 text-teal" />
            <DialogTitle className="min-w-0 flex-1 text-base font-semibold text-foreground">{t('settings')}</DialogTitle>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="rounded-control p-1.5 text-slate hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
            >
              <XMarkIcon aria-hidden className="size-5" />
            </button>
          </div>
          <div className="flex flex-col gap-4 p-4">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-medium text-slate">{t('startFrom')}</span>
              {/* both buttons and the km switch on one line */}
              <ShopLocationBar shop={shop} className="w-full flex-nowrap" />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-medium text-slate">{t('chains')}</span>
              <MultiSelect
                label={t('chains')}
                allLabel={t('allChains')}
                options={chains.chains.map((c) => ({ value: c.id, label: c.name }))}
                value={chains.ids}
                onChange={chains.setIds}
              />
            </div>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-medium text-slate">{t('budget')}</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={9999999}
                placeholder={t('budgetPlaceholder')}
                value={budget ?? ''}
                onChange={(e) => {
                  const value = Math.round(Number(e.target.value));
                  onBudget(e.target.value && value >= 1 ? Math.min(value, 9999999) : null);
                }}
                className="block h-10 w-full rounded-control border border-line bg-surface px-3 text-sm text-foreground tabular-nums placeholder:text-slate focus-visible:outline-2 focus-visible:outline-teal"
              />
            </label>
            {chains.isError ? (
              <p role="alert" className="text-xs text-danger">
                {t('settingsError')}
              </p>
            ) : null}
          </div>
          <div className="mt-auto border-t border-line p-4">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {t('done')}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};
