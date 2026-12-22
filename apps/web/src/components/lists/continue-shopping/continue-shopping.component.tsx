'use client';

import { ShoppingCartIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { Link } from '@/i18n/navigation';

// An unfinished trip, back in one tap (docs/shopping-flow.md, section 1):
// "Continue shopping · 7 of 17" on the home page and the lists page. Only
// for signed-in users with an active (not archived) trip; the newest first.
export const ContinueShopping = ({ className = '' }: { className?: string }) => {
  const t = useTranslations('ShoppingList');
  const { lists, isSaved } = useShoppingList();
  if (!isSaved) return null;
  const trip = lists
    .filter((l) => l.tripSources && !l.archived && l.items.length > 0)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (!trip) return null;
  const done = trip.items.filter((i) => i.checked).length;
  return (
    <Link
      href={`/list/${trip.id}`}
      className={`flex items-center gap-3 rounded-card bg-teal px-4 py-3 text-paper hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${className}`}
    >
      <ShoppingCartIcon aria-hidden className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">
          {t('continueShopping', { done: String(done), total: String(trip.items.length) })}
        </span>
        <span className="block truncate text-xs opacity-90">{trip.name}</span>
      </span>
    </Link>
  );
};
