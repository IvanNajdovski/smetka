'use client';

import { useResolveListingCheckMutation } from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { blockerLabel, formatListingSize, listingFacts } from './listing-check-card.helpers';
import type { IListingCheckCardProps } from './listing-check-card.types';

// One listing that joined a gold product and isn't shown in the app yet:
// what release_gold.py found wrong, the listing next to the gold product
// it joined, and that product's other listings. Approve shows it from now
// on; Split moves it to a gold product of its own.
export const ListingCheckCard = ({ item, onResolved }: IListingCheckCardProps) => {
  const resolveMutation = useResolveListingCheckMutation();
  const { listing } = item;
  const goldSize = formatListingSize(item.goldSizeValue, item.goldSizeUnit, item.goldPackageSize);

  const resolve = (action: 'approve' | 'split') =>
    resolveMutation.mutate(
      { silverProductId: listing.silverProductId, body: { action } },
      { onSuccess: () => onResolved(listing.silverProductId) },
    );

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <p className="text-xs text-amber">
        {listing.blockers.length > 0 ? listing.blockers.map(blockerLabel).join(' · ') : 'not checked yet'}
      </p>

      <div className="mt-2 grid grid-cols-[4.5rem_1fr] gap-x-2 gap-y-0.5 text-xs">
        <span className="font-mono uppercase text-slate">{listing.chainSlug}</span>
        <span className="font-medium text-foreground">{listing.rawString}</span>
        <span />
        <span className="text-slate">
          {[listing.brandName ?? 'no brand', listing.categoryPath ?? 'no category', listingFacts(listing)].join(' · ')}
        </span>
      </div>

      <div className="mt-3 flex gap-3 rounded-md border border-line p-2">
        {item.goldImageUrl ? (
          <span className="h-14 w-14 shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset */}
            <img src={resolveThumbUrl(item.goldImageUrl)} alt={item.goldName} className="h-full w-full object-contain" />
          </span>
        ) : null}
        <div className="min-w-0 text-xs">
          <div className="text-sm font-medium text-foreground">{item.goldName}</div>
          {item.goldNameEn ? <div className="text-slate">{item.goldNameEn}</div> : null}
          <div className="text-slate">
            {[item.goldBrandName ?? 'no brand', item.goldCategoryPath ?? 'no category', goldSize ?? 'no size'].join(' · ')}
            {item.goldReleased ? ' · live' : ' · not released'}
          </div>
        </div>
      </div>

      {item.others.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs">
          {item.others.map((m) => (
            <li key={m.silverProductId} className="grid grid-cols-[4.5rem_1fr_auto] gap-2">
              <span className="font-mono uppercase text-slate">{m.chainSlug}</span>
              <span className="text-ink-2">{m.rawString}</span>
              <span className="text-right text-slate">{listingFacts(m)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {resolveMutation.error ? (
        <div className="mt-3">
          <FormBanner tone="error">
            {ErrorHelpers.getApiErrorMessage(resolveMutation.error, 'Something went wrong — try again.')}
          </FormBanner>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-3">
        <ActionButton variant="approve" onClick={() => resolve('approve')} loading={resolveMutation.isPending}>
          Approve
        </ActionButton>
        {item.others.length > 0 ? (
          <ActionButton variant="reject" onClick={() => resolve('split')} loading={resolveMutation.isPending}>
            Split into its own product
          </ActionButton>
        ) : null}
      </div>
    </div>
  );
};
