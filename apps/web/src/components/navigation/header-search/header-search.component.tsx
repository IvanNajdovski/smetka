'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useRef, useState } from 'react';
import type { FocusEvent, FormEvent, KeyboardEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRightIcon, MagnifyingGlassIcon } from '@heroicons/react/20/solid';
import { Skeleton } from '@smetka/ui';

import { Link, useRouter } from '@/i18n/navigation';
import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useTrackSearch } from '@/hooks/use-track-search/use-track-search.hook';
import {
  MIN_SEARCH_LENGTH,
  SEARCH_DEBOUNCE_MS,
} from '@/components/lists/compare-product-list/compare-product-list.constants';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { HEADER_SEARCH_RESULTS } from './header-search.constants';
import type { IHeaderSearchProps } from './header-search.types';

// The header's quick product search: a field whose dropdown shows the first
// matches (photo, name, brand, lowest price) once typing settles (the site's
// 500 ms / 2 letters); a match opens its page, Enter or "All results" opens
// /products?q=… with the full grid. Escape or leaving it closes the dropdown.
export const HeaderSearch = ({ autoFocus = false, onNavigate, className = '' }: IHeaderSearchProps) => {
  const t = useTranslations('Header');
  const locale = useLocale();
  const localName = useLocalName();
  const router = useRouter();
  const [text, setText] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = useDebounce(text.trim(), SEARCH_DEBOUNCE_MS);
  const hasQuery = q.length >= MIN_SEARCH_LENGTH;
  const results = useLandingProductsInfiniteQuery({ q: hasQuery ? q : undefined, enabled: hasQuery });
  const items = (results.data?.pages[0]?.items ?? []).slice(0, HEADER_SEARCH_RESULTS);
  const total = results.data?.pages[0]?.total ?? 0;
  useTrackSearch(hasQuery ? q : undefined, 'header', results.data?.pages[0]?.total, !results.isFetching);

  const done = () => {
    setIsOpen(false);
    setText('');
    inputRef.current?.blur();
    onNavigate?.();
  };
  const allHref = { pathname: '/products', query: { q } } as const;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const term = text.trim();
    if (term.length < MIN_SEARCH_LENGTH) return;
    router.push({ pathname: '/products', query: { q: term } });
    done();
  };
  // closes once focus leaves the field and its dropdown
  const onBlur = (e: FocusEvent<HTMLFormElement>) => {
    // The anchored product popover is rendered in a portal outside this form.
    if (e.relatedTarget instanceof Element && e.relatedTarget.closest('[data-product-menu]')) return;
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOpen(false);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      inputRef.current?.blur();
    }
  };

  const showPanel = isOpen && hasQuery;

  return (
    <form role="search" onSubmit={submit} onBlur={onBlur} onKeyDown={onKeyDown} className={`relative ${className}`}>
      <label className="flex h-9 items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-sm text-foreground focus-within:border-teal focus-within:outline-2 focus-within:outline-teal/30">
        <MagnifyingGlassIcon aria-hidden className="size-4 shrink-0 text-slate" />
        <span className="sr-only">{t('searchLabel')}</span>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => {
            setText(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder={t('searchPlaceholder')}
          aria-expanded={showPanel}
          aria-controls="header-search-results"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent placeholder:text-slate focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
      </label>

      {showPanel ? (
        <div
          id="header-search-results"
          className="absolute top-full right-0 z-50 mt-2 w-full lg:w-[min(26rem,calc(100vw-2rem))] rounded-card border border-line bg-surface p-1.5 shadow-xl shadow-ink/10"
        >
          {results.isLoading ? (
            <div className="flex flex-col gap-1.5 p-1">
              <Skeleton className="h-12 rounded-control" />
              <Skeleton className="h-12 rounded-control" />
              <Skeleton className="h-12 rounded-control" />
            </div>
          ) : items.length === 0 ? (
            <p className="px-3 py-4 text-sm text-slate">{t('searchNoMatch', { q })}</p>
          ) : (
            <>
              <ul>
                {items.map((p) => {
                  const name = localName({ mk: p.name, en: p.nameEn });
                  return (
                    <li key={p.goldProductId} className="flex items-center">
                      <Link
                        href={`/products/${p.goldProductId}`}
                        onClick={done}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-control p-2 hover:bg-background focus-visible:bg-background focus-visible:outline-2 focus-visible:outline-teal"
                      >
                        <span className="size-10 shrink-0 overflow-hidden rounded-control bg-photo">
                          {p.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={resolveThumbUrl(p.imageUrl)}
                              alt=""
                              className="size-full object-contain mix-blend-multiply"
                            />
                          ) : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-sm text-foreground">{name}</span>
                          <span className="block text-xs text-slate">
                            {p.brand ? `${localName({ mk: p.brand.name, en: p.brand.nameEn })} · ` : ''}
                            {t('searchFrom', { amount: formatDenars(p.price, locale) })}
                          </span>
                        </span>
                      </Link>
                      <ProductActions goldProductId={p.goldProductId} name={name} details={p} />
                    </li>
                  );
                })}
              </ul>
              <Link
                href={allHref}
                onClick={done}
                className="mt-1 flex items-center justify-between gap-2 rounded-control border-t border-line px-3 py-2.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
              >
                {t('searchAll', { count: total, q })}
                <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
              </Link>
            </>
          )}
        </div>
      ) : null}
    </form>
  );
};
