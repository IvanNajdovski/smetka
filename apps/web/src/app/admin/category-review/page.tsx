'use client';

import { MergeCandidateStatusEnum } from '@smetka/shared-types';
import { useCategoryReviewCandidatesQuery } from '@/api/queries/admin/admin.queries';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { CategoryReviewCard } from '@/components/cards/category-review-card/category-review-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';

const CategoryReviewPage = () => {
  const { data: candidates, isLoading } = useCategoryReviewCandidatesQuery(MergeCandidateStatusEnum.Pending);

  return (
    <AdminShell title="Category review">
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-foreground">Pending category suggestions</h1>
        <p className="mt-1 text-sm text-slate">
          Listings flagged as likely misclassified, with a suggested replacement category. Approve to move
          the product, or reject to leave it where it is.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : candidates && candidates.length > 0 ? (
        <div className="space-y-4">
          {candidates.map((candidate) => (
            <CategoryReviewCard key={candidate.id} candidate={candidate} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate">Nothing pending review right now.</p>
      )}
    </AdminShell>
  );
};

export default CategoryReviewPage;
