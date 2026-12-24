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
  /** two brands, a maker and its line, each one's listings naming the other */
  LineSplit = 'line_split',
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

/** a finding scored this high is likely right; below it most are false
 *  alarms (a small price gap, two generic products) */
export const AUDIT_LIKELY_SCORE = 4;

/** a gold list row's warning tag: one kind of open finding on the product */
export interface IGoldWarning {
  kind: GoldAuditKindEnum;
  /** the highest, when it has several of the kind */
  score: number;
  /** the price day the newest of them was first found on (yyyy-mm-dd) */
  since: string;
  /** what the highest one saw, shaped per kind */
  evidence: Record<string, unknown>;
}

/** To review > Audit: one open gold_audit_findings row, its product (and
 *  the pair's other product for same_name / near_duplicate / line_split)
 *  hydrated with every listing. A line_split with no duplicate pair has
 *  neither product. `evidence` is the audit's own JSON, shaped per kind. */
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
