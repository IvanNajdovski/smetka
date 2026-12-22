'use client';

import { useState } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { MapPinIcon } from '@heroicons/react/20/solid';
import { ViewfinderCircleIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { ShopPreferenceEnum, type IShopPrefs } from '@smetka/shared-types';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import { GEOLOCATION_OPTIONS, SHOP_MAX_KM_OPTIONS } from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { roundCoordinate } from '@/components/layouts/shop-plan-panel/shop-plan-panel.helpers';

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
// section 3): location, distance, markets, shopping preference and the
// list's budget. Edits stay a draft: Apply saves and refreshes, closing
// throws them away. A side panel on desktop, a bottom sheet on a phone.
// "Drop a pin" leaves the sheet for the map (the pin is saved from there).
export const ShopPrefsSheet = ({ prefs, onApply, onPin, onClose }: IShopPrefsSheetProps) => {
  const t = useTranslations('ShopPrefs');
  const { lists, currentListId, isSaved, renameList } = useShoppingList();
  const list = isSaved ? lists.find((l) => l.id === currentListId) : undefined;
  const [draft, setDraft] = useState<IShopPrefs>(prefs);
  const [budget, setBudget] = useState<string>(list?.budget ? String(list.budget) : '');
  const [locating, setLocating] = useState<'idle' | 'locating' | 'unavailable'>('idle');
  const towns = useShopTownsQuery(true);
  const directory = useChainDirectoryQuery();
  const chains = (directory.data?.chains ?? []).map((c) => c.chain);
  const excluded = new Set(draft.excludedChainIds ?? []);
  const place = draft.place;
  const nearby = !!place && 'lat' in place;

  const locate = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return setLocating('unavailable');
    setLocating('locating');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating('idle');
        setDraft((d) => ({
          ...d,
          place: { lat: roundCoordinate(p.coords.latitude), lng: roundCoordinate(p.coords.longitude), label: 'gps' },
        }));
      },
      () => setLocating('unavailable'),
      GEOLOCATION_OPTIONS,
    );
  };
  const toggleChain = (id: string) => {
    const next = new Set(excluded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    // at least one market stays in
    if (chains.length > 0 && next.size >= chains.length) return;
    setDraft((d) => ({ ...d, excludedChainIds: [...next] }));
  };
  const apply = () => {
    const value = Number(budget);
    const nextBudget = budget.trim() && value > 0 ? Math.round(value) : null;
    if (list && nextBudget !== (list.budget ?? null)) renameList(list.name, { budget: nextBudget });
    onApply(draft);
    onClose();
  };

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-black/40" />
      <div className="fixed inset-0 flex items-end justify-center sm:items-stretch sm:justify-end">
        <DialogPanel className="flex max-h-[90dvh] w-full flex-col rounded-t-card bg-surface shadow-xl sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-card">
          <DialogTitle className="border-b border-line p-4 text-lg font-semibold">{t('sheetTitle')}</DialogTitle>
          <div className="flex-1 space-y-6 overflow-y-auto p-4">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{t('sheetPlace')}</h3>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={locate} className={chip(place !== undefined && 'lat' in place && place.label === 'gps')}>
                  <ViewfinderCircleIcon aria-hidden className="mr-1 inline size-4" />
                  {locating === 'locating' ? t('sheetLocating') : t('sheetMyLocation')}
                </button>
                <button type="button" onClick={onPin} className={chip(nearby && place.label !== 'gps')}>
                  <MapPinIcon aria-hidden className="mr-1 inline size-4" />
                  {t('sheetPin')}
                </button>
              </div>
              {locating === 'unavailable' ? <p className="text-sm text-amber">{t('sheetNoLocation')}</p> : null}
              <label className="block text-sm text-slate">
                {t('sheetTown')}
                <select
                  className="mt-1 block w-full rounded-control border border-line bg-surface p-2 text-foreground"
                  value={place && 'town' in place ? place.town : ''}
                  onChange={(e) => e.target.value && setDraft((d) => ({ ...d, place: { town: e.target.value } }))}
                >
                  <option value="">{t('sheetTownPick')}</option>
                  {(towns.data ?? []).map((town) => (
                    <option key={town.town} value={town.town}>
                      {town.town}
                    </option>
                  ))}
                </select>
              </label>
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
                      onClick={() => setDraft((d) => ({ ...d, maxKm: km }))}
                      className={chip((draft.maxKm ?? 3) === km)}
                    >
                      {km} km
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">{t('sheetMarkets')}</h3>
                {excluded.size > 0 ? (
                  <button type="button" onClick={() => setDraft((d) => ({ ...d, excludedChainIds: [] }))} className="text-sm font-medium text-teal">
                    {t('sheetAllMarkets')}
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {chains.map((chain) => (
                  <button
                    key={chain.id}
                    type="button"
                    aria-pressed={!excluded.has(chain.id)}
                    onClick={() => toggleChain(chain.id)}
                    className={chip(!excluded.has(chain.id))}
                  >
                    {excluded.has(chain.id) ? '' : '✓ '}
                    {chain.name}
                  </button>
                ))}
              </div>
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
                      onClick={() => setDraft((d) => ({ ...d, preference: p.value }))}
                      className={`block w-full rounded-card border p-3 text-left focus-visible:outline-2 focus-visible:outline-teal ${on ? 'border-teal bg-teal-soft/40' : 'border-line hover:bg-background'}`}
                    >
                      <span className="block text-sm font-semibold">{t(p.label)}</span>
                      <span className="block text-xs text-slate">{t(p.hint)}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {list ? (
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
                  onChange={(e) => setBudget(e.target.value)}
                  className="block w-40 rounded-control border border-line bg-surface p-2"
                />
                <p className="text-xs text-slate">{t('sheetBudgetHint')}</p>
              </section>
            ) : null}
          </div>
          <div className="flex gap-2 border-t border-line p-4">
            <button type="button" onClick={onClose} className="flex-1 rounded-control border border-line px-4 py-2.5 text-sm font-medium">
              {t('sheetCancel')}
            </button>
            <button type="button" onClick={apply} className="flex-1 rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper">
              {t('sheetApply')}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};
