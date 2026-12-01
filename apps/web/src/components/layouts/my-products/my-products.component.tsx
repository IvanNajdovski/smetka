'use client';

import { useEffect, useState } from 'react';
import { useMutationState } from '@tanstack/react-query';

import { Link } from '@/i18n/navigation';
import { useToggleFollowMutation, WATCHLIST_TOGGLE_KEY } from '@/api/queries/watchlist/watchlist.queries';

import { ShopNowButton } from '@/components/buttons/shop-now-button/shop-now-button.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';

import { UNDO_SHOWN_MS } from './my-products.constants';
import type { TToggleFollowVariables } from './my-products.types';

// "My products" (the account menu): the products the user follows (the heart
// on a card), each with today's price at every chain, searchable. The heart
// unfollows, and "Undo" follows it again for a few seconds.
export const MyProducts = () => {
  const lastToggle = useMutationState<TToggleFollowVariables | undefined>({
    filters: { mutationKey: WATCHLIST_TOGGLE_KEY, status: 'success' },
    select: (mutation) => mutation.state.variables as TToggleFollowVariables | undefined,
  }).at(-1);
  const { mutate } = useToggleFollowMutation();

  const [dismissed, setDismissed] = useState<TToggleFollowVariables | undefined>(undefined);

  const undo = lastToggle && !lastToggle.follow && lastToggle !== dismissed ? lastToggle : undefined;

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setDismissed(undo), UNDO_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [undo]);

  return (
    <AccountShell
      title="My products"
      description="What you follow, with today's price at every chain. Tap the heart on any product to add or remove it."
      actions={<ShopNowButton />}
    >
      <CompareProductList
        followed
        label="My products"
        emptyText="Nothing here yet. Tap the heart on a product to follow it."
      />
      <p className="mt-6 text-sm text-slate">
        Looking for more?{' '}
        <Link href="/products" className="font-medium text-teal hover:underline">
          Browse all products
        </Link>
      </p>
      {undo ? (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-card bg-ink px-4 py-3 text-sm text-paper shadow-xl sm:inset-x-auto sm:right-6 sm:bottom-6"
        >
          <span>Removed from My products.</span>
          <button
            type="button"
            onClick={() => {
              setDismissed(undo);
              mutate({ goldProductId: undo.goldProductId, follow: true });
            }}
            className="rounded-control px-2 py-1 font-semibold text-paper underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            Undo
          </button>
        </div>
      ) : null}
    </AccountShell>
  );
};
