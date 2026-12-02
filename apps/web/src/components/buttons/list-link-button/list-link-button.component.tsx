'use client';

import { ShoppingCartIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// the header's way to the shopping list, signed in only: a cart pill with how
// many products are left to buy. It fills teal while the list has products
// (and on the list itself); on phones it's the cart with the count on it.
export const ListLinkButton = () => {
  const t = useTranslations('ShoppingList');
  const pathname = usePathname();
  const { items, isHydrated } = useShoppingList();
  const left = isHydrated ? items.filter((i) => !i.checked).length : 0;
  const isHere = pathname === '/list' || pathname.startsWith('/list/');
  const isFilled = left > 0 || isHere;
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) return null;

  return (
    <Link
      href="/list"
      aria-label={left > 0 ? t('headerLinkCount', { count: left }) : t('headerLink')}
      aria-current={isHere ? 'page' : undefined}
      className={`relative inline-flex h-9 items-center gap-2 rounded-full border text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
        isFilled
          ? 'border-teal/30 bg-teal-soft text-teal hover:border-teal/60'
          : 'border-line bg-surface text-ink-2 hover:border-ink-2/30 hover:text-foreground'
      } w-9 justify-center sm:w-auto sm:justify-start sm:pr-1.5 sm:pl-3 ${left > 0 ? '' : 'sm:pr-3'}`}
    >
      <ShoppingCartIcon aria-hidden className="size-5 shrink-0" />
      <span className="hidden sm:inline">{t('headerLink')}</span>
      {left > 0 ? (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-teal px-1 text-[10px] font-semibold text-paper tabular-nums ring-2 ring-surface sm:static sm:h-6 sm:min-w-6 sm:px-1.5 sm:text-xs sm:ring-0"
        >
          {left}
        </span>
      ) : null}
    </Link>
  );
};
