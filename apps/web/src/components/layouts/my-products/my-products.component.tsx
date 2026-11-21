'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeftIcon } from '@heroicons/react/20/solid';

import { useAuth } from '@/context/auth/useAuth.hook';

import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';

// "My products" (the header's account menu): the products the user follows
// (the heart on a card), each with today's price at every chain; the heart
// unfollows. Logged out goes to the login page.
export const MyProducts = () => {
  const router = useRouter();
  const { isHydrated, isUserLoading, isAuthenticated, accessToken } = useAuth();

  const isResolvingAuth = !isHydrated || (Boolean(accessToken) && isUserLoading);

  useEffect(() => {
    if (!isResolvingAuth && !isAuthenticated) router.push('/login');
  }, [isResolvingAuth, isAuthenticated, router]);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate hover:text-foreground">
        <ArrowLeftIcon aria-hidden className="size-4" />
        Home
      </Link>
      <div className="mt-4 mb-8">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">My products</h1>
        <p className="mt-1 text-sm text-slate">
          What you follow, with today&apos;s price at every chain. Tap the heart on any product to add or remove it.
        </p>
      </div>
      {isResolvingAuth || !isAuthenticated ? (
        <Skeleton className="h-96 rounded-card" />
      ) : (
        <CompareProductList
          followed
          label="My products"
          emptyText="Nothing here yet. Tap the heart on a product to follow it."
        />
      )}
    </section>
  );
};
