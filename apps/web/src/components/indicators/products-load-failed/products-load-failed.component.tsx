'use client';

import { useTranslations } from 'next-intl';

import type { IProductsLoadFailedProps } from './products-load-failed.types';

// products (or what `text` names) didn't load: say so and offer another
// try, instead of an empty row
export const ProductsLoadFailed = ({ onRetry, text }: IProductsLoadFailedProps) => {
  const t = useTranslations('ProductsPage');
  const tc = useTranslations('Common');
  return (
    <div role="alert" className="flex flex-col items-start gap-1">
      <p className="text-slate">{text ?? t('unavailable')}</p>
      <button
        type="button"
        onClick={onRetry}
        className="py-1 text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
      >
        {tc('retry')}
      </button>
    </div>
  );
};
