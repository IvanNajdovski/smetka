'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { DocumentDuplicateIcon, LinkSlashIcon } from '@heroicons/react/20/solid';
import { withByWeight } from '@smetka/api-client';
import { FormBanner, Skeleton } from '@smetka/ui';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { authHref } from '@/utils/helpers/return-to.helpers';
import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { useSharedShoppingListQuery } from '@/api/queries/shopping-lists/shopping-lists.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { localizeListName, parseShoppingList } from '@/context/shopping-list/ShoppingList.context.helpers';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useShopPlan } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import { estimatePrices } from '@/api/services/shop/list-prices';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { AnalyticsServices } from '@/utils/services/analytics.services';

import { ShoppingListLine } from '@/components/cards/shopping-list-line/shopping-list-line.component';
import { ShopPlanHeader } from '@/components/layouts/shop-plan-header/shop-plan-header.component';
import { ShopPlanPanel } from '@/components/layouts/shop-plan-panel/shop-plan-panel.component';

import type { ISharedListProps } from './shared-list.types';

// /list/shared/<token>: a list someone shared, read only, for anyone (no
// account): its name, lines by department with today's prices, and the same
// "Where to buy" store tabs and trip as /list, from where the viewer is.
// Nothing about the owner. Signed in, "Copy to my lists" saves an own copy
// (ticks cleared) and opens it.
export const SharedList = ({ token }: ISharedListProps) => {
  const t = useTranslations('ShoppingList');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const localName = useLocalName();
  const { isAuthenticated } = useAuth();
  const { isSaved, importList } = useShoppingList();
  const shared = useSharedShoppingListQuery(token);
  const [isCopying, setIsCopying] = useState(false);
  const [isCopyFailed, setIsCopyFailed] = useState(false);

  // the owner's ticks don't matter here: every line is to buy
  const lines = useMemo(
    () => parseShoppingList(JSON.stringify(shared.data?.items ?? [])).map((i) => ({ ...i, checked: false })),
    [shared.data],
  );
  const prices = useListProductsQuery(lines.map((i) => i.id));
  const items = useMemo(() => withByWeight(lines, prices.data?.items), [lines, prices.data]);
  const shop = useShopPlan(
    items.map((i) => ({ id: i.id, qty: i.qty })),
    items.length > 0,
  );
  const trip = shop.tripSummary;
  const missingIds = new Set(trip?.missingIds ?? []);
  const lowestOf = useMemo(
    () => new Map((prices.data?.items ?? []).map((p) => [p.goldProductId, p.price])),
    [prices.data],
  );
  // departments as on /list, "Other" last, then the order added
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
    for (const group of byKey.values()) group.items.sort((a, b) => a.addedAt - b.addedAt);
    return [...byKey.values()].sort(
      (a, b) => Number(a.key === 'other') - Number(b.key === 'other') || a.name.localeCompare(b.name, locale),
    );
  }, [items, localName, locale, t]);
  // a default name ("Shopping list 2") in the page's language, like the owner sees it
  const name = shared.data ? localizeListName(shared.data.name, t('defaultListName'), (number) => t('newListName', { number })) : '';
  const priceOf = (id: string) => (trip && id in trip.prices ? trip.prices[id] : lowestOf.get(id));
  const lowestEstimate = estimatePrices(items, lowestOf);
  const priced = trip ? items.filter(item => typeof trip.prices[item.id] === 'number').length : lowestEstimate.priced;
  const estimate = trip ? trip.total : lowestEstimate.subtotal;

  const copy = async () => {
    if (!shared.data) return;
    setIsCopying(true);
    setIsCopyFailed(false);
    try {
      const id = await importList(name, items);
      router.push(`/list/${id}`);
    } catch {
      setIsCopyFailed(true);
      setIsCopying(false);
    }
  };

  // once per link opened (the token itself never goes to Umami)
  const hasList = !!shared.data;
  useEffect(() => {
    if (hasList) AnalyticsServices.track(AnalyticsEventEnum.SharedListOpen);
  }, [hasList, token]);

  if (shared.isLoading) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
        <Skeleton className="h-9 w-64 rounded-card" />
        <Skeleton className="mt-6 h-96 rounded-card" />
      </section>
    );
  }

  if (!shared.data) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-6 py-12 text-center">
          <LinkSlashIcon aria-hidden className="size-10 text-slate" />
          <p className="font-medium text-foreground">{t('sharedGone')}</p>
          <p className="max-w-sm text-sm text-slate">{t('sharedGoneHint')}</p>
          <Link href="/products" className="text-sm font-medium text-teal hover:underline">
            {t('browseProducts')}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
      <p className="text-sm font-medium text-slate">{t('sharedLabel')}</p>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight break-words sm:text-3xl">{name}</h1>
        {isAuthenticated ? (
          <button
            type="button"
            disabled={!isSaved || isCopying || items.length === 0}
            onClick={() => void copy()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-control bg-teal px-4 py-2 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            <DocumentDuplicateIcon aria-hidden className="size-4" />
            {t('sharedCopy')}
          </button>
        ) : (
          <Link
            href={authHref('/login', pathname)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
          >
            {t('sharedSignIn')}
          </Link>
        )}
      </div>
      {isCopyFailed ? (
        <div className="mt-4">
          <FormBanner tone="error">{t('sharedCopyFailed')}</FormBanner>
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-8 rounded-card border border-dashed border-line px-6 py-12 text-center text-sm text-slate">{t('sharedEmpty')}</p>
      ) : (
        <>
          <div className="mt-6">
            <ShopPlanHeader shop={shop} />
          </div>
          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
            <div className="flex flex-col gap-3">
              <div className="flex items-end justify-between gap-3 rounded-card border border-line bg-surface p-4">
                <div className="min-w-0">
                  <p className="text-xs text-slate">
                    {trip ? (trip.storeName ? t('estimateAt', { store: trip.storeName }) : t('estimateTrip')) : t('estimateLabel')}
                  </p>
                  <p className="mt-0.5 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                    {estimate > 0 ? formatDenars(estimate, locale) : '—'}
                  </p>
                  {!trip && prices.isError ? <p className="text-xs text-danger">{t('pricesUnavailable')}</p> :
                    priced < items.length && (trip || prices.isSuccess) ? (
                      <p className="text-xs text-slate">{t('partialPrices', { priced, total: items.length })}</p>
                    ) : null}
                </div>
                <p className="shrink-0 text-sm text-ink-2">{t('leftCount', { count: items.length })}</p>
              </div>
              {groups.map((group) => (
                <section key={group.key} aria-label={group.name} className="rounded-card border border-line bg-surface">
                  <h2 className="flex items-center justify-between gap-2 px-3 py-3 text-sm font-semibold text-foreground sm:px-4">
                    <span className="truncate">{group.name}</span>
                    <span className="text-xs font-normal text-slate tabular-nums">{group.items.length}</span>
                  </h2>
                  <ul className="divide-y divide-line border-t border-line">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <ShoppingListLine
                          item={item}
                          price={priceOf(item.id)}
                          isStorePrice={Boolean(trip && item.id in trip.prices)}
                          isPriceLoading={prices.isLoading}
                          missingAt={missingIds.has(item.id) ? (trip?.storeName ?? '') : undefined}
                          isReadOnly
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <div className="lg:sticky lg:top-4">
              <ShopPlanPanel shop={shop} />
            </div>
          </div>
        </>
      )}
    </section>
  );
};
