import type { IGoldAuditFinding } from '@smetka/shared-types';

export interface IAuditFindingCardProps {
  finding: IGoldAuditFinding;
  /** called once the finding is settled — the page drops it */
  onResolved?: (findingId: string) => void;
  /** on this product's own page: a pair shows only the other one, and
   *  merges into this one, so the page never loses its product */
  currentProductId?: string;
}
