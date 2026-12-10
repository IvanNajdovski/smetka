'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';
import { authHref } from '@/utils/helpers/return-to.helpers';

import { useAuth } from '@/context/auth/useAuth.hook';
import { ACCOUNTS_ENABLED, SIGNUP_ENABLED } from '@/utils/constants/features.constants';

import { ListLinkButton } from '@/components/buttons/list-link-button/list-link-button.component';
import { ThemeToggleButton } from '@/components/buttons/theme-toggle-button/theme-toggle-button.component';
import { AppLogo, Skeleton } from '@smetka/ui';
import { ChainsMenu } from '@/components/navigation/chains-menu/chains-menu.component';
import { MobileNav } from '@/components/navigation/mobile-nav/mobile-nav.component';
import { LanguageSwitcher } from '@/components/navigation/language-switcher/language-switcher.component';
import { UserMenu } from '@/components/navigation/user-menu/user-menu.component';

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

  return (
    <header className="relative flex items-center justify-between gap-4 border-b border-ink-2/10 px-4 py-4 sm:px-10 sm:py-5">
      <div className="flex min-w-0 items-center gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-ink-2">
          <AppLogo animated className="h-7 w-auto" />
          <span className="font-brand text-xl font-semibold">Сметка</span>
          <span className="ml-1 hidden border-l border-line pl-3 text-sm text-slate lg:inline">{t('slogan')}</span>
        </Link>
        <nav aria-label={t('menu')} className="hidden items-center gap-1 md:flex">
          <ChainsMenu />
          <Link
            href="/brands"
            className="rounded-control px-3 py-2 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('brands')}
          </Link>
          <Link
            href="/companies"
            className="rounded-control px-3 py-2 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('companies')}
          </Link>
          <Link
            href="/products"
            className="rounded-control px-3 py-2 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('products')}
          </Link>
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <LanguageSwitcher />
        <ThemeToggleButton />
        <ListLinkButton />
        {!ACCOUNTS_ENABLED ? null : isResolvingAuth ? (
          <Skeleton className="h-9 w-24" />
        ) : isAuthenticated ? (
          user ? (
            // Scan receipt lives in the account menu
            <UserMenu email={user.email} onLogout={signOut} />
          ) : null
        ) : !SIGNUP_ENABLED ? null : (
          // like the list button beside them (same height, square corners):
          // Log in quiet, Sign up filled; on narrow phones only Log in (its
          // page has a Sign up tab)
          <span className="ml-1 flex items-center gap-1">
            <Link
              href={authHref('/login', pathname)}
              className="inline-flex h-9 items-center rounded-control px-3 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {t('logIn')}
            </Link>
            <Link
              href={authHref('/signup', pathname)}
              className="hidden h-9 items-center rounded-control bg-ink px-4 text-sm font-medium text-paper transition-colors hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:inline-flex"
            >
              {t('signUp')}
            </Link>
          </span>
        )}
        <MobileNav />
      </div>
    </header>
  );
};
