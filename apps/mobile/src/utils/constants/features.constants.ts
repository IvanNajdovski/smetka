// Receipt scanning (the Scan button, Receipts, Spending, capture and the
// receipt cards on Home): off unless EXPO_PUBLIC_RECEIPTS_ENABLED=true, read
// at build time. While off, nothing in the app mentions receipts; the
// account is about shopping lists and followed products.
export const RECEIPTS_ENABLED = process.env.EXPO_PUBLIC_RECEIPTS_ENABLED === 'true';
