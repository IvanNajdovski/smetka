'use client';

import { useState } from 'react';

import {
  useApproveMergeCandidateMutation,
  useRejectMergeCandidateMutation,
} from '@/api/queries/admin/admin.queries';

import { MergeCandidateStatusEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { StatusBadge } from '@/components/indicators/status-badge/status-badge.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IMergeCandidateCardProps } from './merge-candidate-card.types';

// A candidate can have more than 2 members, and they don't always all
// belong in one merge — e.g. 4 products sharing identical text can really
// be 2 distinct real products, 2 duplicates each. Each member gets a
// checkbox ("include in this merge") rather than assuming all of them
// belong together; the keeper is picked only among included members.
// Unchecked members are left completely untouched on approve.
export const MergeCandidateCard = ({ candidate }: IMergeCandidateCardProps) => {
  const approveMutation = useApproveMergeCandidateMutation();
  const rejectMutation = useRejectMergeCandidateMutation();

  const [includedIds, setIncludedIds] = useState<Set<string>>(
    () => new Set(candidate.members.map((m) => m.id)),
  );
  const [keeperProductId, setKeeperProductId] = useState<string | undefined>(
    candidate.members[0]?.id,
  );

  const toggleIncluded = (productId: string) => {
    setIncludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      if (!next.has(keeperProductId ?? '')) {
        const [firstIncluded] = Array.from(next);
        setKeeperProductId(firstIncluded);
      }
      return next;
    });
  };

  const canApprove = includedIds.size >= 2 && Boolean(keeperProductId) && includedIds.has(keeperProductId!);

  const handleApprove = () => {
    if (!canApprove || !keeperProductId) return;
    approveMutation.mutate({
      id: candidate.id,
      keeperProductId,
      memberProductIds: Array.from(includedIds),
    });
  };

  const handleReject = () => {
    rejectMutation.mutate(candidate.id);
  };

  const error = approveMutation.error ?? rejectMutation.error;
  const isPending = candidate.status === MergeCandidateStatusEnum.Pending;

  return (
    <div className="rounded-lg border border-ink-2/10 bg-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs uppercase tracking-wide text-slate">
          {candidate.source.replace(/_/g, ' ')}
          {candidate.score != null ? ` · ${candidate.score}% match` : ''}
        </span>
        <StatusBadge status={candidate.status} />
      </div>

      <div className="space-y-2">
        {candidate.members.map((member) => {
          const included = includedIds.has(member.id);
          return (
            <div
              key={member.id}
              className={`rounded-md border p-3 text-sm ${
                included ? 'border-ink-2/10' : 'border-ink-2/5 opacity-50'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={included}
                  onChange={() => toggleIncluded(member.id)}
                  disabled={!isPending}
                  className="mt-1"
                  aria-label="Include in this merge"
                />
                <div className="flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-foreground">{member.canonicalName}</span>
                    {member.price != null ? (
                      <span className="whitespace-nowrap text-sm font-medium text-teal">
                        {member.price} ден
                      </span>
                    ) : null}
                  </div>
                  {member.canonicalNameEn ? (
                    <span className="block text-slate">{member.canonicalNameEn}</span>
                  ) : null}
                  {member.brand ? (
                    <span className="block text-xs text-slate">Brand: {member.brand}</span>
                  ) : null}
                  {member.members.length > 0 ? (
                    <ul className="mt-1.5 space-y-0.5 border-t border-ink-2/10 pt-1.5">
                      {member.members.map((silverMember) => (
                        <li key={silverMember.id} className="text-xs text-slate">
                          <span className="font-mono uppercase">{silverMember.chainSlug}</span>: {silverMember.rawString}
                          {silverMember.price != null ? (
                            <span className="ml-1.5 text-teal">{silverMember.price} ден</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <label className="flex items-center gap-1.5 text-xs text-slate">
                  <input
                    type="radio"
                    name={`keeper-${candidate.id}`}
                    checked={keeperProductId === member.id}
                    onChange={() => setKeeperProductId(member.id)}
                    disabled={!isPending || !included}
                  />
                  keeper
                </label>
              </div>
            </div>
          );
        })}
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
            onClick={handleApprove}
            loading={approveMutation.isPending}
            disabled={!canApprove}
          >
            Approve merge ({includedIds.size} selected)
          </ActionButton>
          <ActionButton
            variant="reject"
            onClick={handleReject}
            loading={rejectMutation.isPending}
          >
            Reject
          </ActionButton>
        </div>
      ) : null}
    </div>
  );
};
