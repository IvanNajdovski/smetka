'use client';

import Link from 'next/link';

import { useAuth } from '@/context/auth/useAuth.hook';

import { LinkButton } from '@/components/buttons/link-button/link-button.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';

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
      <Link href="/" className="font-semibold tracking-tight text-ink-2">
        Сметка
      </Link>
      <div className="flex items-center gap-3">
        {isResolvingAuth ? (
          <Skeleton className="h-9 w-24" />
        ) : isAuthenticated ? (
          <>
            {user ? <span className="hidden text-sm text-slate sm:inline">{user.email}</span> : null}
            <button
              type="button"
              onClick={clearAccessToken}
              className="text-sm font-medium text-foreground transition-colors hover:text-teal"
            >
              Log out
            </button>
          </>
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
