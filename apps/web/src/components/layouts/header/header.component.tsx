'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/20/solid';

import { Link, usePathname } from '@/i18n/navigation';

import { useAuth } from '@/context/auth/useAuth.hook';
import { ACCOUNTS_ENABLED } from '@/utils/constants/features.constants';

import { ListLinkButton } from '@/components/buttons/list-link-button/list-link-button.component';
import { ThemeToggleButton } from '@/components/buttons/theme-toggle-button/theme-toggle-button.component';
import { AppLogo, Skeleton } from '@smetka/ui';
import { ChainsMenu } from '@/components/navigation/chains-menu/chains-menu.component';
import { MobileNav } from '@/components/navigation/mobile-nav/mobile-nav.component';
import { LanguageSwitcher } from '@/components/navigation/language-switcher/language-switcher.component';
import { HeaderSearch } from '@/components/navigation/header-search/header-search.component';
import { GuestMenu } from '@/components/navigation/guest-menu/guest-menu.component';
import { UserMenu } from '@/components/navigation/user-menu/user-menu.component';
import { SeasonLink } from '@/components/navigation/season-link/season-link.component';

export const Header = () => {
  const t = useTranslations('Header');
  const pathname = usePathname();
  const { isAuthenticated, isHydrated, isUserLoading, accessToken, user, signOut } =
    useAuth();

  // before hydration we can't yet tell logged-in from logged-out (SSR-consistent
  // accessToken is always undefined); once hydrated, a token with no resolved
  // user yet is still "might be logged in" — render a skeleton for both cases
  // rather than flashing "Log in" before /me resolves
  const isResolvingAuth = !isHydrated || (Boolean(accessToken) && isUserLoading);
  // below lg the search is an icon that opens a row under the header
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  return (
    <header className="relative flex items-center justify-between gap-4 border-b border-ink-2/10 px-4 py-4 sm:px-10 sm:py-5">
      <div className="@container flex min-w-0 flex-1 items-center gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-ink-2">
          <AppLogo animated className="h-7 w-auto" />
          <span className="sr-only font-brand text-xl font-semibold @[6.25rem]:not-sr-only">Сметка</span>
          <span className="ml-1 hidden border-l border-line pl-3 text-sm text-slate 2xl:inline">{t('slogan')}</span>
        </Link>
        <nav aria-label={t('menu')} className="hidden items-center gap-1 md:flex">
          <ChainsMenu />
          <Link
            href="/companies"
            className="rounded-control px-3 py-2 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('companies')}
          </Link>
          <Link
            href="/brands"
            className="rounded-control px-3 py-2 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('brands')}
          </Link>
          <Link
            href="/products"
            className="rounded-control px-3 py-2 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('products')}
          </Link>
          <SeasonLink className="rounded-control bg-teal-soft px-3 py-2 text-sm font-semibold text-teal transition-colors hover:bg-teal-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal" />
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <HeaderSearch className="mr-1 hidden w-52 lg:block xl:w-72" />
        <button
          type="button"
          onClick={() => setIsSearchOpen((v) => !v)}
          aria-expanded={isSearchOpen}
          aria-label={isSearchOpen ? t('searchClose') : t('searchLabel')}
          className="flex size-9 items-center justify-center rounded-control text-ink-2 hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal lg:hidden"
        >
          {isSearchOpen ? <XMarkIcon aria-hidden className="size-5" /> : <MagnifyingGlassIcon aria-hidden className="size-5" />}
        </button>
        <LanguageSwitcher />
        <ThemeToggleButton />
        <ListLinkButton />
        {!ACCOUNTS_ENABLED ? null : isResolvingAuth ? (
          <Skeleton className="size-9 rounded-lg" />
        ) : isAuthenticated ? (
          user ? (
            // Scan receipt lives in the account menu
            <UserMenu email={user.email} onLogout={signOut} />
          ) : null
        ) : (
          <GuestMenu returnTo={pathname} />
        )}
        <MobileNav />
      </div>
      {isSearchOpen ? (
        <div className="absolute inset-x-0 top-full z-40 border-b border-line bg-background px-4 py-3 sm:px-10 lg:hidden">
          <HeaderSearch autoFocus onNavigate={() => setIsSearchOpen(false)} />
        </div>
      ) : null}
    </header>
  );
};
