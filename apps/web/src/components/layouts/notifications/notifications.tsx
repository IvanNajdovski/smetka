'use client';

import { formatDay } from '@/utils/helpers/date.helpers';
import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import {
  BellIcon,
  CheckIcon,
  XMarkIcon,
  ArrowTrendingDownIcon,
  MapPinIcon,
  TagIcon,
  ShoppingBagIcon,
  AdjustmentsHorizontalIcon,
  ArrowRightIcon,
  BellAlertIcon,
} from '@heroicons/react/24/outline';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/context/auth/useAuth.hook';
import { apiClient } from '@/api/api-client';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { subscriptionState, togglePush } from './browser';

const categories = ['available', 'cheaper', 'promotion', 'weekly'] as const;
type Kind = (typeof categories)[number];
const icons = {
  available: MapPinIcon,
  cheaper: ArrowTrendingDownIcon,
  promotion: TagIcon,
  weekly: ShoppingBagIcon,
};
type Alert = { id: string; day: string; title: string; body: string; target: string; kind: Kind; read: boolean };
type Feed = { items: Alert[]; unread: number; more: boolean };
type Preferences = { muted: Kind[]; browserMuted: Kind[]; publicKey: string | null };
const button =
  'inline-flex items-center justify-center rounded-control p-2 text-teal hover:bg-teal-soft disabled:opacity-50';

function useInbox() {
  const { user, isAuthenticated } = useAuth();
  return useInfiniteQuery({
    queryKey: ['notifications', user?.id, 'feed'],
    enabled: isAuthenticated && !!user,
    initialPageParam: '',
    queryFn: ({ pageParam }) => apiClient.get<Feed>('/notifications' + (pageParam ? '?before=' + pageParam : '')),
    getNextPageParam: (page) => (page.more ? page.items.at(-1)?.id : undefined),
    refetchInterval: 60000,
    staleTime: 15000,
  });
}

