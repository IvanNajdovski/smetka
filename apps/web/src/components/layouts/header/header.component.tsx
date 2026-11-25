'use client';

import Link from 'next/link';
import { UserRoleEnum } from '@smetka/shared-types';

import { useAuth } from '@/context/auth/useAuth.hook';

import { LinkButton } from '@/components/buttons/link-button/link-button.component';
import { ThemeToggleButton } from '@/components/buttons/theme-toggle-button/theme-toggle-button.component';
import { AppLogo } from '@/components/icons/app-logo/app-logo.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { UserMenu } from '@/components/navigation/user-menu/user-menu.component';

export const Header = () => {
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
        <span className="font-brand text-xl">Сметка</span>
      </Link>
      <div className="flex items-center gap-3">
        <ThemeToggleButton />
        {isResolvingAuth ? (
          <Skeleton className="h-9 w-24" />
        ) : isAuthenticated ? (
          user ? (
            <UserMenu email={user.email} isAdmin={user.role === UserRoleEnum.Admin} onLogout={clearAccessToken} />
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
