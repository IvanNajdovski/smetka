'use client';

import { MergeCandidateStatusEnum } from '@smetka/shared-types';
import { useMergeCandidatesQuery } from '@/api/queries/admin/admin.queries';

import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { MergeCandidateCard } from '@/components/cards/merge-candidate-card/merge-candidate-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';

const MergeCandidatesPage = () => {
  const { data: candidates, isLoading } = useMergeCandidatesQuery(MergeCandidateStatusEnum.Pending);

  return (
    <AdminShell title="Merge review">
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-foreground">Pending merge candidates</h1>
        <p className="mt-1 text-sm text-slate">
          Products flagged as likely duplicates. Pick which one survives, then approve or reject.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : candidates && candidates.length > 0 ? (
        <div className="space-y-4">
          {candidates.map((candidate) => (
            <MergeCandidateCard key={candidate.id} candidate={candidate} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate">Nothing pending review right now.</p>
      )}
    </AdminShell>
  );
};

export default MergeCandidatesPage;