function PreferencesPanel() {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ['notifications', user?.id, 'preferences'];
  const prefs = useQuery({
    queryKey: key,
    queryFn: () => apiClient.get<Preferences>('/notifications/preferences'),
  });
  const state = useQuery({
    queryKey: ['notifications', user?.id, 'device'],
    queryFn: subscriptionState,
    retry: false,
  });
  const push = useMutation({
    mutationFn: () => togglePush(state.data !== 'on', prefs.data?.publicKey ?? null, locale),
    onSettled: async () => {
      await state.refetch();
    },
  });
  const update = useMutation({
    mutationFn: (body: Preferences) =>
      apiClient.patch('/notifications/preferences', {
        locale,
        muted: body.muted,
        browserMuted: body.browserMuted,
      }),
    onSuccess: (_, values) => client.setQueryData(key, values),
  });
  const data = prefs.data;
  if (!data)
    return (
      <p role="status" className="p-5">
        {prefs.isError ? t('error') : t('loading')}
      </p>
    );
  const device = state.data;
  const reason =
    device === 'unsupported' || device === 'denied'
      ? device
      : !data.publicKey && device !== 'on'
        ? 'unconfigured'
        : null;
  return (
    <div className="space-y-5 p-5">
      <div className="rounded-card bg-teal-soft p-4">
        <h3 className="flex items-center gap-2 font-semibold">
          <BellAlertIcon className="size-5" />
          {t('browserTitle')}
        </h3>
        <p className="mt-2 text-sm">{reason ? t(reason) : t('explain')}</p>
        {!reason && device && (
          <button
            type="button"
            disabled={push.isPending}
            onClick={() => push.mutate()}
            className="mt-3 rounded-control bg-teal px-3 py-2 text-sm font-semibold text-white"
          >
            {t(device === 'on' ? 'disable' : 'enable')}
          </button>
        )}
      </div>
      {(update.isError || push.isError || state.isError) && (
        <p role="alert" className="text-danger">
          {t('error')}
        </p>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="text-left">{t('type')}</th>
            <th>{t('inbox')}</th>
            <th>{t('browser')}</th>
          </tr>
        </thead>
        <tbody>
          {categories.map((kind) => (
            <tr key={kind} className="border-b border-line">
              <th scope="row" className="py-4 text-left font-medium">
                {t(kind)}
              </th>
              {(['muted', 'browserMuted'] as const).map((field) => {
                const locked = field === 'browserMuted' && data.muted.includes(kind);
                const values = data[field];
                return (
                  <td key={field} className="text-center">
                    <input
                      type="checkbox"
                      className="size-4 accent-teal"
                      aria-label={t(kind) + ' · ' + t(field === 'muted' ? 'inbox' : 'browser')}
                      disabled={locked || update.isPending}
                      checked={!locked && !values.includes(kind)}
                      onChange={(e) =>
                        update.mutate({
                          ...data,
                          [field]: e.target.checked ? values.filter((v) => v !== kind) : [...values, kind],
                        })
                      }
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-slate">{t('hint')}</p>
      <Link className="inline-flex items-center gap-2 text-sm font-medium text-teal" href="/my-products">
        {t('products')}
        <ArrowRightIcon className="size-4" />
      </Link>
    </div>
  );
}

function Inbox({ panel = false, close }: { panel?: boolean; close?: () => void }) {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const { user } = useAuth();
  const client = useQueryClient();
  const feed = useInbox();
  const [view, setView] = useState<'all' | 'unread' | 'settings'>('all');
  const pages = feed.data?.pages;
  const rows = pages?.flatMap((p) => p.items) ?? [];
  const shown = rows.filter((item) => view !== 'unread' || !item.read);
  const mark = useMutation({
    mutationFn: (body: { id: string } | { through: string }) => apiClient.patch('/notifications/read', body),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications', user?.id, 'feed'] }),
  });
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line px-4 py-3 text-sm font-medium">
        {(['all', 'unread', 'settings'] as const).map((tab) => (
          <button
            type="button"
            key={tab}
            aria-pressed={view === tab}
            className={button + (view === tab ? ' bg-teal-soft' : '')}
            onClick={() => setView(tab)}
          >
            {tab === 'settings' && <AdjustmentsHorizontalIcon className="mr-1 size-4" />}
            {t(tab)}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {view === 'settings' ? (
          <PreferencesPanel />
        ) : (
          <>
            {!!pages?.[0].unread && rows.length > 0 && (
              <div className="flex items-center justify-between px-5 py-2 text-xs">
                <span className="text-slate">{t('count', { n: pages[0].unread })}</span>
                <button
                  className={button}
                  disabled={mark.isPending}
                  onClick={() => mark.mutate({ through: rows[0].id })}
                >
                  {t('markAll')}
                </button>
              </div>
            )}
            {feed.isPending && (
              <p role="status" className="p-5">
                {t('loading')}
              </p>
            )}
            {(feed.isError || mark.isError) && (
              <p role="alert" className="p-4 text-danger">
                {t('error')}{' '}
                <button
                  className={button}
                  onClick={() => {
                    mark.reset();
                    void feed.refetch();
                  }}
                >
                  {t('retry')}
                </button>
              </p>
            )}
            {feed.isSuccess && !shown.length && !feed.hasNextPage && (
              <div className="px-6 py-12 text-center">
                <BellIcon className="mx-auto mb-3 size-8 text-teal" />
                <p className="font-semibold">{t(view === 'unread' ? 'caughtUp' : 'empty')}</p>
                <Link className={button + ' mt-2 text-sm'} href="/my-products" onClick={close}>
                  {t('products')}
                </Link>
              </div>
            )}
            <ul className="divide-y divide-line">
              {shown.map((item) => {
                const Icon = icons[item.kind] ?? BellIcon;
                const separator =
                  item.kind === 'available' && !item.body.includes('\n') ? item.body.lastIndexOf(' · ') : -1;
                return (
                  <li
                    key={item.id}
                    className={
                      'flex items-start gap-1 pl-4 pr-2 py-4 hover:bg-ink-2/5 ' +
                      (!item.read ? 'bg-teal-soft/50' : '')
                    }
                  >
                    <Link
                      href={item.target}
                      onClick={() => {
                        if (!item.read) mark.mutate({ id: item.id });
                        close?.();
                      }}
                      className="flex min-w-0 flex-1 gap-3"
                    >
                      <span className="hidden min-[440px]:grid size-9 shrink-0 place-items-center rounded-full bg-teal-soft text-teal">
                        <Icon className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate">
                          <span className="font-medium text-teal">{t(item.kind)}</span>
                          <time dateTime={item.day}>{formatDay(item.day, locale)}</time>
                        </div>
                        <p
                          className={
                            'text-sm break-words tracking-tight ' + (!item.read ? 'font-semibold' : 'font-medium')
                          }
                        >
                          {item.title}
                        </p>
                        <p className="mt-1 flex flex-wrap justify-between gap-x-2 text-sm whitespace-pre-line text-slate">
                          {separator < 0 ? (
                            item.body
                          ) : (
                            <>
                              <span>{item.body.slice(0, separator)}</span>
                              <span className="font-medium text-teal">{item.body.slice(separator + 3)}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </Link>
                    {!item.read && (
                      <button
                        type="button"
                        className={button + ' group'}
                        disabled={mark.isPending}
                        aria-label={t('mark') + ' · ' + item.title}
                        title={t('mark')}
                        onClick={() => mark.mutate({ id: item.id })}
                      >
                        <span className="m-1 size-2 rounded-full bg-teal group-hover:hidden" />
                        <CheckIcon className="hidden size-4 group-hover:block" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {feed.hasNextPage && (
              <button
                className={button + ' w-full text-sm'}
                disabled={feed.isFetchingNextPage}
                onClick={() => void feed.fetchNextPage()}
              >
                {t('more')}
              </button>
            )}
          </>
        )}
      </div>
      {panel && (
        <Link
          href="/notifications"
          onClick={close}
          className="flex shrink-0 items-center justify-center gap-2 border-t border-line p-5 text-sm font-semibold text-teal hover:bg-teal-soft"
        >
          {t('seeAll')}
          <ArrowRightIcon className="size-4" />
        </Link>
      )}
    </>
  );
}

export function NotificationBell() {
  const t = useTranslations('Notifications');
  const [open, setOpen] = useState(false);
  const feed = useInbox();
  const count = feed.data?.pages[0].unread ?? 0;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('title') + ' · ' + t('count', { n: count })}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative grid size-9 place-items-center rounded-full hover:bg-teal-soft"
      >
        <BellIcon className="size-6" />
        {count > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-teal px-1 text-[11px] font-bold leading-4 text-white">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      <Dialog open={open} onClose={setOpen} className="relative z-[80]">
        <DialogBackdrop
          transition
          className="fixed inset-0 bg-black/35 transition-opacity data-closed:opacity-0"
        />
        <DialogPanel
          transition
          className="fixed inset-y-0 right-0 flex w-full max-w-md flex-col bg-surface text-foreground shadow-xl transition-transform duration-200 data-closed:translate-x-full motion-reduce:transition-none"
        >
          <div className="flex items-center justify-between px-5 pt-5">
            <DialogTitle className="text-xl font-semibold">{t('title')}</DialogTitle>
            <button type="button" className={button} aria-label={t('close')} onClick={() => setOpen(false)}>
              <XMarkIcon className="size-6" />
            </button>
          </div>
          <Inbox panel close={() => setOpen(false)} />
        </DialogPanel>
      </Dialog>
    </>
  );
}

export function NotificationsPage() {
  const t = useTranslations('Notifications');
  return (
    <AccountShell title={t('title')} icon={<BellIcon className="size-7 text-teal" />}>
      <div className="flex max-w-3xl flex-col overflow-hidden rounded-card border border-line bg-surface">
        <Inbox />
      </div>
    </AccountShell>
  );
}
