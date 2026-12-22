'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Combobox, ComboboxInput, ComboboxOption, ComboboxOptions, Select } from '@headlessui/react';
import { CheckIcon, ChevronDownIcon, MagnifyingGlassIcon, PlusIcon, XMarkIcon } from '@heroicons/react/20/solid';
import { Skeleton } from '@smetka/ui';
import type { ILandingBrandRef } from '@smetka/shared-types';

import {
  useBrandDirectoryInfiniteQuery,
  useLandingProductsInfiniteQuery,
  useProductRowsQuery,
} from '@/api/queries/landing/landing.queries';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IShopProductSearchProps } from './shop-product-search.types';

const FIELD =
  'w-full appearance-none rounded-control border border-line bg-surface py-2 pr-8 pl-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-teal';

// the shopping list's "Add products": the catalog searched by name,
// narrowed by department, category and brand. List changes use the product menu.
export const ShopProductSearch = ({ onDone, initialDepartmentId, has, onToggle, title }: IShopProductSearchProps) => {
  const t = useTranslations('ShopPlan');
  const tl = useTranslations('Shop');
  const locale = useLocale();
  const localName = useLocalName();
  const list = useShoppingList();

  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState<string | undefined>(initialDepartmentId);
  const [categoryId, setCategoryId] = useState<string>();
  const [brand, setBrand] = useState<ILandingBrandRef | null>(null);
  const [brandQuery, setBrandQuery] = useState('');
  const q = useDebounce(query.trim(), 300);
  const brandQ = useDebounce(brandQuery.trim(), 250);

  const nameOf = (n: { name: string; nameEn?: string; nameSq?: string }) => localName({ mk: n.name, en: n.nameEn, sq: n.nameSq });
  // alphabetical in the page's language
  const byName = <T extends { name: string; nameEn?: string; nameSq?: string }>(list: T[]) =>
    [...list].sort((a, b) => nameOf(a).localeCompare(nameOf(b), locale));
  const departments = byName(useProductRowsQuery().data?.rows.map((r) => r.category) ?? []);
  const categories = useProductRowsQuery(departmentId, undefined, Boolean(departmentId)).data;
  const subcategories = byName(
    departmentId && categories?.department?.id === departmentId ? categories.rows.map((r) => r.category) : [],
  );
  const brands = useBrandDirectoryInfiniteQuery(brandQ || undefined, departmentId).data?.pages[0]?.items ?? [];
  const [sort, setSort] = useState<'price' | 'price_desc'>('price');
  // nothing is searched until a name, a department or category, or a brand is given
  const hasFilter = q.length >= 2 || Boolean(departmentId) || Boolean(brand);
  const results = useLandingProductsInfiniteQuery({
    q: q.length >= 2 ? q : undefined,
    departmentId: categoryId ? undefined : departmentId,
    categoryId,
    brandId: brand?.id,
    sort,
    enabled: hasFilter,
  });
  const items = results.data?.pages.flatMap((p) => p.items) ?? [];
  const total = results.data?.pages[0]?.total ?? 0;


  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-foreground">{title ?? t('addTitle')}</p>
        <button
          type="button"
          onClick={onDone}
          className="rounded-control bg-teal px-3 py-1.5 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          {t('addDone')}
        </button>
      </div>

      <label className="relative block">
        <span className="sr-only">{t('searchLabel')}</span>
        <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-slate" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('searchPlaceholder')}
          autoFocus
          className="w-full rounded-control border border-line bg-surface py-2 pr-3 pl-8 text-sm text-foreground placeholder:text-slate focus-visible:outline-2 focus-visible:outline-teal"
        />
      </label>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="relative">
          <Select
            aria-label={t('department')}
            value={departmentId ?? ''}
            onChange={(e) => {
              setDepartmentId(e.target.value || undefined);
              setCategoryId(undefined);
            }}
            className={FIELD}
          >
            <option value="">{t('allDepartments')}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {nameOf(d)}
              </option>
            ))}
          </Select>
          <ChevronDownIcon aria-hidden className="pointer-events-none absolute top-2.5 right-2 size-4 text-slate" />
        </div>
        <div className="relative">
          <Select
            aria-label={t('category')}
            value={categoryId ?? ''}
            onChange={(e) => setCategoryId(e.target.value || undefined)}
            disabled={!departmentId}
            className={`${FIELD} disabled:opacity-50`}
          >
            <option value="">{t('allCategories')}</option>
            {subcategories.map((c) => (
              <option key={c.id} value={c.id}>
                {nameOf(c)}
              </option>
            ))}
          </Select>
          <ChevronDownIcon aria-hidden className="pointer-events-none absolute top-2.5 right-2 size-4 text-slate" />
        </div>
        <Combobox value={brand} onChange={(b: ILandingBrandRef | null) => setBrand(b)} onClose={() => setBrandQuery('')}>
          <div className="relative">
            <ComboboxInput
              aria-label={t('brand')}
              placeholder={t('anyBrand')}
              displayValue={(b: ILandingBrandRef | null) => (b ? localName({ mk: b.name, en: b.nameEn }) : '')}
              onChange={(e) => setBrandQuery(e.target.value)}
              className={FIELD}
            />
            {brand ? (
              <button
                type="button"
                aria-label={t('clearBrand')}
                onClick={() => setBrand(null)}
                className="absolute top-2 right-2 text-slate hover:text-foreground"
              >
                <XMarkIcon aria-hidden className="size-4" />
              </button>
            ) : null}
            <ComboboxOptions
              anchor="bottom start"
              className="z-[60] max-h-64 w-(--input-width) overflow-y-auto rounded-control border border-line bg-surface p-1 shadow-lg empty:invisible"
            >
              {brands.map((b) => (
                <ComboboxOption
                  key={b.id}
                  value={b}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-control px-2.5 py-1.5 text-sm text-foreground data-focus:bg-teal-soft data-focus:text-teal"
                >
                  <span className="truncate">{localName({ mk: b.name, en: b.nameEn })}</span>
                  <span className="shrink-0 text-xs text-slate">{b.productCount}</span>
                </ComboboxOption>
              ))}
            </ComboboxOptions>
          </div>
        </Combobox>
      </div>

      {!hasFilter ? (
        <p className="text-sm text-slate">{t('searchHint')}</p>
      ) : results.isLoading ? (
        <Skeleton className="h-48 rounded-card" />
      ) : items.length === 0 ? (
        <p className="text-sm text-slate">{t('searchNone')}</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate">{t('searchCount', { count: total })}</p>
            <div role="radiogroup" aria-label={t('sortLabel')} className="inline-flex rounded-control border border-line p-0.5 text-xs">
              {(['price', 'price_desc'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={sort === s}
                  onClick={() => setSort(s)}
                  className={`rounded-control px-2.5 py-1 font-medium focus-visible:outline-2 focus-visible:outline-teal ${
                    sort === s ? 'bg-teal text-paper' : 'text-slate hover:text-foreground'
                  }`}
                >
                  {t(s === 'price' ? 'sortCheapest' : 'sortExpensive')}
                </button>
              ))}
            </div>
          </div>
          <ul className={`flex flex-col divide-y divide-line rounded-card border border-line ${results.isFetching ? 'opacity-70' : ''}`}>
            {items.map((p) => {
              const name = localName({ mk: p.name, en: p.nameEn });
              const isOn = (has ?? list.has)(p.goldProductId);
              return (
                <li
                  key={p.goldProductId}
                  className={`flex items-center gap-3 p-2.5 transition-colors ${isOn ? 'bg-teal-soft/50' : ''}`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="size-11 shrink-0 overflow-hidden rounded-control bg-photo">
                      {p.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={resolveThumbUrl(p.imageUrl)} alt="" className="size-full object-contain mix-blend-multiply" />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm text-foreground">{name}</span>
                      <span className="block text-xs text-slate">
                        {p.brand ? `${localName({ mk: p.brand.name, en: p.brand.nameEn })} · ` : ''}
                        {t('from', { amount: formatDenars(p.price, locale) })}
                      </span>
                    </span>
                  </div>
                  {onToggle ? (
                    // /shop: straight onto the trip, or off it again
                    <button
                      type="button"
                      aria-pressed={isOn}
                      aria-label={tl(isOn ? 'removeNamed' : 'addNamed', { name })}
                      onClick={() => onToggle({ id: p.goldProductId, name: p.name, nameEn: p.nameEn, imageUrl: p.imageUrl })}
                      className={`flex size-9 shrink-0 items-center justify-center rounded-control border transition-colors focus-visible:outline-2 focus-visible:outline-teal ${
                        isOn ? 'border-teal bg-teal text-paper' : 'border-line text-teal hover:bg-teal-soft'
                      }`}
                    >
                      {isOn ? <CheckIcon aria-hidden className="size-5" /> : <PlusIcon aria-hidden className="size-5" />}
                    </button>
                  ) : (
                    <ProductActions from="search" details={p} goldProductId={p.goldProductId} name={name} />
                  )}
                </li>
              );
            })}
          </ul>
          {results.hasNextPage ? (
            <button
              type="button"
              onClick={() => void results.fetchNextPage()}
              disabled={results.isFetchingNextPage}
              className="self-center rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background disabled:opacity-50"
            >
              {t('loadMore')}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
};
