'use client';

import { ArrowRightIcon, ArrowTopRightOnSquareIcon, BellAlertIcon } from '@heroicons/react/24/outline';
import type { INotificationPreferences, NotificationKindEnum } from '@smetka/shared-types';
import { useLocale, useTranslations } from 'next-intl';

import {
  useBrowserPushStateQuery,
  useNotificationPreferencesQuery,
  useToggleBrowserPushMutation,
  useUpdateNotificationPreferencesMutation,
} from '@/api/queries/notifications/notifications.queries';
import { NOTIFICATION_KIND_ACCENTS, NOTIFICATION_KIND_ICONS } from '@/components/layouts/notification-inbox/notification-inbox.constants';
import { AlertSwitch } from '@/components/inputs/alert-switch/alert-switch.component';
import { Link } from '@/i18n/navigation';
import type { TLocale } from '@/i18n/routing';
import { BrowserPushStateEnum, NOTIFICATION_KINDS, NOTIFICATION_KIND_KEYS } from '@/utils/constants/notifications.constants';

import type { INotificationPreferencesProps } from './notification-preferences.types';

// the inbox's settings: this browser's push on or off, each kind in the
// inbox (and, with push on, as a pop-up too), links to the product and list settings
export const NotificationPreferences = ({ isPanel }: INotificationPreferencesProps) => {
  const t = useTranslations('Notifications');
  const locale = useLocale() as TLocale;
  const preferences = useNotificationPreferencesQuery();
  const browser = useBrowserPushStateQuery();
  const togglePush = useToggleBrowserPushMutation(preferences.data?.publicKey ?? null, locale);
  const update = useUpdateNotificationPreferencesMutation(locale);

  const data = preferences.data;
  if (!data) {
    return (
      <p role="status" className="p-5">
        {preferences.isError ? t('error') : t('loading')}
      </p>
    );
  }
  const device = browser.data;
  const isOn = device === BrowserPushStateEnum.On;
  const reason =
    device === BrowserPushStateEnum.Unsupported || device === BrowserPushStateEnum.Denied
      ? device
      : !data.publicKey && !isOn
        ? 'unconfigured'
        : null;

  const change = (field: keyof Pick<INotificationPreferences, 'muted' | 'browserMuted'>, kind: NotificationKindEnum, isEnabled: boolean) => {
    const values = data[field];
    update.mutate({ ...data, [field]: isEnabled ? values.filter((value) => value !== kind) : [...values, kind] });
  };

  return (
    <div className="space-y-5">
      <section className="rounded-card border border-teal/20 bg-teal-soft p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-teal">
            <BellAlertIcon aria-hidden className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">{t('browserTitle')}</h3>
            <p className="mt-0.5 text-xs font-medium text-teal">
              {t(reason ? 'unavailable' : isOn ? 'enabled' : device ? 'disabled' : 'loading')}
            </p>
          </div>
          {!reason && device ? (
            <AlertSwitch
              label={t(isOn ? 'disable' : 'enable')}
              checked={isOn}
              disabled={togglePush.isPending}
              onChange={() => togglePush.mutate(!isOn)}
            />
          ) : null}
        </div>
        <p className="mt-3 text-sm leading-relaxed">{reason ? t(reason) : t(isOn ? 'receiving' : 'explain')}</p>
      </section>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{t('inboxTitle')}</h3>
          <span role="status" className="text-xs text-teal">
            {update.isPending ? t('saving') : update.isSuccess ? t('saved') : t('automatic')}
          </span>
        </div>
        {update.isError || togglePush.isError || browser.isError ? (
          <p role="alert" className="mb-3 text-sm text-danger">
            {t('error')}
          </p>
        ) : null}
        <div className={`grid gap-3 ${isPanel ? '' : 'md:grid-cols-2'}`}>
          {NOTIFICATION_KINDS.map((kind) => {
            const Icon = NOTIFICATION_KIND_ICONS[kind];
            const keys = NOTIFICATION_KIND_KEYS[kind];
            const isEnabled = !data.muted.includes(kind);
            return (
              <div key={kind} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-sm">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`grid size-9 shrink-0 place-items-center rounded-card ${isEnabled ? NOTIFICATION_KIND_ACCENTS[kind] : 'bg-ink-2/5 text-slate'}`}
                  >
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <h4 className="flex-1 text-sm font-semibold">{t(keys.label)}</h4>
                  <AlertSwitch
                    label={`${t(keys.label)} · ${t('inbox')}`}
                    checked={isEnabled}
                    disabled={update.isPending}
                    onChange={(value) => change('muted', kind, value)}
                  />
                </div>
                <p className="flex-1 text-sm leading-relaxed text-slate">{t(keys.info)}</p>
                {isOn ? (
                  <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                    <span className="text-xs font-medium">{isEnabled ? t('alsoBrowser') : t('inboxFirst')}</span>
                    <AlertSwitch
                      label={`${t(keys.label)} · ${t('browser')}`}
                      checked={isEnabled && !data.browserMuted.includes(kind)}
                      disabled={!isEnabled || update.isPending}
                      onChange={(value) => change('browserMuted', kind, value)}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
      <nav aria-label={t('manage')} className="divide-y divide-line rounded-card border border-line bg-surface px-4">
        {(['/my-products', '/lists'] as const).map((path) => (
          <Link
            key={path}
            href={path}
            target={isPanel ? '_blank' : undefined}
            rel="noopener"
            className="flex items-center justify-between gap-2 py-4 text-sm font-medium text-teal hover:underline"
          >
            {t(path === '/lists' ? 'listSettings' : 'productSettings')}
            {isPanel ? <ArrowTopRightOnSquareIcon aria-hidden className="size-4 shrink-0" /> : <ArrowRightIcon aria-hidden className="size-4 shrink-0" />}
          </Link>
        ))}
      </nav>
    </div>
  );
};
