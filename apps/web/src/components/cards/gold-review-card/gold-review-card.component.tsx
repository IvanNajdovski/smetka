'use client';

import { useMarkReviewedMutation, useRemoveAliasMutation } from '@/api/queries/admin/admin.queries';

import { QualityReviewLayerEnum, QualityReviewVerdictEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { GoldImageList } from '@/components/lists/gold-image-list/gold-image-list.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { LOW_CONFIDENCE, PRICE_SPREAD_WARNING } from './gold-review-card.constants';
import type { IGoldReviewCardProps } from './gold-review-card.types';

// One gold product and every silver row linked to it, each shown with its
// raw listing text — so a reviewer can see what the chains actually wrote
// next to what silver and gold made of it. Unlinking a member splits it off
// into its own gold product (the same action the Catalog page uses).
export const GoldReviewCard = ({ product, onReviewed, onMemberUnlinked }: IGoldReviewCardProps) => {
  const markMutation = useMarkReviewedMutation();
  const unlinkMutation = useRemoveAliasMutation();

  const spreadTooWide = product.priceRatio !== undefined && product.priceRatio > PRICE_SPREAD_WARNING;
  const error = markMutation.error ?? unlinkMutation.error;

  const mark = (verdict: QualityReviewVerdictEnum) =>
    markMutation.mutate(
      { layer: QualityReviewLayerEnum.Gold, productId: product.id, verdict },
      { onSuccess: () => onReviewed(product.id) },
    );
  const unlink = (memberId: string) =>
    unlinkMutation.mutate(
      { productId: product.id, aliasId: memberId },
      { onSuccess: () => onMemberUnlinked(product.id, memberId) },
    );

  return (
    <div className="rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-medium text-foreground">{product.canonicalName}</div>
          <div className="mt-1 text-xs text-slate">
            {[product.brandName ?? 'no brand', product.categoryPath ?? 'no category', product.size ?? 'no size']
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        <div className="flex gap-2 text-xs">
          <span className="rounded-lg border border-line px-2 py-1 text-ink-2">
            {product.chainCount} {product.chainCount === 1 ? 'chain' : 'chains'}
          </span>
          {product.priceRatio !== undefined ? (
            <span
              className={`rounded-lg border px-2 py-1 ${
                spreadTooWide ? 'border-danger/30 bg-danger/10 text-danger' : 'border-line text-ink-2'
              }`}
            >
              price ×{product.priceRatio.toFixed(1)}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-4">
        <GoldImageList productId={product.id} images={product.images ?? []} />
      </div>

      <ul className="mt-4 divide-y divide-ink-2/10 text-sm">
        {product.members.map((member) => (
          <li key={member.memberId} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0 flex-1">
              <div className="text-foreground">
                <span className="mr-2 font-mono text-xs uppercase text-slate">{member.chainSlug}</span>
                {member.rawString}
              </div>
              <div className="mt-1 text-xs text-slate">
                silver: <span className="text-ink-2">{member.canonicalName}</span>
                {' · '}
                {member.brandName ?? <span className="italic">no brand ({member.brandStatus})</span>}
                {' · '}
                {member.categoryPath ?? 'no category'}
                {' · '}
                {member.size ?? 'no size'}
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="text-foreground">{member.price ? `${Math.round(Number(member.price))} ден` : '—'}</span>
              <span className={member.confidence < LOW_CONFIDENCE ? 'text-amber' : 'text-slate'}>
                {member.confidence.toFixed(2)}
              </span>
              <ActionButton
                variant="reject"
                onClick={() => unlink(member.memberId)}
                loading={unlinkMutation.isPending && unlinkMutation.variables?.aliasId === member.memberId}
                disabled={product.members.length < 2}
              >
                Unlink
              </ActionButton>
            </div>
          </li>
        ))}
      </ul>

      {error ? (
        <div className="mt-3">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner>
        </div>
      ) : null}

      <div className="mt-4 flex gap-3">
        <ActionButton variant="approve" onClick={() => mark(QualityReviewVerdictEnum.Ok)} loading={markMutation.isPending}>
          Looks right
        </ActionButton>
        <ActionButton variant="neutral" onClick={() => mark(QualityReviewVerdictEnum.Wrong)} loading={markMutation.isPending}>
          Wrong — flag it
        </ActionButton>
      </div>
    </div>
  );
};
