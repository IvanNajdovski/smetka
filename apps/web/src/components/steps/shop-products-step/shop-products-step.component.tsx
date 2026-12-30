'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ArrowRightIcon, ArrowUturnLeftIcon, CheckIcon, ChevronDownIcon, HeartIcon, PlusIcon } from '@heroicons/react/20/solid';
import { ShoppingCartIcon } from '@heroicons/react/24/outline';
import { groupByDepartment, MATCHED_OPEN_MAX } from '@smetka/api-client';
import type { ILandingDepartmentRef } from '@smetka/shared-types';

import { AccordionButton } from '@/components/buttons/accordion-button/accordion-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { BudgetNote } from '@/components/cards/shop-recommendation-card/shop-recommendation-card.helpers';
import { ShopOnlineOptionCard } from '@/components/cards/shop-online-option-card/shop-online-option-card.component';
import { ShopRecommendationCard } from '@/components/cards/shop-recommendation-card/shop-recommendation-card.component';
import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';
import { ShoppingListLine } from '@/components/cards/shopping-list-line/shopping-list-line.component';
import { ShopActionBar } from '@/components/layouts/shop-action-bar/shop-action-bar.component';
import { ShopProductSearch } from '@/components/lists/shop-product-search/shop-product-search.component';
import { ViewModeToggle } from '@/components/navigation/view-mode-toggle/view-mode-toggle.component';
import { ProductViewModeEnum } from '@/components/navigation/view-mode-toggle/view-mode-toggle.constants';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { Link } from '@/i18n/navigation';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';

import type { IShopProductsStepProps } from './shop-products-step.types';

const CHIP =
  'inline-flex max-w-64 items-center gap-1.5 rounded-chip border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal disabled:cursor-default';

