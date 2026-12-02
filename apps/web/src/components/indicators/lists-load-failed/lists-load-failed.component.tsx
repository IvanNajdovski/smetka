'use client';

import { useTranslations } from 'next-intl';

import type { IListsLoadFailedProps } from './lists-load-failed.types';

// the account's lists didn't load: say so and offer Retry, instead of a
// skeleton that never ends
export const ListsLoadFailed = ({ onRetry, className = '' }: IListsLoadFailedProps) => {
  const t = useTranslations('ShoppingList');
  return (
    <div
      role="alert"
      className={`flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-6 py-12 text-center ${className}`}
    >
      <p className="text-sm text-danger">{t('loadFailed')}</p>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-ink-2/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
      >
        {t('retry')}
      </button>
    </div>
  );
};
