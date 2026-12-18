'use client';

import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { BellIcon, BellSlashIcon, HeartIcon, EllipsisHorizontalIcon } from '@heroicons/react/24/outline';
import { HeartIcon as SavedIcon } from '@heroicons/react/24/solid';
import { useTranslations } from 'next-intl';
import {
  useSetNotifyMutation,
  useToggleFollowMutation,
  useWatchlistIdsQuery,
  useWatchlistQuietQuery,
} from '@/api/queries/watchlist/watchlist.queries';
import { ProductAlertsButton } from '@/components/buttons/product-alerts-button/product-alerts-button.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { ACCOUNTS_ENABLED } from '@/utils/constants/features.constants';
import type { IProductActionsProps } from './product-actions.types';

export const ProductActions = (props: IProductActionsProps) => {
  const { isAuthenticated } = useAuth();
  return ACCOUNTS_ENABLED && isAuthenticated ? <SignedInActions {...props} /> : null;
};

const SignedInActions = ({ goldProductId, name, inline }: IProductActionsProps) => {
  const t = useTranslations('ProductActions');
  const ids = useWatchlistIdsQuery(true);
  const saved = ids.data?.includes(goldProductId) ?? false;
  const quiet = useWatchlistQuietQuery(saved);
  const follow = useToggleFollowMutation();
  const notify = useSetNotifyMutation();
  const enabled = saved && !!quiet.data && !quiet.data.includes(goldProductId);
  const busy = follow.isPending || notify.isPending;
  const Heart = saved ? SavedIcon : HeartIcon;
  const Bell = enabled ? BellIcon : BellSlashIcon;
  const label = t(saved ? 'remove' : 'add');
  const bellLabel = t(!saved ? 'both' : enabled ? 'disable' : 'enable');
  const actions = (
    <>
      <button
        type="button"
        disabled={busy || !ids.data}
        aria-label={label + ' · ' + name}
        title={label}
        aria-pressed={saved}
        className={`flex min-h-10 items-center gap-2 rounded-control p-2 hover:bg-teal-soft disabled:opacity-50 ${saved ? 'text-teal' : 'text-foreground'} ${inline ? 'justify-center border border-line' : 'w-full justify-start'}`}
        onClick={() => follow.mutate({ goldProductId, follow: !saved, notify: false })}
      >
        <Heart aria-hidden className="size-5 shrink-0" />
        {!inline && label}
      </button>
      <button
        type="button"
        disabled={busy || !ids.data || (saved && !quiet.data)}
        aria-label={bellLabel + ' · ' + name}
        title={bellLabel}
        aria-pressed={enabled}
        className={`flex min-h-10 items-center gap-2 rounded-control p-2 hover:bg-teal-soft disabled:opacity-50 ${enabled ? 'text-teal' : 'text-foreground'} ${inline ? 'justify-center border border-line' : 'w-full justify-start'}`}
        onClick={() =>
          saved
            ? notify.mutate({ goldProductId, notify: !enabled })
            : follow.mutate({ goldProductId, follow: true, notify: true })
        }
      >
        <Bell aria-hidden className="size-5 shrink-0" />
        {!inline && bellLabel}
      </button>
      {enabled && !busy && <ProductAlertsButton goldProductId={goldProductId} name={name} />}
      {(follow.isError || notify.isError || ids.isError || (saved && quiet.isError)) && (
        <p role="alert" className="text-xs text-danger">
          {t('error')}
        </p>
      )}
    </>
  );
  if (inline) return <div className="flex flex-wrap items-center gap-2">{actions}</div>;
  return (
    <Popover className="shrink-0">
      <PopoverButton
        type="button"
        aria-label={t('actions', { name })}
        title={t('actions', { name })}
        className="relative flex size-9 items-center justify-center rounded-full border border-line bg-surface text-foreground shadow-sm hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
      >
        <EllipsisHorizontalIcon aria-hidden className="size-5" />
        {saved && <SavedIcon aria-hidden className="absolute -right-0.5 -top-0.5 size-3.5 text-teal" />}
      </PopoverButton>
      <PopoverPanel
        anchor={{ to: 'bottom end', gap: 6, padding: 10 }}
        className="z-[80] w-64 max-w-[90vw] space-y-1 rounded-card border border-line bg-surface p-3 text-left text-sm text-foreground shadow-xl"
      >
        <p className="line-clamp-2 border-b border-line pb-2 font-semibold">{name}</p>
        {actions}
      </PopoverPanel>
    </Popover>
  );
};
