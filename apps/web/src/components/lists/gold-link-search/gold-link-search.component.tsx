'use client';

import Link from 'next/link';
import { useState } from 'react';

import { useGoldLinkCheckQuery, useLinkGoldListingMutation, useSilverPageQuery } from '@/api/queries/admin/admin-data.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { sizeText } from '@/utils/helpers/admin-data.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IGoldLinkSearchProps } from './gold-link-search.types';

// "Link a listing": search silver (any name, barcode or chain code), pick
// one, read what the link changes (a size or brand that differs, the
// product it leaves), then link. A listing that is its product's only one
// can't move: merging the products is the move for that.
export const GoldLinkSearch = ({ goldId }: IGoldLinkSearchProps) => {
  const [search, setSearch] = useState('');
  const [pickedId, setPickedId] = useState<string | undefined>(undefined);
  const debouncedSearch = useDebounce(search.trim(), 300);
  const resultsQuery = useSilverPageQuery({ search: debouncedSearch, limit: 10 }, debouncedSearch.length >= 2);
  const checkQuery = useGoldLinkCheckQuery(goldId, pickedId);
  const linkMutation = useLinkGoldListingMutation();

  const results = (resultsQuery.data?.items ?? []).filter((r) => r.goldProductId !== goldId);
  const picked = results.find((r) => r.id === pickedId);
  const check = checkQuery.data;

  return (
    <div className="flex flex-col gap-2">
      <input
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPickedId(undefined);
        }}
        placeholder="Search listings to link…"
        aria-label="Search listings to link"
        className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20"
      />
      {debouncedSearch.length >= 2 && !pickedId ? (
        resultsQuery.isLoading ? (
          <span className="text-xs text-slate">Searching…</span>
        ) : results.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line text-sm">
            {results.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setPickedId(r.id)} className="w-full px-3 py-1.5 text-left hover:bg-ink-2/5">
                  <span className="text-xs font-medium text-slate">{r.chainName}</span> <span className="text-foreground">{r.rawString}</span>
                  <span className="block text-xs text-slate">
                    {[r.brandName, sizeText(r.sizeValue, r.sizeUnit, r.packageSize), r.goldName ? `in ${r.goldName}` : 'not in gold']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-xs text-slate">No other listing matches.</span>
        )
      ) : null}
      {picked ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
          <div>
            <span className="text-xs font-medium text-slate">{picked.chainName}</span> <span className="font-medium text-foreground">{picked.rawString}</span>
          </div>
          {checkQuery.isLoading ? <span className="text-xs text-slate">Checking…</span> : null}
          {check?.fromGoldId ? (
            <span className="text-xs text-slate">
              Leaves{' '}
              <Link href={`/admin/gold/${check.fromGoldId}`} className="text-teal hover:underline">
                {check.fromGoldName}
              </Link>
            </span>
          ) : null}
          {check?.warnings.map((w) => (
            <span key={w} className="text-xs text-amber">
              {w}
            </span>
          ))}
          {check?.needsMerge ? (
            <span className="text-xs text-danger">It is the only listing of its product: merge that product into this one instead (below).</span>
          ) : null}
          <div className="flex items-center gap-2">
            <ActionButton
              size="sm"
              variant="approve"
              disabled={!check || check.needsMerge}
              loading={linkMutation.isPending}
              onClick={() =>
                linkMutation.mutate(
                  { goldId, silverId: picked.id },
                  {
                    onSuccess: () => {
                      setPickedId(undefined);
                      setSearch('');
                    },
                  },
                )
              }
            >
              Link to this product
            </ActionButton>
            <button type="button" onClick={() => setPickedId(undefined)} className="text-xs text-slate hover:text-foreground">
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {linkMutation.error ? (
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(linkMutation.error, 'Could not link the listing.')}</FormBanner>
      ) : null}
    </div>
  );
};
