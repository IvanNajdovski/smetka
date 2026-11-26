'use client';

import Link from 'next/link';
import { useState } from 'react';

import { useResolveListingCheckMutation } from '@/api/queries/admin/admin.queries';

import type { IListingCheckMember } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@smetka/ui';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { OTHERS_PREVIEW } from './listing-check-card.constants';
import { blockerLabel, formatListingSize, listingFacts } from './listing-check-card.helpers';
import type { IListingCheckCardProps } from './listing-check-card.types';

// A gold product with listings that aren't shown in the app yet: the product
// on top, then each waiting listing with what release_gold.py found wrong
// and its own Approve / Split, then the product's live listings to compare.
// Approve shows a listing from now on; Split moves it to a gold product of
// its own. The card goes once every waiting listing is settled.
export const ListingCheckCard = ({ item, onResolved }: IListingCheckCardProps) => {
  const resolveMutation = useResolveListingCheckMutation();

  const [settled, setSettled] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [showAllOthers, setShowAllOthers] = useState(false);

  const goldSize = formatListingSize(item.goldSizeValue, item.goldSizeUnit, item.goldPackageSize);
  const waiting = item.open.filter((l) => !settled.has(l.silverProductId));
  // a split needs another listing left behind in the product
  const memberCount = item.open.length + item.others.length - settled.size;
  const others = showAllOthers ? item.others : item.others.slice(0, OTHERS_PREVIEW);

  const resolveOne = async (listing: IListingCheckMember, action: 'approve' | 'split') => {
    await resolveMutation.mutateAsync({ silverProductId: listing.silverProductId, body: { action } });
    return listing.silverProductId;
  };

  const markSettled = (ids: string[]) => {
    const next = new Set(settled);
    for (const id of ids) next.add(id);
    setSettled(next);
    if (item.open.every((l) => next.has(l.silverProductId))) onResolved(item.goldProductId);
  };

  const resolve = async (listing: IListingCheckMember, action: 'approve' | 'split') => {
    setBusy(listing.silverProductId);
    try {
      markSettled([await resolveOne(listing, action)]);
    } catch {
      // shown from the mutation's error below
    } finally {
      setBusy(null);
    }
  };

  // one at a time, so a failure stops with the rest still waiting
  const approveAll = async () => {
    setBusy('all');
    const done: string[] = [];
    try {
      for (const listing of waiting) done.push(await resolveOne(listing, 'approve'));
    } catch {
      // shown from the mutation's error below
    } finally {
      markSettled(done);
      setBusy(null);
    }
  };

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex gap-3">
        {item.goldImageUrl ? (
          <span className="h-14 w-14 shrink-0 rounded-control bg-photo">
            {/* eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset */}
            <img
              src={resolveThumbUrl(item.goldImageUrl)}
              alt={item.goldName}
              className="h-full w-full rounded-control object-contain mix-blend-multiply"
            />
          </span>
        ) : null}
        <div className="min-w-0 text-xs">
          <Link href={`/gold/${item.goldProductId}`} className="text-sm font-medium text-foreground hover:text-teal hover:underline">
            {item.goldName}
          </Link>
          {item.goldNameEn ? <div className="text-slate">{item.goldNameEn}</div> : null}
          <div className="text-slate">
            {[item.goldBrandName ?? 'no brand', item.goldCategoryPath ?? 'no category', goldSize ?? 'no size'].join(' · ')}
            {item.goldReleased ? ' · live' : ' · not released'}
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-slate">Waiting · {waiting.length}</span>
        {waiting.length > 1 ? (
          <ActionButton variant="approve" onClick={approveAll} loading={busy === 'all'} disabled={busy !== null}>
            Approve all {waiting.length}
          </ActionButton>
        ) : null}
      </div>
      <ul className="mt-2 space-y-2">
        {waiting.map((l) => (
          <li
            key={l.silverProductId}
            className="flex flex-col gap-2 rounded-md border border-line p-2 text-xs sm:flex-row sm:items-start sm:justify-between"
          >
            <div className="min-w-0 flex-1">
              <p className="text-amber">{l.blockers.length > 0 ? l.blockers.map(blockerLabel).join(' · ') : 'not checked yet'}</p>
              <div className="mt-1 grid grid-cols-[4.5rem_1fr_auto] gap-x-2">
                <span className="font-mono uppercase text-slate">{l.chainSlug}</span>
                <span className="font-medium text-foreground">{l.rawString}</span>
                <span className="text-right text-slate">{listingFacts(l)}</span>
                <span />
                <span className="col-span-2 text-slate">
                  {[l.brandName ?? 'no brand', l.categoryPath ?? 'no category'].join(' · ')}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <ActionButton
                variant="approve"
                onClick={() => resolve(l, 'approve')}
                loading={busy === l.silverProductId}
                disabled={busy !== null}
              >
                Approve
              </ActionButton>
              {memberCount > 1 ? (
                <ActionButton variant="reject" onClick={() => resolve(l, 'split')} disabled={busy !== null}>
                  Split off
                </ActionButton>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {item.others.length > 0 ? (
        <>
          <p className="mt-3 text-xs font-medium uppercase tracking-wide text-slate">Live listings · {item.others.length}</p>
          <ul className="mt-1 space-y-1 text-xs">
            {others.map((m) => (
              <li key={m.silverProductId} className="grid grid-cols-[4.5rem_1fr_auto] gap-2">
                <span className="font-mono uppercase text-slate">{m.chainSlug}</span>
                <span className="text-ink-2">{m.rawString}</span>
                <span className="text-right text-slate">{listingFacts(m)}</span>
              </li>
            ))}
          </ul>
          {item.others.length > OTHERS_PREVIEW ? (
            <button
              type="button"
              className="mt-1 text-xs text-teal hover:underline"
              onClick={() => setShowAllOthers(!showAllOthers)}
            >
              {showAllOthers ? 'Show fewer' : `Show all ${item.others.length}`}
            </button>
          ) : null}
        </>
      ) : null}

      {resolveMutation.error ? (
        <div className="mt-3">
          <FormBanner tone="error">
            {ErrorHelpers.getApiErrorMessage(resolveMutation.error, 'Something went wrong — try again.')}
          </FormBanner>
        </div>
      ) : null}
    </div>
  );
};
