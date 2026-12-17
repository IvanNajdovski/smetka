'use client';

import { formatDay } from '@/utils/helpers/date.helpers';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import {
  BellIcon,
  ChevronDownIcon,
  ArrowTopRightOnSquareIcon,
  InboxIcon,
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

import { AlertSwitch } from './alert-switch';
import { categories, useInbox, useUnreadCount, type Alert, type Kind } from './use-inbox';
const descriptions = {
  available: 'availableInfo',
  cheaper: 'cheaperInfo',
  promotion: 'promotionInfo',
  weekly: 'weeklyInfo',
} as const;
const icons = {
  available: MapPinIcon,
  cheaper: ArrowTrendingDownIcon,
  promotion: TagIcon,
  weekly: ShoppingBagIcon,
};
type Preferences = { muted: Kind[]; browserMuted: Kind[]; publicKey: string | null };
const button =
  'inline-flex items-center justify-center rounded-control p-2 text-teal hover:bg-teal-soft disabled:opacity-50';

function PreferencesPanel({ panel }: { panel: boolean }) {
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
  const active = device === 'on';
  const change = (field: 'muted' | 'browserMuted', kind: Kind, enabled: boolean) => {
    const values = data[field];
    update.mutate({ ...data, [field]: enabled ? values.filter((value) => value !== kind) : [...values, kind] });
  };
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-teal/20 bg-teal-soft p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-teal">
            <BellAlertIcon className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">{t('browserTitle')}</h3>
            <p className="mt-0.5 text-xs font-medium text-teal">
              {t(reason ? 'unavailable' : active ? 'enabled' : device ? 'disabled' : 'loading')}
            </p>
          </div>
          {!reason && device && (
            <AlertSwitch
              label={t(active ? 'disable' : 'enable')}
              checked={active}
              disabled={push.isPending}
              onChange={() => push.mutate()}
            />
          )}
        </div>
        <p className="mt-3 text-sm leading-relaxed">{reason ? t(reason) : t(active ? 'receiving' : 'explain')}</p>
      </section>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{t('inboxTitle')}</h3>
          <span role="status" className="text-xs text-teal">
            {update.isPending ? t('saving') : update.isSuccess ? t('saved') : t('automatic')}
          </span>
        </div>
        {(update.isError || push.isError || state.isError) && (
          <p role="alert" className="mb-3 text-sm text-danger">
            {t('error')}
          </p>
        )}
        <div className={'grid gap-3 ' + (panel ? '' : 'md:grid-cols-2')}>
          {categories.map((kind) => {
            const Icon = icons[kind];
            const enabled = !data.muted.includes(kind);
            return (
              <div
                key={kind}
                className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={
                      'grid size-9 shrink-0 place-items-center rounded-xl ' +
                      (enabled ? accents[kind] : 'bg-ink-2/5 text-slate')
                    }
                  >
                    <Icon className="size-5" />
                  </span>
                  <h4 className="flex-1 text-sm font-semibold">{t(kind)}</h4>
                  <AlertSwitch
                    label={t(kind) + ' · ' + t('inbox')}
                    checked={enabled}
                    disabled={update.isPending}
                    onChange={(value) => change('muted', kind, value)}
                  />
                </div>
                <p className="flex-1 text-sm leading-relaxed text-slate">{t(descriptions[kind])}</p>
                {active && (
                  <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                    <span className="text-xs font-medium">{enabled ? t('alsoBrowser') : t('inboxFirst')}</span>
                    <AlertSwitch
                      label={t(kind) + ' · ' + t('browser')}
                      checked={enabled && !data.browserMuted.includes(kind)}
                      disabled={!enabled || update.isPending}
                      onChange={(value) => change('browserMuted', kind, value)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <nav
        aria-label={t('manage')}
        className="divide-y divide-line rounded-2xl border border-line bg-surface px-4"
      >
        {(['/my-products', '/lists'] as const).map((path) => (
          <Link
            key={path}
            href={path}
            target={panel ? '_blank' : undefined}
            rel="noopener"
            className="flex items-center justify-between gap-2 py-4 text-sm font-medium text-teal hover:underline"
          >
            {t(path === '/lists' ? 'listSettings' : 'productSettings')}
            {panel ? (
              <ArrowTopRightOnSquareIcon className="size-4 shrink-0" />
            ) : (
              <ArrowRightIcon className="size-4 shrink-0" />
            )}
          </Link>
        ))}
      </nav>
    </div>
  );
}

const accents: Record<Kind, string> = {
  available: 'bg-teal-soft text-teal',
  cheaper: 'bg-ink-2/10 text-ink-2',
  promotion: 'bg-amber-soft text-amber',
  weekly: 'bg-teal text-paper',
};
type Filter = Kind | 'all';

function AlertRow({
  item,
  panel,
  onRead,
  pending,
}: {
  item: Alert;
  panel: boolean;
  onRead: () => void;
  pending: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const statusAt = item.kind === 'available' && !item.body.includes('\n') ? item.body.lastIndexOf(' · ') : -1;
  const priceAt = item.kind === 'available' ? item.title.lastIndexOf(' · ') : -1;
  const action = item.kind === 'weekly' ? t('openList') : t('openProduct');
  return (
    <li className={'relative transition-colors hover:bg-teal-soft/40 ' + (item.read ? '' : 'bg-teal-soft/20')}>
      {!item.read && <span aria-hidden className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-teal" />}
      <div className="flex items-start gap-1 px-3 py-3 sm:px-4">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="min-w-0 flex-1 rounded-control text-left focus-visible:outline-2 focus-visible:outline-teal"
        >
          <span className="mb-1.5 flex items-center gap-2 pr-8 text-xs text-slate">
            <time dateTime={item.day}>{formatDay(item.day, locale)}</time>
            <ChevronDownIcon
              aria-hidden
              className={'ml-auto size-4 transition-transform ' + (expanded ? 'rotate-180' : '')}
            />
          </span>
          <span
            className={
              'flex items-baseline justify-between gap-2 text-sm tracking-tight ' +
              (item.read ? 'font-medium' : 'font-semibold')
            }
          >
            <span className="min-w-0 break-words">{priceAt < 0 ? item.title : item.title.slice(0, priceAt)}</span>
            {priceAt >= 0 && (
              <span className="shrink-0 font-bold tabular-nums">{item.title.slice(priceAt + 3)}</span>
            )}
          </span>
          <span className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm whitespace-pre-line text-slate">
            {statusAt < 0 ? (
              item.body
            ) : (
              <>
                <span>{item.body.slice(0, statusAt)}</span>
                <span className="rounded-full bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal">
                  {item.body.slice(statusAt + 3)}
                </span>
              </>
            )}
          </span>
        </button>
        {!item.read ? (
          <button
            type="button"
            className="group absolute top-1.5 right-2 grid size-7 place-items-center rounded-full text-teal hover:bg-teal-soft"
            disabled={pending}
            aria-label={t('mark') + ' · ' + item.title}
            title={t('mark')}
            onClick={onRead}
          >
            <span className="size-2 rounded-full bg-teal group-hover:hidden" />
            <CheckIcon className="hidden size-4 group-hover:block" />
          </button>
        ) : (
          <span className="absolute top-3 right-2 grid w-7 place-items-center text-slate" title={t('read')}>
            <CheckIcon aria-label={t('read')} className="size-4" />
          </span>
        )}
      </div>
      {expanded && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 pb-4 text-xs sm:px-4">
          <Link
            href={item.target}
            target={panel ? '_blank' : undefined}
            rel="noopener"
            onClick={() => {
              if (!item.read) onRead();
            }}
            className="inline-flex items-center gap-1.5 rounded-control bg-teal px-3 py-2 font-medium text-white"
          >
            {action}
            {panel ? (
              <>
                <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
                <span className="sr-only">{t('newTab')}</span>
              </>
            ) : (
              <ArrowRightIcon className="size-4" />
            )}
          </Link>
          {!item.read && (
            <button
              type="button"
              disabled={pending}
              className="flex items-center gap-1 py-2 font-medium text-teal hover:underline"
              onClick={onRead}
            >
              <CheckIcon className="size-4" />
              {t('mark')}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Inbox({ panel = false }: { panel?: boolean }) {
  const t = useTranslations('Notifications');
  const { user } = useAuth();
  const client = useQueryClient();
  const [view, setView] = useState<'all' | 'unread' | 'settings'>('all');
  const [kind, setKind] = useState<Filter>('all');
  const feed = useInbox(kind, view === 'unread');
  const all = useInbox();
  const unread = all.data?.pages[0].unread ?? 0;
  const latest = all.data?.pages[0].items[0]?.id;
  const rows = feed.data?.pages.flatMap((p) => p.items) ?? [];
  const mark = useMutation({
    mutationFn: (body: { id: string } | { through: string }) => apiClient.patch('/notifications/read', body),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications', user?.id, 'feed'] }),
  });
  const selectType = (next: Filter) => {
    setKind(next);
    if (view === 'settings') setView('all');
  };
  const typePicker = (
    <select
      aria-label={t('type')}
      value={kind}
      onChange={(e) => selectType(e.target.value as Filter)}
      className="max-w-full min-w-0 rounded-control border border-line bg-surface px-2 py-1.5 text-sm font-medium text-foreground"
    >
      <option value="all">{t('allTypes')}</option>
      {categories.map((key) => (
        <option key={key} value={key}>
          {t(key)}
        </option>
      ))}
    </select>
  );
  const settings = (
    <button
      type="button"
      aria-pressed={view === 'settings'}
      onClick={() => setView(view === 'settings' ? 'all' : 'settings')}
      className={button + ' gap-2 text-sm font-medium ' + (view === 'settings' ? 'bg-teal-soft' : '')}
    >
      <AdjustmentsHorizontalIcon className="size-5" />
      {t('settings')}
    </button>
  );
  return (
    <div
      className={
        panel ? 'flex min-h-0 flex-1 flex-col' : 'grid items-start gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]'
      }
    >
      {!panel && (
        <aside className="hidden rounded-2xl border border-line bg-surface p-3 lg:block">
          <h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate">{t('type')}</h2>
          {(['all', ...categories] as const).map((key) => {
            const Icon = key === 'all' ? InboxIcon : icons[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => selectType(key)}
                aria-pressed={kind === key && view !== 'settings'}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium hover:bg-ink-2/5 aria-pressed:bg-teal-soft aria-pressed:text-teal"
              >
                <Icon className="size-5" />
                {key === 'all' ? t('allTypes') : t(key)}
              </button>
            );
          })}
          <div className="mt-3 border-t border-line pt-2">{settings}</div>
        </aside>
      )}
      <div className={panel ? 'flex min-h-0 flex-1 flex-col' : 'min-w-0'}>
        <div
          className={
            'flex flex-wrap items-center justify-between gap-2 ' +
            (panel ? 'border-b border-line bg-surface px-4 py-3' : 'mb-4')
          }
        >
          <div className="flex rounded-full border border-line bg-surface p-1">
            {(['all', 'unread'] as const).map((tab) => (
              <button
                type="button"
                key={tab}
                aria-pressed={view === tab}
                onClick={() => setView(tab)}
                className="rounded-full px-3 py-1.5 text-sm font-medium text-slate aria-pressed:bg-teal aria-pressed:text-white"
              >
                {t(tab)}
                {tab === 'unread' && unread > 0 && <span className="ml-1.5 text-xs tabular-nums">{unread}</span>}
              </button>
            ))}
          </div>
          <div className={panel ? '' : 'lg:hidden'}>{settings}</div>
          {!panel && view !== 'settings' && unread > 0 && latest && (
            <button
              className={button + ' gap-1 text-sm font-medium'}
              disabled={mark.isPending}
              onClick={() => mark.mutate({ through: latest })}
            >
              <CheckIcon className="size-4" />
              {t('markAll')}
            </button>
          )}
        </div>
        <div
          className={panel ? 'min-h-0 flex-1 overflow-y-auto bg-background px-4 pb-5' : 'min-w-0'}
          key={view + '-' + kind}
        >
          {view === 'settings' ? (
            <div className="mt-4">
              <PreferencesPanel panel={panel} />
            </div>
          ) : (
            <>
              <div className={panel ? 'flex flex-wrap items-center justify-between gap-1 pt-4' : 'mb-4 lg:hidden'}>
                {typePicker}
                {panel && unread > 0 && latest && (
                  <button
                    className={button + ' gap-1 text-xs font-medium'}
                    disabled={mark.isPending}
                    onClick={() => mark.mutate({ through: latest })}
                  >
                    <CheckIcon className="size-4" />
                    {t('markAll')}
                  </button>
                )}
              </div>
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
              {feed.isSuccess && !rows.length && (
                <div className="mt-4 rounded-2xl border border-line bg-surface px-6 py-12 text-center">
                  <BellIcon className="mx-auto mb-3 size-8 text-teal" />
                  <p className="font-semibold">
                    {t(kind !== 'all' ? 'noMatches' : view === 'unread' ? 'caughtUp' : 'empty')}
                  </p>
                  {kind !== 'all' || view === 'unread' ? (
                    <button
                      className={button + ' mt-2 text-sm'}
                      onClick={() => {
                        setKind('all');
                        setView('all');
                      }}
                    >
                      {t('reset')}
                    </button>
                  ) : (
                    <Link
                      className={button + ' mt-2 text-sm'}
                      href="/my-products"
                      target={panel ? '_blank' : undefined}
                      rel="noopener"
                    >
                      {t('products')}
                    </Link>
                  )}
                </div>
              )}
              <div className={'grid items-start gap-4 ' + (panel ? 'mt-4' : 'sm:grid-cols-2')}>
                {categories.map((category) => {
                  const items = rows.filter((r) => r.kind === category);
                  if (!items.length) return null;
                  const Icon = icons[category];
                  return (
                    <section
                      key={category}
                      aria-label={t(category)}
                      className={
                        'min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm ' +
                        (!panel && (kind !== 'all' || rows.every((r) => r.kind === category))
                          ? 'sm:col-span-2'
                          : '')
                      }
                    >
                      <h2 className="flex items-center gap-2.5 border-b border-line px-4 py-3 text-sm font-semibold">
                        <span className={'grid size-8 place-items-center rounded-xl ' + accents[category]}>
                          <Icon className="size-5" />
                        </span>
                        {t(category)}
                      </h2>
                      <ul className="divide-y divide-line">
                        {items.map((item) => (
                          <AlertRow
                            key={item.id}
                            item={item}
                            panel={panel}
                            pending={mark.isPending}
                            onRead={() => mark.mutate({ id: item.id })}
                          />
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
              {feed.hasNextPage && (
                <button
                  className={button + ' mt-4 w-full text-sm'}
                  disabled={feed.isFetchingNextPage}
                  onClick={() => void feed.fetchNextPage()}
                >
                  {t('more')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {panel && (
        <Link
          href="/notifications"
          target="_blank"
          rel="noopener"
          className="flex shrink-0 items-center justify-center gap-2 border-t border-line bg-surface p-4 text-sm font-semibold text-teal hover:bg-teal-soft"
        >
          {t('seeAll')}
          <span className="sr-only">{t('newTab')}</span>
          <ArrowTopRightOnSquareIcon className="size-4" />
        </Link>
      )}
    </div>
  );
}

export function NotificationBell() {
  const t = useTranslations('Notifications');
  const [open, setOpen] = useState(false);
  const count = useUnreadCount();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('title') + ' · ' + t('count', { n: count })}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="grid size-9 place-items-center rounded-full hover:bg-teal-soft"
      >
        <BellIcon className="size-6" />
      </button>
      <Dialog open={open} onClose={setOpen} className="relative z-[80]">
        <DialogBackdrop
          transition
          className="fixed inset-0 bg-black/35 transition-opacity data-closed:opacity-0"
        />
        <DialogPanel
          transition
          className="fixed inset-y-0 right-0 flex w-full max-w-[30rem] flex-col bg-surface text-foreground shadow-xl transition-transform duration-200 data-closed:translate-x-full motion-reduce:transition-none"
        >
          <div className="flex items-center justify-between px-5 pt-5">
            <DialogTitle className="flex items-center gap-2 text-xl font-semibold">
              <BellIcon className="size-6 text-teal" />
              {t('title')}
            </DialogTitle>
            <button type="button" className={button} aria-label={t('close')} onClick={() => setOpen(false)}>
              <XMarkIcon className="size-6" />
            </button>
          </div>
          <Inbox panel />
        </DialogPanel>
      </Dialog>
    </>
  );
}
export function NotificationsPage() {
  const t = useTranslations('Notifications');
  return (
    <AccountShell title={t('title')} icon={<BellIcon className="size-7 text-teal" />}>
      <Inbox />
    </AccountShell>
  );
}
