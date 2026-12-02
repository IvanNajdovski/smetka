'use client';

import { ClipboardDocumentListIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// the header's way to the shopping list, for everyone: an icon with how
// many lines are left to buy (a word beside it from `sm` up)
export const ListLinkButton = () => {
  const t = useTranslations('ShoppingList');
  const { items, isHydrated } = useShoppingList();
  const left = items.filter((i) => !i.checked).length;

  return (
    <Link
      href="/list"
      aria-label={left > 0 ? t('headerLinkCount', { count: left }) : t('title')}
      className="relative inline-flex h-9 items-center gap-1.5 rounded-control px-2 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      <ClipboardDocumentListIcon aria-hidden className="size-5" />
      <span className="hidden sm:inline">{t('title')}</span>
      {isHydrated && left > 0 ? (
        <span
          aria-hidden
          className="absolute -top-0.5 left-5 flex h-4 min-w-4 items-center justify-center rounded-full bg-teal px-1 text-[10px] font-semibold text-paper tabular-nums sm:static sm:h-5 sm:min-w-5 sm:text-xs"
        >
          {left}
        </span>
      ) : null}
    </Link>
  );
};
