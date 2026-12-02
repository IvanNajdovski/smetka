'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { CheckIcon, ChevronDownIcon, PlusIcon } from '@heroicons/react/20/solid';
import { ClipboardDocumentListIcon } from '@heroicons/react/24/outline';
import { Skeleton } from '@smetka/ui';

import { Link } from '@/i18n/navigation';
import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { ShoppingListLine } from '@/components/cards/shopping-list-line/shopping-list-line.component';
import { ShopPlanPanel } from '@/components/layouts/shop-plan-panel/shop-plan-panel.component';
import { ShopProductSearch } from '@/components/lists/shop-product-search/shop-product-search.component';

// The shopping list (/list): what's on it, by department in accordions,
// with today's lowest price and how many, ticked off in the store (ticked
// lines sink within their group and grey out), then where to buy what's
// left. Kept in the browser; no account.
export const ShoppingList = () => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const localName = useLocalName();
  const { items, isHydrated, clearChecked, rememberDepartments } = useShoppingList();
  const [isAdding, setIsAdding] = useState(false);

  const prices = useListProductsQuery(items.map((i) => i.id));
  const priceOf = useMemo(
    () => new Map((prices.data?.items ?? []).map((p) => [p.goldProductId, p.price])),
    [prices.data],
  );

  // each line's department, kept on the list so the groups show at once next time
  useEffect(() => {
    if (prices.data) {
      rememberDepartments(
        new Map(prices.data.items.flatMap((p) => (p.department ? [[p.goldProductId, p.department] as const] : []))),
      );
    }
  }, [prices.data, rememberDepartments]);

  // departments by name in the page's language, "Other" (none known) last;
  // in each, to buy first (in the order added), ticked ones after
  const groups = useMemo(() => {
    const byKey = new Map<string, { key: string; name: string; items: typeof items }>();
    for (const item of items) {
      const key = item.department?.id ?? 'other';
      const name = item.department
        ? localName({ mk: item.department.name, en: item.department.nameEn, sq: item.department.nameSq })
        : t('otherGroup');
      const group = byKey.get(key) ?? { key, name, items: [] };
      group.items.push(item);
      byKey.set(key, group);
    }
    for (const group of byKey.values()) {
      group.items.sort((a, b) => Number(a.checked) - Number(b.checked) || a.addedAt - b.addedAt);
    }
    return [...byKey.values()].sort(
      (a, b) => Number(a.key === 'other') - Number(b.key === 'other') || a.name.localeCompare(b.name, locale),
    );
  }, [items, localName, locale, t]);
  const left = items.filter((i) => !i.checked);
  const checkedCount = items.length - left.length;
  const planItems = left.map((i) => ({ id: i.id, qty: i.qty }));
  const estimate = left.reduce((sum, i) => sum + (priceOf.get(i.id) ?? 0) * i.qty, 0);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('title')}</h1>
          <p className="mt-1 text-sm text-slate">{t('intro')}</p>
        </div>
      </div>

      {!isHydrated ? (
        <div className="mt-6 flex flex-col gap-2">
          <Skeleton className="h-16 rounded-card" />
          <Skeleton className="h-16 rounded-card" />
        </div>
      ) : items.length === 0 && !isAdding ? (
        // empty: how it works, and where to start
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-6 py-12 text-center">
          <ClipboardDocumentListIcon aria-hidden className="size-10 text-slate" />
          <p className="font-medium text-foreground">{t('emptyTitle')}</p>
          <p className="max-w-sm text-sm text-slate">{t('emptyHint')}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setIsAdding(true)}
              className="inline-flex items-center gap-1.5 rounded-control bg-teal px-4 py-2 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              <PlusIcon aria-hidden className="size-4" />
              {t('addProducts')}
            </button>
            <Link
              href="/products"
              className="inline-flex items-center rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
            >
              {t('browseProducts')}
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-3">
            {isAdding ? (
              <div className="rounded-card border border-line bg-surface p-4">
                <ShopProductSearch onDone={() => setIsAdding(false)} />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAdding(true)}
                className="flex w-full items-center justify-center gap-2 rounded-card border border-dashed border-teal bg-teal-soft/40 px-4 py-3 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
              >
                <PlusIcon aria-hidden className="size-5" />
                {t('addProducts')}
              </button>
            )}

            {/* by department, each an accordion (open at first) */}
            {groups.map((group) => {
              const groupLeft = group.items.filter((i) => !i.checked).length;
              return (
                <Disclosure key={group.key} as="section" defaultOpen className="rounded-card border border-line bg-surface">
                  <DisclosureButton className="group flex w-full items-center gap-2 rounded-card px-3 py-2.5 text-left hover:bg-background focus-visible:outline-2 focus-visible:outline-teal">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{group.name}</span>
                    {groupLeft === 0 ? (
                      <CheckIcon aria-label={t('groupDone')} className="size-4 text-teal" />
                    ) : (
                      <span className="text-xs text-slate tabular-nums">
                        {groupLeft === group.items.length
                          ? group.items.length
                          : t('groupLeft', { left: String(groupLeft), total: String(group.items.length) })}
                      </span>
                    )}
                    <ChevronDownIcon aria-hidden className="size-5 shrink-0 text-slate transition-transform group-data-open:rotate-180" />
                  </DisclosureButton>
                  <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <ShoppingListLine item={item} price={priceOf.get(item.id)} isPriceLoading={prices.isLoading} />
                      </li>
                    ))}
                  </DisclosurePanel>
                </Disclosure>
              );
            })}

            {items.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-slate">
                  {t('leftCount', { count: left.length })}
                  {estimate > 0 ? ` · ${t('estimate', { amount: formatDenars(estimate, locale) })}` : ''}
                </span>
                {checkedCount > 0 ? (
                  <button
                    type="button"
                    onClick={clearChecked}
                    className="rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
                  >
                    {t('clearTicked', { count: checkedCount })}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {left.length > 0 ? (
            <div className="lg:sticky lg:top-4">
              <ShopPlanPanel items={planItems} />
            </div>
          ) : items.length > 0 ? (
            <p className="rounded-card border border-line bg-background px-4 py-6 text-center text-sm text-slate">{t('allTicked')}</p>
          ) : null}
        </div>
      )}
    </section>
  );
};
