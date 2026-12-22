'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { BookmarkIcon, CheckIcon, ChevronDownIcon, NoSymbolIcon } from '@heroicons/react/20/solid';
import { ShoppingCartIcon } from '@heroicons/react/24/outline';

import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { BudgetNote } from '@/components/cards/shop-recommendation-card/shop-recommendation-card.helpers';
import { ShoppingListLine } from '@/components/cards/shopping-list-line/shopping-list-line.component';
import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { useOnline } from '@/hooks/use-online/use-online.hook';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { groupByStop } from './shop-trip-step.helpers';
import type { IShopTripStepProps } from './shop-trip-step.types';

// /shop's third step, in the store: the products by chain (one section per
// stop of the picked trip, with its store and subtotal; what no stop has
// last), ticked off as they go in the basket (a ticked one sinks and greys).
// Finish: signed in, what was bought is ticked on the lists it came from.
export const ShopTripStep = ({ session, shop, priceOf, isPriceLoading, onFinished, onSaveAsList }: IShopTripStepProps) => {
  const t = useTranslations('Shop');
  const tl = useTranslations('ShoppingList');
  const locale = useLocale();
  const isOnline = useOnline();
  const [failed, setFailed] = useState(false);

  const trip = shop.tripSummary;
  const groups = useMemo(() => groupByStop(session.items, trip), [session.items, trip]);
  const done = session.items.filter((i) => i.checked).length;
  const total = trip?.total;
  const actions = { setQty: session.setQty, toggleChecked: session.toggleChecked, remove: session.remove };
  const lineTotal = (id: string, qty: number) => {
    const price = trip && id in trip.prices ? trip.prices[id] : priceOf(id);
    return price === undefined ? 0 : price * qty;
  };
  // signed in, Finish writes to the account: it waits for the connection
  const isOffline = session.mode === 'trip' && !isOnline;
  const spent = session.items.filter((i) => i.checked).reduce((sum, i) => sum + lineTotal(i.id, i.qty), 0);

  const finish = async () => {
    setFailed(false);
    if (await session.finish()) onFinished();
    else setFailed(true);
  };

  if (session.items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-line px-6 py-10 text-center">
        <ShoppingCartIcon aria-hidden className="size-10 text-slate" />
        <p className="font-medium text-foreground">{t('emptyTitle')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-card border border-line bg-surface p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate">{trip ? t('tripTotal') : tl('estimateLabel')}</p>
            <p className="mt-0.5 text-2xl font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums">
              {total !== undefined ? formatDenars(total, locale) : '—'}
            </p>
            {spent > 0 ? <p className="text-xs text-slate">{t('inBasket', { amount: formatDenars(spent, locale) })}</p> : null}
          </div>
          {total !== undefined ? <BudgetNote total={total} budget={session.budget} /> : null}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-background"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={session.items.length}
            aria-valuenow={done}
            aria-label={tl('progressDone', { done, total: session.items.length })}
          >
            <div className="h-full rounded-full bg-teal transition-[width] duration-300" style={{ width: `${(done / session.items.length) * 100}%` }} />
          </div>
          <span className="shrink-0 text-xs text-slate tabular-nums">{tl('progressDone', { done, total: session.items.length })}</span>
        </div>
      </div>

      {groups.map((group) => {
        const left = group.items.filter((i) => !i.checked).length;
        return (
          <Disclosure key={group.key} as="section" defaultOpen className="rounded-card border border-line bg-surface">
            <DisclosureButton className="group flex w-full items-center gap-3 rounded-card px-3 py-3 text-left hover:bg-background focus-visible:outline-2 focus-visible:outline-teal sm:px-4">
              {group.chain ? (
                <ChainMark logoUrl={group.chain.logoUrl} logoOnDark={group.chain.logoOnDark} name={group.chain.name} size="sm" />
              ) : group.key === 'elsewhere' ? (
                <NoSymbolIcon aria-hidden className="size-5 shrink-0 text-amber" />
              ) : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-foreground">
                  {group.chain ? tl('buyAt', { store: group.chain.name }) : group.key === 'elsewhere' ? tl('notAtStops') : t('allProducts')}
                </span>
                {group.chain?.storeName && group.chain.storeName !== group.chain.name ? (
                  <span className="block truncate text-xs text-slate">{group.chain.storeName}</span>
                ) : null}
              </span>
              {group.chain ? (
                <span className="text-sm font-semibold whitespace-nowrap text-foreground tabular-nums">
                  {formatDenars(group.chain.subtotal, locale)}
                </span>
              ) : null}
              {left === 0 ? (
                <CheckIcon aria-label={tl('groupDone')} className="size-4 text-teal" />
              ) : (
                <span className="text-xs text-slate tabular-nums">
                  {left === group.items.length ? group.items.length : tl('groupLeft', { left: String(left), total: String(group.items.length) })}
                </span>
              )}
              <ChevronDownIcon aria-hidden className="size-5 shrink-0 text-slate transition-transform group-data-open:rotate-180" />
            </DisclosureButton>
            <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line">
              {group.items.map((item) => (
                <li key={item.id}>
                  <ShoppingListLine
                    item={item}
                    price={trip && item.id in trip.prices ? trip.prices[item.id] : priceOf(item.id)}
                    isStorePrice={Boolean(trip && item.id in trip.prices)}
                    isPriceLoading={isPriceLoading}
                    showUnavailable
                    actions={actions}
                  />
                </li>
              ))}
            </DisclosurePanel>
          </Disclosure>
        );
      })}

      <div className="mt-2 flex flex-col gap-2">
        {failed ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-control bg-danger-soft px-3 py-2 text-sm text-foreground">
            <span className="min-w-0 flex-1">{t(session.mode === 'trip' ? 'finishFailedTrip' : 'finishFailed')}</span>
            {session.mode === 'trip' ? (
              <ConfirmButton className="text-xs" onConfirm={() => void session.discard().then(onFinished)} confirmLabel={t('endAnywayConfirm')}>
                {t('endAnyway')}
              </ConfirmButton>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onSaveAsList ? (
            <button
              type="button"
              onClick={onSaveAsList}
              className="inline-flex items-center gap-1.5 rounded-control border border-line px-4 py-2.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
            >
              <BookmarkIcon aria-hidden className="size-4" />
              {t('saveAsList')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void finish()}
            disabled={session.isBusy || session.isSaving || isOffline || done === 0}
            className="inline-flex items-center gap-1.5 rounded-control bg-teal px-5 py-2.5 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            <CheckIcon aria-hidden className="size-4" />
            {session.isSaving ? tl('saving') : t('finish')}
          </button>
        </div>
        <p className="text-right text-xs text-slate">
          {isOffline ? t('finishOffline') : t(session.mode === 'trip' ? 'finishHintTrip' : 'finishHint')}
        </p>
      </div>
    </div>
  );
};
