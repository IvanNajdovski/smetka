'use client';

import { useEffect } from 'react';
import { ArrowLeftIcon } from '@heroicons/react/20/solid';
import { Skeleton } from '@smetka/ui';
import { useTranslations } from 'next-intl';

import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/context/auth/useAuth.hook';

import { authHref } from '@/utils/helpers/return-to.helpers';

import { ACCOUNT_TABS } from './account-shell.constants';
import type { IAccountShellProps } from './account-shell.types';

// every account page (My products, Receipts, a receipt): the tabs between
// them, the title, and the guard: logged out goes to the login page, and
// nothing renders until the session is known
export const AccountShell = ({ title, icon, description, actions, back, children }: IAccountShellProps) => {
  const t = useTranslations('Account');
  const router = useRouter();
  const pathname = usePathname();
  const { isHydrated, isUserLoading, isAuthenticated, accessToken } = useAuth();

  const isResolvingAuth = !isHydrated || (Boolean(accessToken) && isUserLoading);

  useEffect(() => {
    if (!isResolvingAuth && !isAuthenticated) router.push(authHref('/login', pathname));
  }, [isResolvingAuth, isAuthenticated, router, pathname]);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <nav aria-label={t('tabsLabel')} className="border-b border-line">
        <ScrollRow label={t('tabsLabel')} currentPath={pathname} fadeClass="from-background">
          {ACCOUNT_TABS.map((tab) => {
            const isCurrent = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`block whitespace-nowrap border-b-2 focus-visible:-outline-offset-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal ${
                    isCurrent ? 'border-teal text-foreground' : 'border-transparent text-slate hover:text-foreground'
                  }`}
                >
                  {t(tab.labelKey)}
                </Link>
              </li>
            );
          })}
        </ScrollRow>
      </nav>
      {back ? (
        <Link href={back.href} className="mt-5 inline-flex items-center gap-1 text-sm text-slate hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          {back.label}
        </Link>
      ) : null}
      <div className="mt-4 mb-6 flex flex-wrap items-end justify-between gap-3 sm:mt-5 sm:mb-8 sm:gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {icon}
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
            {description ? <p className="mt-1 text-sm text-slate">{description}</p> : null}
          </div>
        </div>
        {actions}
      </div>
      {isResolvingAuth || !isAuthenticated ? <Skeleton className="h-96 rounded-card" /> : children}
    </section>
  );
};
