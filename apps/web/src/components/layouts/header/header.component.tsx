'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import { useAuth } from '@/context/auth/useAuth.hook';
import { ACCOUNTS_ENABLED } from '@/utils/constants/features.constants';

import { LinkButton } from '@/components/buttons/link-button/link-button.component';
import { ThemeToggleButton } from '@/components/buttons/theme-toggle-button/theme-toggle-button.component';
import { AppLogo, Skeleton } from '@smetka/ui';
import { LanguageSwitcher } from '@/components/navigation/language-switcher/language-switcher.component';
import { UserMenu } from '@/components/navigation/user-menu/user-menu.component';

export const Header = () => {
  const t = useTranslations('Header');
  const { isAuthenticated, isHydrated, isUserLoading, accessToken, user, clearAccessToken } =
    useAuth();

  // before hydration we can't yet tell logged-in from logged-out (SSR-consistent
  // accessToken is always undefined); once hydrated, a token with no resolved
  // user yet is still "might be logged in" — render a skeleton for both cases
  // rather than flashing "Log in" before /me resolves
  const isResolvingAuth = !isHydrated || (Boolean(accessToken) && isUserLoading);

  return (
    <header className="flex items-center justify-between border-b border-ink-2/10 px-6 py-5 sm:px-10">
      <Link href="/" className="flex items-center gap-2 text-ink-2">
        <AppLogo animated className="h-7 w-auto" />
        <span className="font-brand text-xl font-semibold">Сметка</span>
        <span className="ml-1 hidden border-l border-line pl-3 text-sm text-slate sm:inline">{t('slogan')}</span>
      </Link>
      <div className="flex items-center gap-1">
        <LanguageSwitcher />
        <ThemeToggleButton />
        {!ACCOUNTS_ENABLED ? null : isResolvingAuth ? (
          <Skeleton className="h-9 w-24" />
        ) : isAuthenticated ? (
          user ? (
            <UserMenu email={user.email} onLogout={clearAccessToken} />
          ) : null
        ) : (
          <>
            <LinkButton href="/login" variant="ghost">
              Log in
            </LinkButton>
            <LinkButton href="/signup" variant="secondary">
              Sign up
            </LinkButton>
          </>
        )}
      </div>
    </header>
  );
};
