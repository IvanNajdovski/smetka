'use client';

import { useState } from 'react';
import { AdjustmentsHorizontalIcon, ArrowTopRightOnSquareIcon, BellIcon, CheckIcon, InboxIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { useMarkNotificationsReadMutation, useNotificationFeedQuery } from '@/api/queries/notifications/notifications.queries';
import { NotificationCard } from '@/components/cards/notification-card/notification-card.component';
import { NotificationPreferences } from '@/components/layouts/notification-preferences/notification-preferences.component';
import { Link } from '@/i18n/navigation';
import { NOTIFICATION_KINDS, NOTIFICATION_KIND_KEYS } from '@/utils/constants/notifications.constants';

import { INBOX_BUTTON_CLASS, NOTIFICATION_KIND_ACCENTS, NOTIFICATION_KIND_ICONS } from './notification-inbox.constants';
import type { INotificationInboxProps, TInboxView, TNotificationFilter } from './notification-inbox.types';

// the notification inbox: All / Unread, a type filter (a side list on wide
// pages, a select otherwise), the entries grouped by type, and Settings;
// `isPanel` is the header's slide-out version
export const NotificationInbox = ({ isPanel = false }: INotificationInboxProps) => {
  const t = useTranslations('Notifications');
  const [view, setView] = useState<TInboxView>('all');
  const [kind, setKind] = useState<TNotificationFilter>('all');
  const feed = useNotificationFeedQuery(kind, view === 'unread');
  const all = useNotificationFeedQuery();
  const mark = useMarkNotificationsReadMutation();

  const unread = all.data?.pages[0]?.unread ?? 0;
  const latest = all.data?.pages[0]?.items[0]?.id;
  const rows = feed.data?.pages.flatMap((page) => page.items) ?? [];

  const selectType = (next: TNotificationFilter) => {
    setKind(next);
    if (view === 'settings') setView('all');
  };

  const markAllButton = (size: string) =>
    unread > 0 && latest ? (
      <button type="button" className={`${INBOX_BUTTON_CLASS} gap-1 ${size} font-medium`} disabled={mark.isPending} onClick={() => mark.mutate({ through: latest })}>
        <CheckIcon aria-hidden className="size-4" />
        {t('markAll')}
      </button>
    ) : null;

  const settingsButton = (
    <button
      type="button"
      aria-pressed={view === 'settings'}
      onClick={() => setView(view === 'settings' ? 'all' : 'settings')}
      className={`${INBOX_BUTTON_CLASS} gap-2 text-sm font-medium ${view === 'settings' ? 'bg-teal-soft' : ''}`}
    >
      <AdjustmentsHorizontalIcon aria-hidden className="size-5" />
      {t('settings')}
    </button>
  );

  return (
    <div className={isPanel ? 'flex min-h-0 flex-1 flex-col' : 'grid items-start gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]'}>
      {!isPanel ? (
        <aside className="hidden rounded-card border border-line bg-surface p-3 lg:block">
          <h2 className="px-3 py-2 text-xs font-semibold tracking-wider text-slate uppercase">{t('type')}</h2>
          {(['all', ...NOTIFICATION_KINDS] as const).map((key) => {
            const Icon = key === 'all' ? InboxIcon : NOTIFICATION_KIND_ICONS[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => selectType(key)}
                aria-pressed={kind === key && view !== 'settings'}
                className="flex w-full items-center gap-3 rounded-control px-3 py-3 text-left text-sm font-medium hover:bg-ink-2/5 aria-pressed:bg-teal-soft aria-pressed:text-teal"
              >
                <Icon aria-hidden className="size-5" />
                {key === 'all' ? t('allTypes') : t(NOTIFICATION_KIND_KEYS[key].label)}
              </button>
            );
          })}
          <div className="mt-3 border-t border-line pt-2">{settingsButton}</div>
        </aside>
      ) : null}
      <div className={isPanel ? 'flex min-h-0 flex-1 flex-col' : 'min-w-0'}>
        <div className={`flex flex-wrap items-center justify-between gap-2 ${isPanel ? 'border-b border-line bg-surface px-4 py-3' : 'mb-4'}`}>
          <div className="flex rounded-full border border-line bg-surface p-1">
            {(['all', 'unread'] as const).map((tab) => (
              <button
                type="button"
                key={tab}
                aria-pressed={view === tab}
                onClick={() => setView(tab)}
                className="rounded-full px-3 py-1.5 text-sm font-medium text-slate aria-pressed:bg-teal aria-pressed:text-paper"
              >
                {t(tab)}
                {tab === 'unread' && unread > 0 ? <span className="ml-1.5 text-xs tabular-nums">{unread}</span> : null}
              </button>
            ))}
          </div>
          <div className={isPanel ? '' : 'lg:hidden'}>{settingsButton}</div>
          {!isPanel && view !== 'settings' ? markAllButton('text-sm') : null}
        </div>
        <div className={isPanel ? 'min-h-0 flex-1 overflow-y-auto bg-background px-4 pb-5' : 'min-w-0'} key={`${view}-${kind}`}>
          {view === 'settings' ? (
            <div className="mt-4">
              <NotificationPreferences isPanel={isPanel} />
            </div>
          ) : (
            <>
              <div className={isPanel ? 'flex flex-wrap items-center justify-between gap-1 pt-4' : 'mb-4 lg:hidden'}>
                <select
                  aria-label={t('type')}
                  value={kind}
                  onChange={(e) => selectType(e.target.value as TNotificationFilter)}
                  className="max-w-full min-w-0 rounded-control border border-line bg-surface px-2 py-1.5 text-sm font-medium text-foreground"
                >
                  <option value="all">{t('allTypes')}</option>
                  {NOTIFICATION_KINDS.map((key) => (
                    <option key={key} value={key}>
                      {t(NOTIFICATION_KIND_KEYS[key].label)}
                    </option>
                  ))}
                </select>
                {isPanel ? markAllButton('text-xs') : null}
              </div>
              {feed.isPending ? (
                <p role="status" className="p-5">
                  {t('loading')}
                </p>
              ) : null}
              {feed.isError || mark.isError ? (
                <p role="alert" className="p-4 text-danger">
                  {t('error')}{' '}
                  <button
                    type="button"
                    className={INBOX_BUTTON_CLASS}
                    onClick={() => {
                      mark.reset();
                      void feed.refetch();
                    }}
                  >
                    {t('retry')}
                  </button>
                </p>
              ) : null}
              {feed.isSuccess && !rows.length ? (
                <div className="mt-4 rounded-card border border-line bg-surface px-6 py-12 text-center">
                  <BellIcon aria-hidden className="mx-auto mb-3 size-8 text-teal" />
                  <p className="font-semibold">{t(kind !== 'all' ? 'noMatches' : view === 'unread' ? 'caughtUp' : 'empty')}</p>
                  {kind !== 'all' || view === 'unread' ? (
                    <button
                      type="button"
                      className={`${INBOX_BUTTON_CLASS} mt-2 text-sm`}
                      onClick={() => {
                        setKind('all');
                        setView('all');
                      }}
                    >
                      {t('reset')}
                    </button>
                  ) : (
                    <Link className={`${INBOX_BUTTON_CLASS} mt-2 text-sm`} href="/my-products" target={isPanel ? '_blank' : undefined} rel="noopener">
                      {t('products')}
                    </Link>
                  )}
                </div>
              ) : null}
              <div className={`grid items-start gap-4 ${isPanel ? 'mt-4' : 'sm:grid-cols-2'}`}>
                {NOTIFICATION_KINDS.map((category) => {
                  const items = rows.filter((row) => row.kind === category);
                  if (!items.length) return null;
                  const Icon = NOTIFICATION_KIND_ICONS[category];
                  const label = t(NOTIFICATION_KIND_KEYS[category].label);
                  const isWide = !isPanel && (kind !== 'all' || rows.every((row) => row.kind === category));
                  return (
                    <section
                      key={category}
                      aria-label={label}
                      className={`min-w-0 overflow-hidden rounded-card border border-line bg-surface shadow-sm ${isWide ? 'sm:col-span-2' : ''}`}
                    >
                      <h2 className="flex items-center gap-2.5 border-b border-line px-4 py-3 text-sm font-semibold">
                        <span className={`grid size-8 place-items-center rounded-card ${NOTIFICATION_KIND_ACCENTS[category]}`}>
                          <Icon aria-hidden className="size-5" />
                        </span>
                        {label}
                      </h2>
                      <ul className="divide-y divide-line">
                        {items.map((item) => (
                          <NotificationCard
                            key={item.id}
                            notification={item}
                            isPanel={isPanel}
                            isPending={mark.isPending}
                            onRead={() => mark.mutate({ id: item.id })}
                          />
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
              {feed.hasNextPage ? (
                <button
                  type="button"
                  className={`${INBOX_BUTTON_CLASS} mt-4 w-full text-sm`}
                  disabled={feed.isFetchingNextPage}
                  onClick={() => void feed.fetchNextPage()}
                >
                  {t('more')}
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
      {isPanel ? (
        <Link
          href="/notifications"
          target="_blank"
          rel="noopener"
          className="flex shrink-0 items-center justify-center gap-2 border-t border-line bg-surface p-4 text-sm font-semibold text-teal hover:bg-teal-soft"
        >
          {t('seeAll')}
          <span className="sr-only">{t('newTab')}</span>
          <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
        </Link>
      ) : null}
    </div>
  );
};
