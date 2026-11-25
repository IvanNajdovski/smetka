'use client';

import Link from 'next/link';
import { useState } from 'react';

import { SilverCheckStatusEnum } from '@smetka/shared-types';

import { useSplitGoldListingsMutation } from '@/api/queries/admin/admin-data.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { sizeText } from '@/utils/helpers/admin-data.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IGoldMemberListProps } from './gold-member-list.types';

// a gold product's listings, one per row. Tick one or more and Split: the
// ticked listings leave together for one new gold product (a person's
// links), and the two products never merge back. At least one listing has
// to stay. Split asks once more before it runs.
export const GoldMemberList = ({ goldId, members }: IGoldMemberListProps) => {
  const splitMutation = useSplitGoldListingsMutation();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [moved, setMoved] = useState<{ count: number; goldProductId: string } | null>(null);
  const canSplit = selected.size > 0 && selected.size < members.length;

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
    setConfirming(false);
  };

  const split = () =>
    splitMutation.mutate(
      { goldId, silverIds: [...selected] },
      {
        onSuccess: ({ goldProductId }) => {
          setMoved({ count: selected.size, goldProductId });
          setSelected(new Set());
        },
        onSettled: () => setConfirming(false),
      },
    );

  return (
    <div className="flex flex-col gap-2">
      {members.length > 1 ? (
        <div className="flex min-h-8 flex-wrap items-center gap-3 text-sm">
          {selected.size === 0 ? (
            <span className="text-xs text-slate">Tick the listings that are a different product to split them off together.</span>
          ) : selected.size >= members.length ? (
            <span className="text-xs text-amber">Leave at least one listing here.</span>
          ) : confirming ? (
            <>
              <span className="text-amber">
                Move {selected.size} listing{selected.size === 1 ? '' : 's'} to a new product? They won’t merge back.
              </span>
              <ActionButton size="sm" variant="reject" loading={splitMutation.isPending} onClick={split}>
                Split
              </ActionButton>
              <button type="button" onClick={() => setConfirming(false)} className="text-xs text-slate hover:text-foreground">
                Cancel
              </button>
            </>
          ) : (
            <>
              <span className="text-xs text-slate">{selected.size} selected</span>
              <ActionButton size="sm" variant="neutral" disabled={!canSplit} onClick={() => setConfirming(true)}>
                Split into a new product…
              </ActionButton>
              <button type="button" onClick={() => setSelected(new Set())} className="text-xs text-slate hover:text-foreground">
                Clear
              </button>
            </>
          )}
        </div>
      ) : null}
      <ul className="divide-y divide-line rounded-lg border border-line">
        {members.map((m) => (
          <li
            key={m.silverProductId}
            className={`flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm ${selected.has(m.silverProductId) ? 'bg-teal/5' : ''}`}
          >
            <div className="flex min-w-0 items-start gap-3">
              {members.length > 1 ? (
                <input
                  type="checkbox"
                  checked={selected.has(m.silverProductId)}
                  onChange={() => toggle(m.silverProductId)}
                  aria-label={`Select ${m.rawString} to split off`}
                  className="mt-1 h-4 w-4 shrink-0 accent-teal"
                />
              ) : null}
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-xs font-medium text-slate">{m.chainName}</span>
                  <Link href={`/admin/silver/${m.silverProductId}`} className="font-medium text-foreground hover:text-teal hover:underline">
                    {m.rawString}
                  </Link>
                </div>
                <div className="text-xs text-slate">
                  {[m.brandName, sizeText(m.sizeValue, m.sizeUnit), m.source === 'manual' ? 'linked by a person' : undefined]
                    .filter(Boolean)
                    .join(' · ')}
                  {m.checkStatus === SilverCheckStatusEnum.Flagged ? (
                    <span className="ml-1.5 text-danger">check flagged{m.checkBlockers?.length ? `: ${m.checkBlockers.join(', ')}` : ''}</span>
                  ) : null}
                </div>
              </div>
            </div>
            {m.minPrice != null ? (
              <span className="whitespace-nowrap text-xs font-medium text-foreground">
                {formatDenars(m.minPrice)}
                {m.maxPrice != null && m.maxPrice !== m.minPrice ? `–${formatDenars(m.maxPrice)}` : ''}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {moved ? (
        <FormBanner tone="success">
          {moved.count} listing{moved.count === 1 ? ' is' : 's are'} now a product of {moved.count === 1 ? 'its' : 'their'} own:{' '}
          <Link href={`/admin/gold/${moved.goldProductId}`} className="underline">
            open it
          </Link>
          .
        </FormBanner>
      ) : null}
      {splitMutation.error ? (
        <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(splitMutation.error, 'Could not split the listings.')}</FormBanner>
      ) : null}
    </div>
  );
};
