import type { IGoldProductWithMembers } from './gold-product';

/** services/ingest/audit_gold_findings.py's finding kinds */
export enum GoldAuditKindEnum {
  PriceOutlier = 'price_outlier',
  UnitPrice = 'unit_price',
  WordConflict = 'word_conflict',
  BrandMismatch = 'brand_mismatch',
  SizeConflict = 'size_conflict',
  CodeConflict = 'code_conflict',
  CategorySplit = 'category_split',
  SameName = 'same_name',
  NearDuplicate = 'near_duplicate',
}

export enum GoldAuditStatusEnum {
  Open = 'open',
  /** a person looked and it's right as it is */
  Correct = 'correct',
  /** its listings were changed (split or merged) */
  Fixed = 'fixed',
  /** the nightly audit no longer finds it */
  Gone = 'gone',
}

/** To review > Audit: one open gold_audit_findings row, its product (and
 *  the pair's other product for same_name / near_duplicate) hydrated with
 *  every listing. `evidence` is the audit's own JSON, shaped per kind. */
export interface IGoldAuditFinding {
  id: string;
  kind: GoldAuditKindEnum;
  score: number;
  firstSeenDay: string;
  lastSeenDay: string;
  evidence: Record<string, unknown>;
  product: IGoldProductWithMembers | null;
  other: IGoldProductWithMembers | null;
}
