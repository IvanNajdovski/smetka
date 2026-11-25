'use client';

import Link from 'next/link';
import { useState } from 'react';

import { useGoldPageQuery } from '@/api/queries/admin/admin-data.queries';
import { useMergeProductsMutation, useSimilarProductsQuery } from '@/api/queries/admin/admin.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IGoldMergeSearchProps } from './gold-merge-search.types';

interface IMergeCandidate {
  id: string;
  name: string;
  detail: string;
}

// "Merge a duplicate into this one": the similar products (name trigrams)
// or a search over gold. The other product's listings, images and barcodes
// move here and it's deleted; Merge asks once more.
export const GoldMergeSearch = ({ goldId }: IGoldMergeSearchProps) => {
  const [search, setSearch] = useState('');
  const [showSimilar, setShowSimilar] = useState(false);
  const [armedId, setArmedId] = useState<string | null>(null);
  const debouncedSearch = useDebounce(search.trim(), 300);
  const searchQuery = useGoldPageQuery({ search: debouncedSearch, limit: 10 }, debouncedSearch.length >= 2);
  const similarQuery = useSimilarProductsQuery(goldId, showSimilar);
  const mergeMutation = useMergeProductsMutation();

  const candidates: IMergeCandidate[] =
    debouncedSearch.length >= 2
      ? (searchQuery.data?.items ?? [])
          .filter((g) => g.id !== goldId)
          .map((g) => ({ id: g.id, name: g.canonicalName, detail: `${g.chainCount} chains · ${g.listingCount} listings` }))
      : showSimilar
        ? (similarQuery.data ?? []).map((c) => ({
            id: c.product.id,
            name: c.product.canonicalName,
            detail: `${Math.round(c.score * 100)}% similar · ${c.product.members.map((m) => m.chainSlug).join(', ')}`,
          }))
        : [];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search gold products…"
          aria-label="Search gold products to merge"
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
        />
        <button type="button" onClick={() => setShowSimilar((v) => !v)} className="text-xs text-teal hover:underline">
          {showSimilar ? 'Hide similar' : 'Similar products'}
        </button>
      </div>
      {similarQuery.isLoading && showSimilar && !debouncedSearch ? <span className="text-xs text-slate">Searching…</span> : null}
      {candidates.length ? (
        <ul className="divide-y divide-line rounded-lg border border-line text-sm">
          {candidates.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
              <span className="min-w-0">
                <Link href={`/admin/gold/${c.id}`} className="text-foreground hover:text-teal hover:underline">
                  {c.name}
                </Link>
                <span className="block text-xs text-slate">{c.detail}</span>
              </span>
              {armedId === c.id ? (
                <span className="flex items-center gap-2">
                  <ActionButton
                    size="sm"
                    variant="approve"
                    loading={mergeMutation.isPending}
                    onClick={() =>
                      mergeMutation.mutate({ keeperProductId: goldId, memberProductIds: [goldId, c.id] }, { onSettled: () => setArmedId(null) })
                    }
                  >
                    Merge here
                  </ActionButton>
                  <button type="button" onClick={() => setArmedId(null)} className="text-xs text-slate hover:text-foreground">
                    Cancel
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => setArmedId(c.id)} className="whitespace-nowrap text-xs text-teal hover:underline">
                  Merge…
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : showSimilar && !similarQuery.isLoading && !debouncedSearch ? (
        <span className="text-xs text-slate">No similar products found.</span>
      ) : null}
      {mergeMutation.error ? (
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(mergeMutation.error, 'Merge failed.')}</FormBanner>
      ) : null}
    </div>
  );
};
