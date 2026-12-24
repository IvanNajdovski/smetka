// Receipt scanning (the Scan button, Receipts, Spending, capture and the
// receipt cards on Home): off unless EXPO_PUBLIC_RECEIPTS_ENABLED=true, read
// at build time. While off, nothing in the app mentions receipts; the
// account is about shopping lists and followed products.
export const RECEIPTS_ENABLED = process.env.EXPO_PUBLIC_RECEIPTS_ENABLED === 'true';

// Diet facts, ingredients and allergens on the product page: off, like
// apps/web's PRODUCT_LABEL_ENABLED, until the data's coverage and credit line
// are ready. Turn on together with the API's (landing.constants.ts), which
// sends none of it while off.
export const PRODUCT_LABEL_ENABLED = false;