// /shop's first step: what to buy. Signed in, the lists to shop from (any
// number; a product on two of them once, quantities added up); logged out,
// the favourites kept in this browser. Products can be added by search, show
// by department in folds or as one list, and all go with Clear (the picked
// lists too, unpicked but unchanged); one left out goes to "Left out" (its list keeps it) to put back. At the
// end, the trip we'd suggest, with Start shopping and Other options.
export const ShopProductsStep = ({
  session,
  shop,
  priceOf,
  products,
  isPriceLoading,
  favourites,
  onStart,
  onOptions,
  startLabel,
  isStartDisabled,
}: IShopProductsStepProps) => {
  const t = useTranslations('Shop');
  const locale = useLocale();
  const localName = useLocalName();
  const [isAdding, setIsAdding] = useState(false);
  const [isListsFailed, setIsListsFailed] = useState(false);
  // by department or as one list; the folds start open when there are few
  // products, and adding more later doesn't close them
  const [view, setView] = useState(ProductViewModeEnum.Categories);
  const [isShort] = useState(session.items.length <= MATCHED_OPEN_MAX);
  const [toggledGroups, setToggledGroups] = useState<string[]>([]);

  const isTrip = session.mode === 'trip';
  const newFavourites = favourites.filter((f) => !session.has(f.id));
  const actions = { setQty: session.setQty, toggleChecked: session.toggleChecked, remove: session.remove };

  const toggleSource = async (id: string) => {
    setIsListsFailed(false);
    setIsListsFailed(!(await session.toggleSource(id)));
  };

  const clear = async () => {
    setIsListsFailed(false);
    setIsListsFailed(!(await session.clear()));
  };

  const departmentName = (d: ILandingDepartmentRef) => localName({ mk: d.name, en: d.nameEn, sq: d.nameSq });
  const groups = groupByDepartment(session.items, products, priceOf, departmentName);
  const isGrouped = view === ProductViewModeEnum.Categories && groups.length > 1;
  const toggleGroup = (key: string) =>
    setToggledGroups((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));

  const renderItem = (item: IShoppingListItem) => (
    <li key={item.id}>
      <ShoppingListLine
        item={item}
        price={priceOf(item.id)}
        isPriceLoading={isPriceLoading}
        showUnavailable
        actions={actions}
      />
    </li>
  );

  const total = shop.tripSummary?.total;
  return (
    <div className="flex flex-col gap-4">
      {session.mode !== 'guest' ? (
        <section aria-labelledby="shop-from" className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 id="shop-from" className="text-sm font-semibold text-foreground">
              {t('shopFrom')}
            </h2>
            {isTrip ? (
              <ConfirmButton className="text-xs" onConfirm={() => void session.startOver()} confirmLabel={t('startOverConfirm')}>
                {t('startOver')}
              </ConfirmButton>
            ) : null}
          </div>
          {session.sources.length === 0 ? (
            <p className="text-sm text-slate">
              {t.rich('noLists', {
                link: (chunks) => (
                  <Link href="/lists" className="font-medium text-teal hover:underline">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          ) : (
            <ScrollRow label={t('shopFrom')} fadeClass="from-background">
              {session.sources.map((source) => (
                <li key={source.id} className="shrink-0">
                  <button
                    type="button"
                    aria-pressed={source.isPicked}
                    disabled={isTrip && (session.isBusy || session.isSaving)}
                    onClick={() => void toggleSource(source.id)}
                    className={`${CHIP} ${
                      source.isPicked ? 'border-teal bg-teal-soft text-teal' : 'border-line bg-surface text-ink-2 hover:border-teal hover:text-teal'
                    }`}
                  >
                    {source.isPicked ? <CheckIcon aria-hidden className="size-4 shrink-0" /> : null}
                    <span className="truncate">{source.name}</span>
                    <span className="shrink-0 text-xs opacity-70 tabular-nums">{source.count}</span>
                  </button>
                </li>
              ))}
            </ScrollRow>
          )}
          {isListsFailed ? (
            <p role="alert" className="text-sm text-danger">
              {t('listsFailed')}
            </p>
          ) : null}
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {isAdding ? null : (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-card border border-dashed border-teal bg-teal-soft/40 px-4 py-2.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
          >
            <PlusIcon aria-hidden className="size-5" />
            {t('addProducts')}
          </button>
        )}
        {session.mode === 'guest' && newFavourites.length > 0 ? (
          <button
            type="button"
            onClick={() => newFavourites.forEach(session.add)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-card border border-line bg-surface px-4 py-2.5 text-sm font-medium text-foreground hover:border-teal hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
          >
            <HeartIcon aria-hidden className="size-4 text-teal" />
            {t('addFavourites', { count: newFavourites.length })}
          </button>
        ) : null}
      </div>
      {isAdding ? (
        <div className="rounded-card border border-line bg-surface p-4">
          <ShopProductSearch
            title={t('addProducts')}
            onDone={() => setIsAdding(false)}
            has={session.has}
            onToggle={(product) => (session.has(product.id) ? session.remove(product.id) : session.add(product))}
          />
        </div>
      ) : null}

      {session.items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-line px-6 py-10 text-center">
          <ShoppingCartIcon aria-hidden className="size-10 text-slate" />
          <p className="font-medium text-foreground">{t('emptyTitle')}</p>
          <p className="max-w-sm text-sm text-slate">{t(session.mode === 'guest' ? 'emptyGuest' : 'emptySignedIn')}</p>
        </div>
      ) : (
        <section aria-labelledby="shop-items" className="rounded-card border border-line bg-surface">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2.5 sm:px-4">
            <h2 id="shop-items" className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
              {t('itemsTitle', { count: session.items.length })}
            </h2>
            <ConfirmButton
              className="shrink-0"
              disabled={session.isBusy}
              onConfirm={() => void clear()}
              confirmLabel={t('clearConfirm', { count: session.items.length })}
            >
              {t('clear')}
            </ConfirmButton>
            {groups.length > 1 ? <ViewModeToggle value={view} onChange={setView} className="ml-0" /> : null}
          </div>
          {isGrouped ? (
            <ul className="divide-y divide-line">
              {groups.map((group) => {
                const isOpen = isShort !== toggledGroups.includes(group.key);
                return (
                  <li key={group.key}>
                    <h3 className="flex px-3 py-1 sm:px-4">
                      <AccordionButton
                        label={`${group.department ? departmentName(group.department) : t('otherCategory')} (${group.items.length})`}
                        detail={group.total === undefined ? undefined : formatDenars(group.total, locale)}
                        isOpen={isOpen}
                        onToggle={() => toggleGroup(group.key)}
                      />
                    </h3>
                    {isOpen ? <ul className="divide-y divide-line border-t border-line">{group.items.map(renderItem)}</ul> : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul className="divide-y divide-line">{session.items.map(renderItem)}</ul>
          )}
        </section>
      )}

      {session.removed.length > 0 ? (
        <Disclosure as="section" className="rounded-card border border-line bg-surface">
          <DisclosureButton className="group flex w-full items-center gap-2 rounded-card px-3 py-2.5 text-left text-sm hover:bg-background focus-visible:outline-2 focus-visible:outline-teal sm:px-4">
            <span className="min-w-0 flex-1 font-medium text-ink-2">{t('leftOut', { count: session.removed.length })}</span>
            <ChevronDownIcon aria-hidden className="size-5 shrink-0 text-slate transition-transform group-data-open:rotate-180" />
          </DisclosureButton>
          <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line">
            {session.removed.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2 sm:px-4">
                <span className="min-w-0 flex-1 truncate text-sm text-slate line-through">
                  {localName({ mk: item.name, en: item.nameEn })}
                </span>
                <button
                  type="button"
                  onClick={() => session.restore(item.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-control px-2 py-1 text-xs font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
                >
                  <ArrowUturnLeftIcon aria-hidden className="size-3.5" />
                  {t('putBack')}
                </button>
              </li>
            ))}
          </DisclosurePanel>
        </Disclosure>
      ) : null}

      {session.items.length > 0 ? (
        <>
          <ShopRecommendationCard shop={shop} budget={session.budget} onOptions={onOptions} />
          <ShopOnlineOptionCard shop={shop} />
          <ShopActionBar
            summary={
              total !== undefined
                ? `${t('itemsTitle', { count: session.items.length })} · ${formatDenars(total, locale)}`
                : t('itemsTitle', { count: session.items.length })
            }
            detail={total !== undefined && session.budget ? <BudgetNote total={total} budget={session.budget} unpriced={shop.tripSummary?.missingIds.length ?? 0} /> : undefined}
            actionLabel={startLabel}
            onAction={onStart}
            isDisabled={isStartDisabled}
            icon={<ArrowRightIcon aria-hidden className="size-4" />}
          />
        </>
      ) : null}
    </div>
  );
};
