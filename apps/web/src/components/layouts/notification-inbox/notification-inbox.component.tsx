'use client';

import type { NotificationKindEnum } from '@smetka/shared-types';
import { AlertSwitch } from '@/components/inputs/alert-switch/alert-switch.component';
import { MultiSelect } from '@/components/inputs/multi-select/multi-select.component';
import { useState } from 'react';
import { Cog6ToothIcon, BellIcon, CheckCircleIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import {
  useMarkNotificationsReadMutation,
  useNotificationFeedQuery,
} from '@/api/queries/notifications/notifications.queries';
import { NotificationCard } from '@/components/cards/notification-card/notification-card.component';
import { NotificationPreferences } from '@/components/layouts/notification-preferences/notification-preferences.component';
import { Link } from '@/i18n/navigation';
import { NOTIFICATION_KINDS, NOTIFICATION_KIND_KEYS } from '@/utils/constants/notifications.constants';

import {
  INBOX_BUTTON_CLASS,
  INBOX_GRID_CLASS,
  INBOX_SINGLE_KIND_CLASS,
  NOTIFICATION_KIND_ACCENTS,
  NOTIFICATION_KIND_ICONS,
} from './notification-inbox.constants';
import { inboxColumns } from './notification-inbox.helpers';

export const NotificationInbox = () => {
  const t = useTranslations('Notifications');
  const [settings, setSettings] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [kinds, setKinds] = useState<NotificationKindEnum[]>([]);
  const feed = useNotificationFeedQuery(kinds, unreadOnly);
  const all = useNotificationFeedQuery();
  const mark = useMarkNotificationsReadMutation();

  const unread = all.data?.pages[0]?.unread ?? 0;
  const latest = all.data?.pages[0]?.items[0]?.id;
  const rows = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const columns = inboxColumns(rows);

  const markAllButton =
    unread > 0 && latest ? (
      <button
        type="button"
        title={t('markAll')}
        className={`${INBOX_BUTTON_CLASS} min-h-10 min-w-10 gap-2 text-sm font-medium`}
        disabled={mark.isPending}
        onClick={() => mark.mutate({ through: latest })}
      >
        <CheckCircleIcon aria-hidden className="size-5" />
        <span className="sr-only lg:not-sr-only">{t('markAll')}</span>
      </button>
    ) : null;

  return (
    <div className="min-w-0">
      <div className="mb-4 flex items-center gap-2 whitespace-nowrap sm:gap-4">
        <div className="flex shrink-0 items-center gap-1.5 text-xs sm:gap-2 sm:text-sm">
          <span className="hidden sm:inline">{t('all')}</span>
          <AlertSwitch
            label={t('unread')}
            checked={unreadOnly}
            onChange={(checked) => {
              setUnreadOnly(checked);
              setSettings(false);
            }}
          />
          <span className={unreadOnly ? 'font-semibold' : 'text-slate'}>
            {t('unread')}
            {unread > 0 && <span className="hidden md:inline">{` (${unread > 99 ? '99+' : unread})`}</span>}
          </span>
        </div>
        <div className="min-w-0 flex-1 sm:max-w-64">
          <MultiSelect
            label={t('types')}
            allLabel={t('allTypes')}
            options={NOTIFICATION_KINDS.map((value) => ({ value, label: t(NOTIFICATION_KIND_KEYS[value].label) }))}
            value={kinds}
            onChange={(next) => {
              setKinds(next);
              setSettings(false);
            }}
          />
        </div>
        <div className="ml-auto flex shrink-0 items-center sm:gap-2">
          {!settings && markAllButton}
          <button
            type="button"
            title={t('settings')}
            aria-pressed={settings}
            onClick={() => setSettings(!settings)}
            className={`${INBOX_BUTTON_CLASS} min-h-10 min-w-10 gap-2 text-sm font-medium aria-pressed:bg-teal-soft`}
          >
            <Cog6ToothIcon aria-hidden className="size-5" />
            <span className="sr-only md:not-sr-only">{t('settings')}</span>
          </button>
        </div>
      </div>
      <div className="min-w-0" key={`${unreadOnly}-${kinds.join(',')}`}>
        {settings ? (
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
                <p className="font-semibold">{t(kinds.length > 0 ? 'noMatches' : unreadOnly ? 'caughtUp' : 'empty')}</p>
                {kinds.length > 0 || unreadOnly ? (
                  <button
                    type="button"
                    className={`${INBOX_BUTTON_CLASS} mt-2 text-sm`}
                    onClick={() => {
                      setKinds([]);
                      setUnreadOnly(false);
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
            <div className={`grid items-start gap-4 ${INBOX_GRID_CLASS[columns.length] ?? ''}`}>
              {columns.map((column) => (
                <div key={column[0].kind} className="grid min-w-0 gap-4">
                  {column.map(({ kind, items }) => {
                    const Icon = NOTIFICATION_KIND_ICONS[kind];
                    const label = t(NOTIFICATION_KIND_KEYS[kind].label);
                    return (
                      <section
                        key={kind}
                        aria-label={label}
                        className="min-w-0 overflow-hidden rounded-card border border-line bg-surface shadow-sm"
                      >
                        <h2 className="flex items-center gap-2.5 border-b border-line px-4 py-3 text-sm font-semibold">
                          <span className={`grid size-8 place-items-center rounded-card ${NOTIFICATION_KIND_ACCENTS[kind]}`}>
                            <Icon aria-hidden className="size-5" />
                          </span>
                          {label}
                        </h2>
                        <ul className={`divide-y divide-line ${columns.length === 1 ? INBOX_SINGLE_KIND_CLASS : ''}`}>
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
              ))}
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
