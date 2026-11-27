import { BRAND_REPORT_REASONS, PRODUCT_REPORT_REASONS } from '@smetka/validation';

export const REASONS = {
  product: PRODUCT_REPORT_REASONS,
  brand: BRAND_REPORT_REASONS,
} as const;

/** reasons that ask which chain */
export const CHAIN_REASONS: readonly string[] = ['wrong_price', 'wrong_chain'];

export const MESSAGE_MAX = 1000;
