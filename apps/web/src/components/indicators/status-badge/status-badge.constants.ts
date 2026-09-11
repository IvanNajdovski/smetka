import { MergeCandidateStatusEnum } from '@smetka/shared-types';

export const STATUS_BADGE_LABEL: Record<MergeCandidateStatusEnum, string> = {
  [MergeCandidateStatusEnum.Pending]: 'Pending',
  [MergeCandidateStatusEnum.Approved]: 'Approved',
  [MergeCandidateStatusEnum.Rejected]: 'Rejected',
};

export const STATUS_BADGE_CLASSES: Record<MergeCandidateStatusEnum, string> = {
  [MergeCandidateStatusEnum.Pending]: 'border-amber/30 bg-amber/10 text-amber',
  [MergeCandidateStatusEnum.Approved]: 'border-teal/30 bg-teal/10 text-teal',
  [MergeCandidateStatusEnum.Rejected]: 'border-danger/30 bg-danger/10 text-danger',
};
