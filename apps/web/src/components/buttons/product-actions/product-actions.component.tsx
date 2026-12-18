'use client';

import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { BellIcon, BellSlashIcon, HeartIcon, EllipsisHorizontalIcon } from '@heroicons/react/24/outline';
import {
  ShoppingCartIcon,
  CheckIcon,
  BellIcon as ActiveBellIcon,
  HeartIcon as SavedIcon,
} from '@heroicons/react/24/solid';
import { useTranslations } from 'next-intl';
import {
  useSetNotifyMutation,
  useToggleFollowMutation,
  useWatchlistIdsQuery,
  useWatchlistQuietQuery,
} from '@/api/queries/watchlist/watchlist.queries';
import { ProductAlertsButton } from '@/components/buttons/product-alerts-button/product-alerts-button.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useAuth } from '@/context/auth/useAuth.hook';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { ACCOUNTS_ENABLED } from '@/utils/constants/features.constants';
import type { IProductActionsProps } from './product-actions.types';

export const ProductActions = ({ goldProductId, name, details, from }: IProductActionsProps) => {
  const auth = useAuth();
  const signedIn = ACCOUNTS_ENABLED && auth.isAuthenticated;
  const t = useTranslations('ProductActions');
  const { has, toggle, isSaved, isHydrated } = useShoppingList();
  const ready = auth.isHydrated && isHydrated && (auth.accessToken ? signedIn && isSaved : !isSaved);
  const onList = ready && has(goldProductId);
  const listLabel = t(onList ? 'listRemove' : 'listAdd');
  const toggleList = () => {
    if (from && !onList) AnalyticsServices.track(AnalyticsEventEnum.AddToList, { from });
    toggle({ id: goldProductId, name: details?.name ?? name, nameEn: details?.nameEn, imageUrl: details?.imageUrl });
  };
  const ids = useWatchlistIdsQuery(signedIn);
  const saved = signedIn && !!ids.data?.includes(goldProductId);
  const quiet = useWatchlistQuietQuery(saved);
  const follow = useToggleFollowMutation();
  const notify = useSetNotifyMutation();
  const enabled =
    saved &&
    (follow.isPending && follow.variables.follow
      ? follow.variables.notify === true
      : !!quiet.data && !quiet.data.includes(goldProductId));
  const status = [t('actions', { name }), saved && t('favourite'), onList && t('onList'), enabled && t('alertsOn')]
    .filter(Boolean)
    .join(' · ');
  const busy = follow.isPending || notify.isPending;
  const Heart = saved ? SavedIcon : HeartIcon;
  const Bell = enabled ? BellIcon : BellSlashIcon;
  const label = t(saved ? 'remove' : 'add');
  const bellLabel = t(!saved ? 'both' : enabled ? 'disable' : 'enable');
  const badge = 'pointer-events-none absolute grid size-4 place-items-center rounded-full bg-surface text-teal';
  const actions = (
    <>
      <button
        type="button"
        aria-pressed={onList}
        disabled={!ready}
        onClick={toggleList}
        className="flex min-h-10 w-full items-center gap-2 rounded-control p-2 hover:bg-teal-soft disabled:opacity-50"
      >
        <ShoppingCartIcon aria-hidden className="size-5 shrink-0 text-teal" />
        {listLabel}
      </button>
      {signedIn && (
        <>
          <button
            type="button"
            disabled={busy || !ids.data}
            aria-label={label + ' · ' + name}
            title={label}
            aria-pressed={saved}
            className={`flex min-h-10 items-center gap-2 rounded-control p-2 hover:bg-teal-soft disabled:opacity-50 ${saved ? 'text-teal' : 'text-foreground'} w-full justify-start`}
            onClick={() => follow.mutate({ goldProductId, follow: !saved, notify: false })}
          >
            <Heart aria-hidden className="size-5 shrink-0" />
            {label}
          </button>
          <button
            type="button"
            disabled={busy || !ids.data || (saved && !quiet.data)}
            aria-label={bellLabel + ' · ' + name}
            title={bellLabel}
            aria-pressed={enabled}
            className={`flex min-h-10 items-center gap-2 rounded-control p-2 hover:bg-teal-soft disabled:opacity-50 ${enabled ? 'text-teal' : 'text-foreground'} w-full justify-start`}
            onClick={() =>
              saved
                ? notify.mutate({ goldProductId, notify: !enabled })
                : follow.mutate({ goldProductId, follow: true, notify: true })
            }
          >
            <Bell aria-hidden className="size-5 shrink-0" />
            {bellLabel}
          </button>
          {enabled && !busy && <ProductAlertsButton goldProductId={goldProductId} name={name} />}
          {(follow.isError || notify.isError || ids.isError || (saved && quiet.isError)) && (
            <p role="alert" className="text-xs text-danger">
              {t('error')}
            </p>
          )}
        </>
      )}
    </>
  );
  return (
    <Popover className="shrink-0">
      <PopoverButton
        type="button"
        aria-label={status}
        title={status}
        className="relative flex size-10 items-center justify-center rounded-full border border-line bg-surface text-foreground shadow-sm hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
      >
        <EllipsisHorizontalIcon aria-hidden className="size-5" />
        {onList && (
          <span aria-hidden className={badge + ' -left-0.5 -top-0.5'}>
            <CheckIcon className="size-3.5" stroke="currentColor" strokeWidth={1.5} />
          </span>
        )}
        {saved && (
          <span aria-hidden className={badge + ' -right-0.5 -top-0.5'}>
            <SavedIcon className="size-3.5" />
          </span>
        )}
        {enabled && (
          <span aria-hidden className={badge + ' -bottom-1 left-1/2 -translate-x-1/2'}>
            <ActiveBellIcon className="size-3.5" />
          </span>
        )}
      </PopoverButton>
      <PopoverPanel
        data-product-menu=""
        anchor={{ to: 'bottom end', gap: 6, padding: 10 }}
        className="z-[80] w-64 max-w-[90vw] space-y-1 rounded-card border border-line bg-surface p-3 text-left text-sm text-foreground shadow-xl"
      >
        <p className="line-clamp-2 border-b border-line pb-2 font-semibold">{name}</p>
        {actions}
      </PopoverPanel>
    </Popover>
  );
};
