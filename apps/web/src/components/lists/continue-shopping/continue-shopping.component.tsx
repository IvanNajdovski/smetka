'use client';

import { useState } from 'react';
import { ShoppingCartIcon, XMarkIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { EndShoppingCard } from '@/components/cards/end-shopping-card/end-shopping-card.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { Link } from '@/i18n/navigation';

// An unfinished trip, back in one tap (docs/shopping-flow.md, section 1):
// "Continue shopping · 7 of 17" on the home page and the lists page, opening
// /shop; its ✕ ends the trip, once confirmed. Only for signed-in users with an active trip (the context's newest).
export const ContinueShopping = ({ className = '' }: { className?: string }) => {
  const t = useTranslations('ShoppingList');
  const ts = useTranslations('Shop');
  const { trip, isSaved, deleteList } = useShoppingList();
  // the trip being asked about, so the question never carries over to another
  const [endingId, setEndingId] = useState<string>();
  if (!isSaved || !trip || trip.items.length === 0) return null;
  if (endingId === trip.id)
    return (
      <div className={className}>
        <EndShoppingCard
          onKeep={() => setEndingId(undefined)}
          onEnd={async () => {
            await deleteList(trip.id);
          }}
        />
      </div>
    );
  const done = trip.items.filter((i) => i.checked).length;
  return (
    <div className={`flex items-stretch rounded-card bg-teal text-paper ${className}`}>
      <Link
        href="/shop"
        className="flex min-w-0 flex-1 items-center gap-3 rounded-card px-4 py-3 hover:opacity-95 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-paper"
      >
        <ShoppingCartIcon aria-hidden className="size-5 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {t('continueShopping', { done: String(done), total: String(trip.items.length) })}
          </span>
          <span className="block truncate text-xs opacity-90">{trip.name}</span>
        </span>
      </Link>
      <button
        type="button"
        onClick={() => setEndingId(trip.id)}
        aria-label={ts('endYes')}
        title={ts('endYes')}
        className="flex w-12 shrink-0 items-center justify-center rounded-card hover:opacity-80 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-paper"
      >
        <XMarkIcon aria-hidden className="size-5" />
      </button>
    </div>
  );
};
