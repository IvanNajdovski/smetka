'use client';

import { useState } from 'react';
import {
  AdjustmentsHorizontalIcon,
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import {
  useMarkNotificationsReadMutation,
  useNotificationFeedQuery,
} from '@/api/queries/notifications/notifications.queries';
import { NotificationCard } from '@/components/cards/notification-card/notification-card.component';
import { NotificationPreferences } from '@/components/layouts/notification-preferences/notification-preferences.component';
import { Link } from '@/i18n/navigation';
import { NOTIFICATION_KINDS, NOTIFICATION_KIND_KEYS } from '@/utils/constants/notifications.constants';

import { INBOX_BUTTON_CLASS, NOTIFICATION_KIND_ACCENTS, NOTIFICATION_KIND_ICONS } from './notification-inbox.constants';
import type { TInboxView, TNotificationFilter } from './notification-inbox.types';

export const NotificationInbox = () => {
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

  const markAllButton =
    unread > 0 && latest ? (
      <button
        type="button"
        className={`${INBOX_BUTTON_CLASS} gap-1 text-sm font-medium`}
        disabled={mark.isPending}
        onClick={() => mark.mutate({ through: latest })}
      >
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
    <div className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-full items-stretch whitespace-nowrap rounded-md border border-line bg-surface p-1 text-xs font-medium sm:w-auto sm:text-sm">
          {(['all', 'unread'] as const).map((tab) => (
            <button
              type="button"
              key={tab}
              aria-pressed={view === tab}
              onClick={() => setView(tab)}
              className="min-h-10 flex-1 rounded-sm px-1 sm:px-3 text-slate aria-pressed:bg-teal aria-pressed:text-paper"
            >
              {t(tab)}
              {tab === 'unread' && unread > 0 ? (
                <span className="ml-1.5 text-xs tabular-nums">{unread > 99 ? '99+' : unread}</span>
              ) : null}
            </button>
          ))}
          <label
            className={`relative flex flex-1 items-center justify-center gap-1 rounded-sm px-1 focus-within:ring-2 focus-within:ring-teal sm:px-3 ${kind !== 'all' && view !== 'settings' ? 'bg-teal-soft text-teal' : 'text-slate'}`}
          >
            {t('types')}
            <ChevronDownIcon aria-hidden className="size-4" />
            <select
              aria-label={t('type')}
              value={kind}
              onChange={(e) => selectType(e.target.value as TNotificationFilter)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            >
              <option value="all">{t('allTypes')}</option>
              {NOTIFICATION_KINDS.map((key) => (
                <option key={key} value={key}>
                  {t(NOTIFICATION_KIND_KEYS[key].label)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {settingsButton}
        {view !== 'settings' ? markAllButton : null}
      </div>
      {kind !== 'all' && view !== 'settings' && (
        <button
          type="button"
          onClick={() => selectType('all')}
          aria-label={t('allTypes')}
          className="mb-4 inline-flex items-center gap-2 rounded-control bg-teal-soft px-3 py-2 text-sm text-teal"
        >
          {t(NOTIFICATION_KIND_KEYS[kind].label)}
          <XMarkIcon className="size-4" aria-hidden />
        </button>
      )}
      <div className="min-w-0" key={`${view}-${kind}`}>
        {view === 'settings' ? (
          <div className="mt-4">
            <NotificationPreferences />
          </div>
        ) : (
          <>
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
                <p className="font-semibold">
                  {t(kind !== 'all' ? 'noMatches' : view === 'unread' ? 'caughtUp' : 'empty')}
                </p>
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
                  <Link className={`${INBOX_BUTTON_CLASS} mt-2 text-sm`} href="/my-products">
                    {t('products')}
                  </Link>
                )}
              </div>
            ) : null}
            <div className="grid items-start gap-4 sm:grid-cols-2">
              {NOTIFICATION_KINDS.map((category) => {
                const items = rows.filter((row) => row.kind === category);
                if (!items.length) return null;
                const Icon = NOTIFICATION_KIND_ICONS[category];
                const label = t(NOTIFICATION_KIND_KEYS[category].label);
                const isWide = kind !== 'all' || rows.every((row) => row.kind === category);
                return (
                  <section
                    key={category}
                    aria-label={label}
                    className={`min-w-0 overflow-hidden rounded-card border border-line bg-surface shadow-sm ${isWide ? 'sm:col-span-2' : ''}`}
                  >
                    <h2 className="flex items-center gap-2.5 border-b border-line px-4 py-3 text-sm font-semibold">
                      <span
                        className={`grid size-8 place-items-center rounded-card ${NOTIFICATION_KIND_ACCENTS[category]}`}
                      >
                        <Icon aria-hidden className="size-5" />
                      </span>
                      {label}
                    </h2>
                    <ul className="divide-y divide-line">
                      {items.map((item) => (
                        <NotificationCard
                          key={item.id}
                          notification={item}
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
  );
};
