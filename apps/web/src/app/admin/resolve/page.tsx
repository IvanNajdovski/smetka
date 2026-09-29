'use client';

import { useState } from 'react';

import { useCatalogCategoriesQuery, useChainsQuery, useUnresolvedProductsQuery } from '@/api/queries/admin/admin.queries';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { UnresolvedProductCard } from '@/components/cards/unresolved-product-card/unresolved-product-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';

const PAGE_SIZE = 30;

const ResolvePage = () => {
  const [kind, setKind] = useState<'brand' | 'saleType'>('brand');
  const [categoryId, setCategoryId] = useState('');
  const [chainId, setChainId] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const debouncedSearch = useDebounce(search, 300);
  const categoriesQuery = useCatalogCategoriesQuery();
  const chainsQuery = useChainsQuery();
  const unresolvedQuery = useUnresolvedProductsQuery({
    kind,
    categoryId: categoryId || undefined,
    chainId: chainId || undefined,
    search: debouncedSearch || undefined,
    limit,
  });

  const resetPaging = () => setLimit(PAGE_SIZE);

  return (
    <AdminShell title="Resolve" wide>
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-foreground">Resolve</h1>
        <p className="mt-1 text-sm text-slate">
          Listings still undetermined on brand or sale type — see <code>brandStatus</code>/<code>saleType</code>{' '}
          on <code>silver_products</code>. &quot;Needs brand&quot; surfaces rows with a real brand-looking hint
          first (e.g. a producer name the ingest pass spotted but couldn&apos;t resolve to an existing brand).
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border border-ink-2/20 bg-surface p-0.5">
          <button
            type="button"
            onClick={() => {
              setKind('brand');
              resetPaging();
            }}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              kind === 'brand' ? 'bg-teal text-paper' : 'text-slate hover:text-foreground'
            }`}
          >
            Needs brand
          </button>
          <button
            type="button"
            onClick={() => {
              setKind('saleType');
              resetPaging();
            }}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              kind === 'saleType' ? 'bg-teal text-paper' : 'text-slate hover:text-foreground'
            }`}
          >
            Needs sale type
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            resetPaging();
          }}
          placeholder="Search raw listing or brand hint…"
          className="w-72 rounded-md border border-ink-2/20 bg-surface px-3 py-2 text-sm text-foreground focus:border-teal focus:outline-none"
        />
        <select
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value);
            resetPaging();
          }}
          className="rounded-md border border-ink-2/20 bg-surface px-2 py-2 text-sm text-foreground"
        >
          <option value="">All categories</option>
          {(categoriesQuery.data ?? []).map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <select
          value={chainId}
          onChange={(e) => {
            setChainId(e.target.value);
            resetPaging();
          }}
          className="rounded-md border border-ink-2/20 bg-surface px-2 py-2 text-sm text-foreground"
        >
          <option value="">All chains</option>
          {(chainsQuery.data ?? []).map((chain) => (
            <option key={chain.id} value={chain.id}>
              {chain.name}
            </option>
          ))}
        </select>
      </div>

      {unresolvedQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : unresolvedQuery.data && unresolvedQuery.data.length > 0 ? (
        <div className="space-y-3">
          {unresolvedQuery.data.map((product) => (
            <UnresolvedProductCard key={product.id} product={product} kind={kind} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate">Nothing left to resolve for these filters.</p>
      )}

      {unresolvedQuery.data && unresolvedQuery.data.length >= limit ? (
        <div className="mt-6 flex justify-center">
          <ActionButton variant="neutral" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
            Load more
          </ActionButton>
        </div>
      ) : null}
    </AdminShell>
  );
};

export default ResolvePage;
