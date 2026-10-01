import { GoldReviewModeEnum, SilverReviewModeEnum } from '@smetka/shared-types';

export const GOLD_MODE_LABELS: Record<GoldReviewModeEnum, string> = {
  [GoldReviewModeEnum.Random]: 'Random',
  [GoldReviewModeEnum.LowConfidence]: 'Low confidence',
  [GoldReviewModeEnum.CrossChain]: 'Cross-chain',
  [GoldReviewModeEnum.PriceSpread]: 'Price spread >2×',
};

export const GOLD_MODE_HINTS: Record<GoldReviewModeEnum, string> = {
  [GoldReviewModeEnum.Random]: 'Any gold product with two or more rows.',
  [GoldReviewModeEnum.LowConfidence]: 'At least one row was linked below 0.7 confidence.',
  [GoldReviewModeEnum.CrossChain]: 'Rows from two or more chains — what the app compares prices on.',
  [GoldReviewModeEnum.PriceSpread]: 'Cross-chain, and the highest price is more than twice the lowest — often a wrong match.',
};

export const SILVER_MODE_LABELS: Record<SilverReviewModeEnum, string> = {
  [SilverReviewModeEnum.Random]: 'Random',
  [SilverReviewModeEnum.UndeterminedBrand]: 'No brand decided',
  [SilverReviewModeEnum.UndeterminedSaleType]: 'No sale type decided',
  [SilverReviewModeEnum.Unmatched]: 'Not in gold yet',
};

/** the chains that have gold products today */
export const REVIEW_CHAINS = ['vero', 'kam', 'ramstore', 'spar'] as const;
