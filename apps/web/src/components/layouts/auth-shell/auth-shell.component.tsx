'use client';

import { useEffect } from 'react';
import { ArrowLeftIcon } from '@heroicons/react/20/solid';
import { HeartIcon, QueueListIcon, ReceiptPercentIcon, TagIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { AppLogo } from '@smetka/ui';

import { Link } from '@/i18n/navigation';
import { ThemeToggleButton } from '@/components/buttons/theme-toggle-button/theme-toggle-button.component';
import { LanguageSwitcher } from '@/components/navigation/language-switcher/language-switcher.component';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { RECEIPTS_ENABLED, SIGNUP_ENABLED } from '@/utils/constants/features.constants';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { authHref } from '@/utils/helpers/return-to.helpers';

import type { IAuthShellProps } from './auth-shell.types';

const FEATURES = [
  ...(RECEIPTS_ENABLED ? [{ key: 'receipts', Icon: ReceiptPercentIcon } as const] : []),
  { key: 'lists', Icon: QueueListIcon },
  { key: 'save', Icon: HeartIcon },
  { key: 'promo', Icon: TagIcon },
] as const;

// log in and sign up: the form on the page's own background (with the way
// back to the site, language and theme), and on wide screens a panel in the
// page's inverse colors (dark on light, light on dark) with what an account
// gives you. Tabs switch between the two pages.
export const AuthShell = ({ mode, returnTo, children }: IAuthShellProps) => {
  const t = useTranslations('Auth');
  const showTabs = SIGNUP_ENABLED && (mode === 'login' || mode === 'signup');

  // counted here: Umami drops these pages' own page views (UNTRACKED_PATHS)
  useEffect(() => {
    if (mode === 'login' || mode === 'signup') AnalyticsServices.track(AnalyticsEventEnum.AuthPage, { page: mode });
  }, [mode]);

  return (
    <div className="flex min-h-screen flex-col bg-background lg:flex-row">
      <div className="flex flex-1 flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-control text-ink-2 focus-visible:outline-2 focus-visible:outline-teal"
          >
            <AppLogo className="h-7 w-auto" />
            <span className="font-brand text-xl font-semibold">Сметка</span>
          </Link>
          <div className="flex items-center gap-1">
            <LanguageSwitcher />
            <ThemeToggleButton />
          </div>
        </div>

        <main className="flex flex-1 items-center justify-center px-4 pt-4 pb-12 sm:px-8">
          <div className="w-full max-w-md">
            <div className="rounded-card border border-line bg-surface p-6 shadow-sm sm:p-8">
              {showTabs ? (
              <nav aria-label={t('tabsLabel')} className="grid grid-cols-2 gap-1 rounded-control bg-background p-1 text-sm font-medium">
                {(['login', 'signup'] as const).map((m) => (
                  <Link
                    key={m}
                    href={authHref(m === 'login' ? '/login' : '/signup', returnTo)}
                    aria-current={mode === m ? 'page' : undefined}
                    className={`rounded-control px-3 py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-teal ${
                      mode === m ? 'bg-surface text-foreground shadow-sm' : 'text-slate hover:text-foreground'
                    }`}
                  >
                    {t(m === 'login' ? 'tabLogin' : 'tabSignup')}
                  </Link>
                ))}
              </nav>
              ) : null}

              <h1 className={`${showTabs ? 'mt-6' : ''} text-2xl font-semibold tracking-tight text-foreground`}>
                {t(`${mode}Title`)}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate">{t(RECEIPTS_ENABLED && (mode === 'login' || mode === 'signup') ? `${mode}SubtitleReceipts` : `${mode}Subtitle`)}</p>

              <div className="mt-6">{children}</div>
            </div>

            {showTabs ? (
            <p className="mt-6 text-center text-sm text-slate">
              {t(mode === 'login' ? 'noAccount' : 'haveAccount')}{' '}
              <Link
                href={authHref(mode === 'login' ? '/signup' : '/login', returnTo)}
                className="font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal"
              >
                {t(mode === 'login' ? 'tabSignup' : 'tabLogin')}
              </Link>
            </p>
            ) : null}
            <p className={`${showTabs ? 'mt-3' : 'mt-6'} text-center`}>
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-sm text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
              >
                <ArrowLeftIcon aria-hidden className="size-4" />
                {t('backToSite')}
              </Link>
            </p>
          </div>
        </main>
      </div>

      <aside className="relative hidden overflow-hidden bg-foreground text-background lg:flex lg:w-[44%] lg:flex-col lg:justify-center lg:px-14 lg:py-14">
        {/* soft color blobs; normal blending, since the panel is dark or light with the theme */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <span className="absolute -top-10 -left-16 block size-96 rounded-full bg-teal opacity-25 blur-3xl" />
          <span className="absolute -right-16 -bottom-10 block size-96 rounded-full bg-amber opacity-20 blur-3xl" />
        </div>
        <div className="relative max-w-md">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-teal">{t('panelEyebrow')}</p>
          <p className="mt-4 text-3xl leading-snug font-semibold">{t('panelTitle')}</p>
          <ul className="mt-10 flex flex-col gap-6">
            {FEATURES.map(({ key, Icon }) => (
              <li key={key} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-teal text-paper">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span>
                  <span className="block font-medium">{t(`feature.${key}.title`)}</span>
                  <span className="mt-0.5 block text-sm leading-relaxed opacity-75">{t(`feature.${key}.text`)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-12 font-mono text-xs tracking-[0.14em] opacity-60">{t('panelFooter')}</p>
        </div>
      </aside>
    </div>
  );
};
