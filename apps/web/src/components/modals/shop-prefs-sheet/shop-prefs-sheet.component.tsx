'use client';

import { useState } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { useTranslations } from 'next-intl';
import { ShopPreferenceEnum, type IShopPrefs } from '@smetka/shared-types';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { MultiSelect } from '@/components/inputs/multi-select/multi-select.component';
import { PlaceButton } from '@/components/buttons/place-button/place-button.component';

import { SHOP_MAX_KM_OPTIONS } from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';

import type { IShopPrefsSheetProps } from './shop-prefs-sheet.types';

const PREFERENCES = [
  { value: ShopPreferenceEnum.Balanced, label: 'prefBalanced', hint: 'prefBalancedHint' },
  { value: ShopPreferenceEnum.Cheapest, label: 'prefCheapest', hint: 'prefCheapestHint' },
  { value: ShopPreferenceEnum.Closest, label: 'prefClosest', hint: 'prefClosestHint' },
] as const;
const CHIP =
  'rounded-control border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal';
const chip = (on: boolean) => `${CHIP} ${on ? 'border-teal bg-teal-soft text-teal' : 'border-line text-foreground hover:bg-background'}`;

// Where and how the shopper shops, in one sheet (docs/shopping-flow.md,
// section 3): location, distance, markets, shopping preference and, on
// /shop, the trip's budget (`onBudget`). Each change is saved at once (the
// user lost edits to the old Apply/Cancel draft); Done only closes. A side panel on desktop, a bottom sheet on a phone.
export const ShopPrefsSheet = ({ prefs, onApply, onClose, budget: savedBudget, onBudget }: IShopPrefsSheetProps) => {
  const t = useTranslations('ShopPrefs');
  const tl = useTranslations('YourLocation');
  const [draft, setDraft] = useState<IShopPrefs>(prefs);
  const [budget, setBudget] = useState<string>(savedBudget ? String(savedBudget) : '');
  const directory = useChainDirectoryQuery();
  const chains = (directory.data?.chains ?? []).map((c) => c.chain);
  const excluded = new Set(draft.excludedChainIds ?? []);
  const place = draft.place;
  const nearby = !!place && 'lat' in place;

  // saved as it changes, never held back for a button
  const change = (next: IShopPrefs) => {
    setDraft(next);
    onApply(next);
  };
  const changeBudget = (text: string) => {
    setBudget(text);
    const value = Number(text);
    const next = text.trim() && value > 0 ? Math.min(Math.round(value), 9999999) : null;
    if (onBudget && next !== (savedBudget ?? null)) onBudget(next);
  };
  // the markets field shows the ones included; none picked = all of them
  const pickMarkets = (ids: string[]) =>
    change({ ...draft, excludedChainIds: ids.length ? chains.filter((c) => !ids.includes(c.id)).map((c) => c.id) : [] });

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-black/40" />
      <div className="fixed inset-0 flex items-end justify-center sm:items-stretch sm:justify-end">
        <DialogPanel className="flex max-h-[90dvh] w-full flex-col rounded-t-card bg-surface shadow-xl sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-card">
          <DialogTitle className="border-b border-line p-4 text-lg font-semibold">{t('sheetTitle')}</DialogTitle>
          <div className="flex-1 space-y-6 overflow-y-auto p-4">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{tl('title')}</h3>
              <PlaceButton place={place} onChange={(next) => change({ ...draft, place: next })} />
            </section>

            {nearby ? (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">{t('sheetDistance')}</h3>
                <div role="radiogroup" aria-label={t('sheetDistance')} className="flex flex-wrap gap-2">
                  {SHOP_MAX_KM_OPTIONS.map((km) => (
                    <button
                      key={km}
                      type="button"
                      role="radio"
                      aria-checked={(draft.maxKm ?? 3) === km}
                      onClick={() => change({ ...draft, maxKm: km })}
                      className={chip((draft.maxKm ?? 3) === km)}
                    >
                      {km} km
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{t('sheetMarkets')}</h3>
              <MultiSelect
                label={t('sheetMarkets')}
                allLabel={t('sheetAllMarkets')}
                options={chains.map((c) => ({ value: c.id, label: c.name }))}
                value={excluded.size ? chains.filter((c) => !excluded.has(c.id)).map((c) => c.id) : []}
                onChange={pickMarkets}
              />
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{t('sheetPreference')}</h3>
              <div role="radiogroup" aria-label={t('sheetPreference')} className="space-y-2">
                {PREFERENCES.map((p) => {
                  const on = (draft.preference ?? ShopPreferenceEnum.Balanced) === p.value;
                  return (
                    <button
                      key={p.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => change({ ...draft, preference: p.value })}
                      className={`block w-full rounded-card border p-3 text-left focus-visible:outline-2 focus-visible:outline-teal ${on ? 'border-teal bg-teal-soft/40' : 'border-line hover:bg-background'}`}
                    >
                      <span className="block text-sm font-semibold">{t(p.label)}</span>
                      <span className="block text-xs text-slate">{t(p.hint)}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {onBudget ? (
              <section className="space-y-1">
                <label className="block text-sm font-semibold" htmlFor="shop-budget">
                  {t('sheetBudget')}
                </label>
                <input
                  id="shop-budget"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={budget}
                  onChange={(e) => changeBudget(e.target.value)}
                  className="block w-full rounded-control border border-line bg-surface p-2 tabular-nums"
                />
                <p className="text-xs text-slate">{t('sheetBudgetHint')}</p>
              </section>
            ) : null}
          </div>
          <div className="border-t border-line p-4">
            <button type="button" onClick={onClose} className="w-full rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper">
              {t('sheetDone')}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};
