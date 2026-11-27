import type { IMergeCandidateWithMembers } from '@smetka/shared-types';

export interface IDuplicatePairCardProps {
  candidate: IMergeCandidateWithMembers;
  /** called once the pair is merged or marked different — the page drops it */
  onResolved: (candidateId: string) => void;
}
