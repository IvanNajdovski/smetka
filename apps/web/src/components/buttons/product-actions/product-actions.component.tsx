'use client';

import { useState } from 'react';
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
import { useGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import type { IProductActionsProps } from './product-actions.types';

export const ProductActions = ({ cardHeader, goldProductId, name, details, from }: IProductActionsProps) => {
  const [hint, setHint] = useState<string>();
  const auth = useAuth();
  const signedIn = ACCOUNTS_ENABLED && auth.isAuthenticated;
  const t = useTranslations('ProductActions');
  const { has, toggle, isSaved, isHydrated, lists, currentListId } = useShoppingList();
  const guest = useGuestFavourites();
  // logged out there are no lists: the heart (kept in this browser) and /shop
  const isGuest = auth.isHydrated && !auth.accessToken;
  const ready = auth.isHydrated && isHydrated && signedIn && isSaved;
  const onList = ready && has(goldProductId);
  const product = { id: goldProductId, name: details?.name ?? name, nameEn: details?.nameEn, imageUrl: details?.imageUrl };
  const listLabel = t(onList ? 'listRemove' : 'listAdd');
  const toggleList = () => {
    if (from && !onList) AnalyticsServices.track(AnalyticsEventEnum.AddToList, { from });
    toggle(product);
  };
  const ids = useWatchlistIdsQuery(signedIn);
  const saved = signedIn ? !!ids.data?.includes(goldProductId) : isGuest && guest.has(goldProductId);
  const quiet = useWatchlistQuietQuery(saved);
  const follow = useToggleFollowMutation();
  const notify = useSetNotifyMutation();
  const enabled =
    saved &&
    (follow.isPending && follow.variables.follow
      ? follow.variables.notify === true
      : !!quiet.data && !quiet.data.includes(goldProductId));
  const list = onList ? lists.find((entry) => entry.id === currentListId)?.name : undefined;
  const indicators = [
    { key: 'list', active: onList, label: list ? t('addedTo', { list }) : t('onList'), icon: CheckIcon },
    { key: 'favourite', active: saved, label: t('favourite'), icon: SavedIcon },
    { key: 'notifications', active: enabled, label: t('alertsOn'), icon: ActiveBellIcon },
  ].filter(({ active }) => active);
  const status = [t('actions', { name }), ...indicators.map(({ label }) => label)].join(' · ');

  const busy = follow.isPending || notify.isPending;
  const Heart = saved ? SavedIcon : HeartIcon;
  const Bell = enabled ? BellIcon : BellSlashIcon;
  const label = t(saved ? 'remove' : 'add');
  const bellLabel = t(!saved ? 'both' : enabled ? 'disable' : 'enable');
  const actions = (
    <>
      {isGuest ? (
        <button
          type="button"
          aria-label={label + ' · ' + name}
          aria-pressed={saved}
          className={`flex min-h-10 w-full items-center justify-start gap-2 rounded-control p-2 hover:bg-teal-soft ${saved ? 'text-teal' : 'text-foreground'}`}
          onClick={() => guest.toggle(product)}
        >
          <Heart aria-hidden className="size-5 shrink-0" />
          {label}
        </button>
      ) : (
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
      )}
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
    <Popover className={cardHeader ? 'relative z-10 shrink-0' : 'shrink-0'}>
      {/* floats above the card, in the gap over it, so turning one on never moves the card */}
      {cardHeader && indicators.length > 0 && (
        <div data-product-status="" className="pointer-events-none absolute inset-x-0 bottom-full flex items-center justify-end pr-3 text-teal">
          {indicators.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-label={label}
              className="pointer-events-auto flex size-6 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-teal"
              onMouseEnter={() => setHint(key)}
              onMouseLeave={() => setHint(undefined)}
              onFocus={() => setHint(key)}
              onBlur={() => setHint(undefined)}
              onClick={() => setHint(key)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setHint(undefined);
              }}
            >
              <Icon aria-hidden className="size-4" />
              {hint === key && (
                <span
                  role="tooltip"
                  className="pointer-events-none absolute right-0 top-full z-20 w-max max-w-full rounded-lg bg-ink px-2.5 py-1.5 text-left text-xs font-medium text-paper shadow-lg [overflow-wrap:anywhere]"
                >
                  {label}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      <PopoverButton
        type="button"
        aria-label={status}
        title={status}
        className={`flex size-10 shrink-0 items-center justify-center rounded-none border-0 text-foreground outline-none hover:bg-teal-soft data-focus:outline-2 data-focus:outline-teal ${cardHeader ? 'absolute right-1 top-full mt-1 sm:right-1.5' : ''}`}
      >
        <EllipsisHorizontalIcon aria-hidden className="size-5" />
      </PopoverButton>
      <PopoverPanel
        data-product-menu=""
        anchor={{ to: 'bottom end', gap: 6, padding: 10 }}
        className="z-[80] w-72 max-w-[calc(100vw-1.5rem)] space-y-1 rounded-card border border-line bg-surface p-3 text-left text-sm text-foreground shadow-xl [&>button]:text-left [&>button]:whitespace-nowrap"
      >
        <p title={name} className="truncate border-b border-line pb-2 font-semibold">
          {name}
        </p>
        {actions}
      </PopoverPanel>
    </Popover>
  );
};
