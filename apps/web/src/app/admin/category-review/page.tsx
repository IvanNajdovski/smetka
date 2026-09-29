'use client';

import { useMemo, useState } from 'react';

import { CategoryReviewKindEnum, MergeCandidateStatusEnum } from '@smetka/shared-types';
import {
  useBulkApproveCategoryReviewCandidatesMutation,
  useCategoryReviewCandidatesQuery,
} from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { CategoryReviewCard } from '@/components/cards/category-review-card/category-review-card.component';
import {
  CATEGORY_REVIEW_KIND_HINTS,
  CATEGORY_REVIEW_KIND_LABELS,
} from '@/components/cards/category-review-card/category-review-card.constants';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

// Rendering ~1,000 cards at once is slow and nobody reviews that many in one
// sitting — show a page's worth, more on request.
const PAGE_SIZE = 50;
const KINDS = Object.values(CategoryReviewKindEnum);

const CategoryReviewPage = () => {
  const { data: candidates, isLoading } = useCategoryReviewCandidatesQuery(MergeCandidateStatusEnum.Pending);
  const bulkApproveMutation = useBulkApproveCategoryReviewCandidatesMutation();

  const [kind, setKind] = useState<CategoryReviewKindEnum | 'all'>('all');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [confirmingBulk, setConfirmingBulk] = useState(false);

  const counts = useMemo(() => {
    const byKind = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<CategoryReviewKindEnum, number>;
    candidates?.forEach((c) => (byKind[c.kind] += 1));
    return byKind;
  }, [candidates]);
  const filtered = useMemo(
    () => (candidates ?? []).filter((c) => kind === 'all' || c.kind === kind),
    [candidates, kind],
  );
  const subcategoryCount = counts[CategoryReviewKindEnum.Subcategory];

  const selectKind = (next: CategoryReviewKindEnum | 'all') => {
    setKind(next);
    setVisible(PAGE_SIZE);
  };
  const runBulkApprove = () => {
    bulkApproveMutation.mutate(CategoryReviewKindEnum.Subcategory, { onSettled: () => setConfirmingBulk(false) });
  };

  const tabClass = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition-colors ${
      active ? 'border-foreground bg-foreground text-background' : 'border-ink-2/15 text-foreground hover:border-ink-2/40'
    }`;

  return (
    <AdminShell title="Category review">
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-foreground">Pending category suggestions</h1>
        <p className="mt-1 text-sm text-slate">
          Products a stronger model thinks are in the wrong category, most important first. Approve to move the
          product, or reject to leave it where it is.
        </p>
      </div>

      {candidates && candidates.length > 0 ? (
        <div className="mb-6 space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by kind">
            <button type="button" className={tabClass(kind === 'all')} onClick={() => selectKind('all')}>
              All {candidates.length}
            </button>
            {KINDS.map((k) => (
              <button key={k} type="button" className={tabClass(kind === k)} onClick={() => selectKind(k)}>
                {CATEGORY_REVIEW_KIND_LABELS[k]} {counts[k]}
              </button>
            ))}
          </div>
          {kind !== 'all' ? <p className="text-sm text-slate">{CATEGORY_REVIEW_KIND_HINTS[kind]}</p> : null}

          {subcategoryCount > 0 ? (
            <div className="rounded-lg border border-ink-2/10 p-4 text-sm">
              {confirmingBulk ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-foreground">
                    Move all {subcategoryCount} products to their suggested subcategory? You&apos;ll be recorded as
                    the reviewer.
                  </span>
                  <ActionButton variant="approve" onClick={runBulkApprove} loading={bulkApproveMutation.isPending}>
                    Approve {subcategoryCount}
                  </ActionButton>
                  <ActionButton variant="neutral" onClick={() => setConfirmingBulk(false)}>
                    Cancel
                  </ActionButton>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-slate">
                    {subcategoryCount} suggestions only change the subcategory within the same department.
                  </span>
                  <ActionButton variant="neutral" onClick={() => setConfirmingBulk(true)}>
                    Approve all same-department
                  </ActionButton>
                </div>
              )}
            </div>
          ) : null}
          {bulkApproveMutation.isSuccess ? (
            <FormBanner tone="success">Approved {bulkApproveMutation.data.approved} suggestions.</FormBanner>
          ) : null}
          {bulkApproveMutation.error ? (
            <FormBanner tone="error">
              {ErrorHelpers.getApiErrorMessage(bulkApproveMutation.error, 'Bulk approve failed — try again.')}
            </FormBanner>
          ) : null}
        </div>
      ) : null}

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : filtered.length > 0 ? (
        <div className="space-y-4">
          {filtered.slice(0, visible).map((candidate) => (
            <CategoryReviewCard key={candidate.id} candidate={candidate} />
          ))}
          {filtered.length > visible ? (
            <ActionButton variant="neutral" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
              Show {Math.min(PAGE_SIZE, filtered.length - visible)} more of {filtered.length - visible}
            </ActionButton>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-slate">Nothing pending review right now.</p>
      )}
    </AdminShell>
  );
};

export default CategoryReviewPage;
