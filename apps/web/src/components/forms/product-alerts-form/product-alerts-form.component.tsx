'use client';

import { useState } from 'react';
import { ArrowTrendingDownIcon, MapPinIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useAlertStoresQuery, useUpdateProductAlertRuleMutation } from '@/api/queries/savings/savings.queries';
import { AlertSwitch } from '@/components/inputs/alert-switch/alert-switch.component';

import { useLocalTown } from './use-local-town';
import { availabilityMarkets, priceModeOf, toRuleInput } from './product-alerts-form.helpers';
import type { IProductAlertsFormProps, TPriceMode } from './product-alerts-form.types';

const SELECT_CLASS = 'mt-1 w-full rounded-control border border-line bg-surface p-2 text-sm text-foreground';

// a followed product's alerts: "newly listed" at a chain or chosen stores,
// and the price condition (standard rules, any drop, or a target), at one
// chain or store, compared daily or Monday to Monday
export const ProductAlertsForm = ({ goldProductId, rule, chains, onSaved, onCancel }: IProductAlertsFormProps) => {
  const t = useTranslations('Savings');
  const [isAvailability, setIsAvailability] = useState(!!rule?.availability);
  const [isPrices, setIsPrices] = useState(!rule?.availability?.only);
  const [market, setMarket] = useState(rule?.availability?.chain ?? '');
  const [isSpecific, setIsSpecific] = useState(!!rule?.availability?.stores.length);
  const [branches, setBranches] = useState<string[]>(rule?.availability?.stores ?? []);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<TPriceMode>(priceModeOf(rule));
  const [target, setTarget] = useState(rule?.target ? String(rule.target) : '');
  const [chain, setChain] = useState(rule?.chain ?? '');
  const [store, setStore] = useState(rule?.store ?? '');
  const [isWeekly, setIsWeekly] = useState(rule?.weekly ?? false);
  const locations = useAlertStoresQuery(market, isAvailability);
  const stores = useAlertStoresQuery(chain, isPrices && mode !== 'default');
  const save = useUpdateProductAlertRuleMutation(goldProductId);

  // Existing alerts must keep their saved scope even when opened from another city.
  const [chosenTown, setTown] = useState<string | undefined>(rule?.availability ? '' : undefined);
  const { settings } = useUserSettings();
  const savedTown = settings.data?.town;
  const favorites = settings.data?.favoriteChainIds ?? [];
  const detected = useLocalTown(isAvailability && chosenTown === undefined && !settings.isLoading && !savedTown);
  const localTown = settings.isLoading ? undefined : savedTown ?? detected;
  const locating = chosenTown === undefined && localTown === undefined;
  const town = chosenTown ?? localTown ?? '';
  const counts = new Map<string, number>();
  for (const c of chains) {
    for (const [name, count] of Object.entries(c.towns ?? {})) {
      counts.set(name, (counts.get(name) ?? 0) + count);
    }
  }
  const towns = [...counts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b, 'mk'));
  const markets = availabilityMarkets(chains, town, favorites);
  const totals = chains.find((c) => c.id === market)?.towns;
  const visible = locations.data
    ?.filter((s) => !town || s.town === town)
    .sort((a, b) => (totals?.[b.town ?? ''] ?? 0) - (totals?.[a.town ?? ''] ?? 0));
  const query = search.trim().toLowerCase();
  // An empty store list means nationwide. Never submit it while local stores load.
  const selected = isSpecific ? branches : town ? (visible?.map((s) => s.id) ?? []) : [];
  const isBranchesInvalid =
    isAvailability &&
    (!market || ((isSpecific || !!town) && (!selected.length || selected.some((id) => !visible?.some((s) => s.id === id)))));
  const isDisabled =
    (!isAvailability && !isPrices) || isBranchesInvalid || save.isPending || (isPrices && mode !== 'default' && !!chain && !stores.data);

  return (
    <form
      className="flex min-h-0 flex-1 flex-col text-sm [&_input]:accent-teal"
      onSubmit={(event) => {
        event.preventDefault();
        if (isDisabled) return;
        save.mutate(toRuleInput({ isAvailability, isPrices, market, branches: selected, mode, target, chain, store, isWeekly }, rule), {
          onSuccess: onSaved,
        });
      }}
    >
      {save.isError ? (
        <p role="alert" className="px-4 py-2 text-danger sm:px-6">
          {t('error')}
        </p>
      ) : null}
      <div className="grid shrink-0 gap-2 border-b border-line bg-surface px-4 pb-4 sm:grid-cols-2 sm:gap-4 sm:px-6">
        {[
          { label: t('available'), Icon: MapPinIcon, checked: isAvailability, change: setIsAvailability },
          { label: t('prices'), Icon: ArrowTrendingDownIcon, checked: isPrices, change: setIsPrices },
        ].map(({ label, Icon, checked, change }) => (
          <div
            key={label}
            className={`flex items-center gap-2 rounded-card border px-3 py-2.5 sm:py-3 ${checked ? 'border-teal/50 bg-teal-soft text-teal' : 'border-line text-slate'}`}
          >
            <Icon aria-hidden className="size-5 shrink-0" />
            <span className="flex-1 font-semibold">{label}</span>
            <AlertSwitch label={label} checked={checked} onChange={change} />
          </div>
        ))}
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:px-6 sm:py-5">
        <div className="grid grid-cols-1 gap-4">
          {!isAvailability && !isPrices ? (
            <p role="status" className="py-3 text-center text-slate">
              {t('chooseType')}
            </p>
          ) : null}
          {isAvailability ? (
            <fieldset className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4">
              <legend className="sr-only">{t('scope')}</legend>
              <h3 className="font-semibold">{t('scope')}</h3>
              <label className="text-xs font-medium text-slate">
                {t('alertTown')}
                <select
                  className={SELECT_CLASS}
                  value={locating ? '__pending' : town}
                  onChange={(e) => {
                    setTown(e.target.value);
                    setMarket('');
                    setBranches([]);
                    setSearch('');
                    setIsSpecific(false);
                  }}
                >
                  {locating ? (
                    <option disabled value="__pending">
                      {t('locatingTown')}
                    </option>
                  ) : null}
                  <option value="">{t('allTowns')}</option>
                  {localTown && !counts.has(localTown) ? <option value={localTown}>{localTown} (0)</option> : null}
                  {towns.map(([name, count]) => (
                    <option key={name} value={name}>
                      {name} ({count})
                    </option>
                  ))}
                </select>
              </label>
              {!markets.length ? <p>{t('none')}</p> : null}
              <label className="text-xs font-medium text-slate">
                {t('choose')}
                <select
                  className={SELECT_CLASS}
                  required
                  disabled={locating}
                  value={market}
                  onChange={(e) => {
                    setMarket(e.target.value);
                    setBranches([]);
                    setSearch('');
                    setTown(town);
                    setIsSpecific(false);
                  }}
                >
                  <option value="">{t('choose')}</option>
                  {markets.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.count})
                    </option>
                  ))}
                </select>
              </label>
              {market ? (
                <>
                  <div className="grid grid-cols-2 gap-1 rounded-card bg-background p-1" role="group" aria-label={t('scope')}>
                    {(['entire', 'specific'] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={isSpecific === (value === 'specific')}
                        className="rounded-control p-2 text-xs font-medium text-slate aria-pressed:bg-teal aria-pressed:text-paper"
                        onClick={() => setIsSpecific(value === 'specific')}
                      >
                        {value === 'entire' && town ? t('allLocal', { town }) : t(value)}
                      </button>
                    ))}
                  </div>
                  {locations.isError && (isSpecific || town) ? <p role="alert">{t('error')}</p> : null}
                  {visible && !visible.length && (isSpecific || town) ? <p>{t('none')}</p> : null}
                  {isSpecific ? (
                    <>
                      <input
                        type="search"
                        className="rounded-control border border-line bg-surface p-2"
                        aria-label={t('find')}
                        placeholder={t('find')}
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                        }}
                      />
                      <div className="max-h-40 overflow-y-auto">
                        {visible
                          ?.filter((s) => s.name.toLowerCase().includes(query))
                          .map((s) => (
                            <label
                              key={s.id}
                              className="flex cursor-pointer items-center gap-2 rounded-control p-2 has-checked:bg-teal-soft"
                            >
                              <input
                                type="checkbox"
                                checked={branches.includes(s.id)}
                                onChange={(e) => {
                                  setBranches(e.target.checked ? [...branches, s.id] : branches.filter((b) => b !== s.id));
                                }}
                              />
                              {s.name}
                            </label>
                          ))}
                      </div>
                      <span className="text-xs text-teal">{t('selected', { count: branches.length })}</span>
                    </>
                  ) : null}
                </>
              ) : null}
              <p className="text-xs leading-relaxed text-slate">{t('feed')}</p>
            </fieldset>
          ) : null}
          {isPrices ? (
            <fieldset className="min-w-0 space-y-3 rounded-card border border-line bg-surface p-4">
              <legend className="sr-only">{t('priceCondition')}</legend>
              <h3 className="font-semibold">{t('priceCondition')}</h3>
              <label className="block text-xs font-medium text-slate">
                {t('trigger')}
                <select className={SELECT_CLASS} value={mode} onChange={(e) => setMode(e.target.value as TPriceMode)}>
                  <option value="default">{t('default')}</option>
                  <option value="drop">{t('drop')}</option>
                  <option value="target">{t('target')}</option>
                </select>
              </label>
              {mode === 'target' ? (
                <label className="block text-xs font-medium">
                  {t('targetAmount')}
                  <input
                    className="mt-1 w-full rounded-control border border-line bg-surface p-2 text-sm"
                    required
                    type="number"
                    min="1"
                    max="10000000"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  />
                </label>
              ) : null}
              {mode !== 'default' ? (
                <>
                  <label className="block text-xs font-medium">
                    {t('choose')}
                    <select
                      className={SELECT_CLASS}
                      value={chain}
                      onChange={(e) => {
                        setChain(e.target.value);
                        setStore('');
                      }}
                    >
                      <option value="">{t('all')}</option>
                      {chains.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {chain && stores.isError ? <p role="alert">{t('error')}</p> : null}
                  {chain && stores.data ? (
                    <label className="block text-xs font-medium">
                      {t('branches')}
                      <select className={SELECT_CLASS} value={store} onChange={(e) => setStore(e.target.value)}>
                        <option value="">{t('branches')}</option>
                        {stores.data.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <label className="block text-xs font-medium">
                    {t('period')}
                    <select
                      className={SELECT_CLASS}
                      value={isWeekly ? 'weekly' : 'daily'}
                      onChange={(e) => setIsWeekly(e.target.value === 'weekly')}
                    >
                      <option value="daily">{t('daily')}</option>
                      <option value="weekly">{t('weekly')}</option>
                    </select>
                  </label>
                </>
              ) : null}
            </fieldset>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-3 border-t border-line bg-surface px-4 py-3 sm:px-6">
        <button type="button" className="rounded-control px-3 py-2 text-slate hover:bg-background" onClick={onCancel}>
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={isDisabled}
          className="rounded-control bg-teal px-6 py-2 font-medium text-paper disabled:opacity-50"
        >
          {t('save')}
        </button>
      </div>
    </form>
  );
};
