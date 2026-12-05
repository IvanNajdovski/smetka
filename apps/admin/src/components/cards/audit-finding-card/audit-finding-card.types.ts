import type { IGoldAuditFinding } from '@smetka/shared-types';

export interface IAuditFindingCardProps {
  finding: IGoldAuditFinding;
  /** called once the finding is settled — the page drops it */
  onResolved: (findingId: string) => void;
}
