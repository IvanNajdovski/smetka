'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { MagnifyingGlassIcon } from '@heroicons/react/20/solid';
import { FormBanner, Skeleton } from '@smetka/ui';

import { useLineSuggestionsQuery, useMatchLineMutation } from '@/api/queries/receipts/receipts.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IReceiptLineSuggestionsProps } from './receipt-line-suggestions.types';

// a line's possible products (an unmatched one, or a matched one being
// changed: its present product isn't offered): the chain's listings whose name
// starts with what the till printed, closest price first. Picking one gives
// the line that product (and teaches the chain's code for next time); a
// listing that isn't in the catalog yet can't be picked. The search box
// looks through the store's products by name when no suggestion fits.
export const ReceiptLineSuggestions = ({ receiptId, line, onMatched }: IReceiptLineSuggestionsProps) => {
  const t = useTranslations('Receipts');
  const locale = useLocale();
  const localName = useLocalName();
  const [query, setQuery] = useState('');
  const search = useDebounce(query.trim(), 300);
  const isSearch = search.length >= 2;
  const { data: found, isLoading, isError, isFetching } = useLineSuggestionsQuery(
    receiptId,
    line.id,
    true,
    isSearch ? search : undefined,
  );
  const data = found?.filter((s) => !line.goldProductId || s.goldProductId !== line.goldProductId);
  const match = useMatchLineMutation(receiptId);

  const searchBox = (
    <label className="relative block">
      <span className="sr-only">{t('searchStore')}</span>
      <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-slate" />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('searchStorePlaceholder')}
        className="w-full rounded-control border border-line bg-surface py-2 pr-3 pl-8 text-sm text-foreground placeholder:text-slate focus-visible:outline-2 focus-visible:outline-teal"
      />
    </label>
  );

  if (isLoading) return <Skeleton className="h-24 rounded-card" />;
  if (isError) {
    return (
      <div className="flex flex-col gap-2">
        {searchBox}
        <FormBanner tone="error">{t('suggestionsFailed')}</FormBanner>
      </div>
    );
  }
  if (!data?.length) {
    return (
      <div className="flex flex-col gap-2">
        {searchBox}
        <p className="text-sm text-slate">{isSearch ? t('noSearchMatch', { q: search }) : t('noSuggestions')}</p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-2 ${isFetching ? 'opacity-70' : ''}`}>
      {searchBox}
      <p className="text-xs font-medium text-slate">{isSearch ? t('resultsFor', { q: search }) : t('suggestions')}</p>
      {match.isError ? (
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(match.error, t('pickFailed'))}</FormBanner>
      ) : null}
      <ul className="flex flex-col divide-y divide-line rounded-card border border-line">
        {data.map((s) => {
          const name = s.productName ? localName({ mk: s.productName, en: s.productNameEn }) : s.rawString;
          const canPick = Boolean(s.goldProductId);
          return (
            <li key={s.silverProductId} className="flex items-center gap-3 p-2.5">
              <div className="size-11 shrink-0 overflow-hidden rounded-control bg-photo">
                {s.productImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveThumbUrl(s.productImageUrl)}
                    alt=""
                    className="size-full object-contain mix-blend-multiply"
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm text-foreground">{name}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate">
                  {s.latestPrice != null ? <span>{formatDenars(s.latestPrice, locale)}</span> : null}
                  {s.priceMatches ? (
                    <span className="rounded-chip bg-teal-soft px-1.5 py-0.5 font-medium text-teal">
                      {t('samePrice')}
                    </span>
                  ) : null}
                  {!canPick ? <span>{t('notInCatalog')}</span> : null}
                </p>
              </div>
              {s.goldProductId && (
                <ProductActions
                  details={{ name: s.productName, nameEn: s.productNameEn, imageUrl: s.productImageUrl }}
                  goldProductId={s.goldProductId}
                  name={name}
                />
              )}
              <button
                type="button"
                disabled={!canPick || match.isPending}
                onClick={() =>
                  match.mutate({ lineId: line.id, silverProductId: s.silverProductId }, { onSuccess: () => onMatched?.() })
                }
                className="shrink-0 rounded-control border border-line px-3 py-1.5 text-sm font-medium text-foreground hover:bg-ink-2/5 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {t('thisOne')}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
