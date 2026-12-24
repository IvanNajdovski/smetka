import type { GoldAuditKindEnum } from '@smetka/shared-types';

export interface IWarningTagProps {
  kind: GoldAuditKindEnum;
  score: number;
  /** the day it was found (yyyy-mm-dd): the tooltip's date */
  since?: string;
}
