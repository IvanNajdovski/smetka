'use client';

import {
  useApproveCategoryReviewCandidateMutation,
  useRejectCategoryReviewCandidateMutation,
} from '@/api/queries/admin/admin.queries';

import { MergeCandidateStatusEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { StatusBadge } from '@/components/indicators/status-badge/status-badge.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { CATEGORY_REVIEW_KIND_LABELS } from './category-review-card.constants';
import type { ICategoryReviewCardProps } from './category-review-card.types';

// One flagged listing + one suggested replacement category — simpler than
// MergeCandidateCard (a single product, no member-selection/keeper picking),
// same approve/reject shape otherwise. Approving reassigns the underlying
// product's categoryId server-side; this card never edits anything itself.
export const CategoryReviewCard = ({ candidate }: ICategoryReviewCardProps) => {
  const approveMutation = useApproveCategoryReviewCandidateMutation();
  const rejectMutation = useRejectCategoryReviewCandidateMutation();

  const isPending = candidate.status === MergeCandidateStatusEnum.Pending;
  const error = approveMutation.error ?? rejectMutation.error;

  return (
    <div className="rounded-lg border border-ink-2/10 bg-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs uppercase tracking-wide text-slate">
          {CATEGORY_REVIEW_KIND_LABELS[candidate.kind]}
        </span>
        <StatusBadge status={candidate.status} />
      </div>

      <div className="text-sm">
        <span className="font-medium text-foreground">{candidate.rawText}</span>
        <div className="mt-1 text-xs text-slate">
          Brand:{' '}
          {candidate.brandName ? (
            <span className="font-medium text-ink-2">{candidate.brandName}</span>
          ) : (
            <span className="italic">no brand</span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-danger/30 bg-danger/10 px-2 py-1 text-danger">
            {candidate.currentCategoryPath}
          </span>
          <span className="text-slate">→</span>
          <span className="rounded-md border border-teal/30 bg-teal/10 px-2 py-1 text-teal">
            {candidate.suggestedCategoryPath}
          </span>
        </div>
      </div>

      {error ? (
        <div className="mt-3">
          <FormBanner tone="error">
            {ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}
          </FormBanner>
        </div>
      ) : null}

      {isPending ? (
        <div className="mt-4 flex gap-3">
          <ActionButton
            variant="approve"
            onClick={() => approveMutation.mutate(candidate.id)}
            loading={approveMutation.isPending}
          >
            Move to suggested category
          </ActionButton>
          <ActionButton
            variant="reject"
            onClick={() => rejectMutation.mutate(candidate.id)}
            loading={rejectMutation.isPending}
          >
            Reject
          </ActionButton>
        </div>
      ) : null}
    </div>
  );
};
