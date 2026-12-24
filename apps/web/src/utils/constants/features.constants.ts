// Accounts (log in, My products, saving products, Shop now): off unless
// NEXT_PUBLIC_ACCOUNTS_ENABLED=true. Their pages 404 and the header shows no
// account links while off.
// Ingredients, allergens, additives, nutrition, NOVA and diet badges (Open
// Food Facts data in product_data) are not in release 1: the product page
// hides them while this is false. The API sends none of it while its
// own PRODUCT_LABEL_ENABLED (landing.constants.ts) is false. Turn on together,
// with apps/mobile's, when the data's coverage and credit line are ready.
export const PRODUCT_LABEL_ENABLED = false;

export const ACCOUNTS_ENABLED = process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED === 'true';

// Sign up (needs accounts too): off unless NEXT_PUBLIC_SIGNUP_ENABLED=true.
// While off, /signup 404s and nothing links to it; the header's guest menu
// still offers Log in for existing accounts. The API refuses registration
// unless AUTH_SIGNUP_ENABLED=true.
export const SIGNUP_ENABLED = ACCOUNTS_ENABLED && process.env.NEXT_PUBLIC_SIGNUP_ENABLED === 'true';

// Receipt scanning (Scan receipt, the Receipts pages): off unless
// NEXT_PUBLIC_RECEIPTS_ENABLED=true; nothing on the site mentions receipts
// while off. The public API has no receipt routes either way.
export const RECEIPTS_ENABLED = ACCOUNTS_ENABLED && process.env.NEXT_PUBLIC_RECEIPTS_ENABLED === 'true';

// Receipt photos read on the server by Gemini (with the user's consent, a
// checkbox in Scan receipt): off unless NEXT_PUBLIC_RECEIPT_PHOTO_READ_ENABLED
// =true; the API needs RECEIPT_PHOTO_READ_ENABLED=true and GEMINI_API_KEY too.
export const RECEIPT_PHOTO_READ_ENABLED =
  RECEIPTS_ENABLED && process.env.NEXT_PUBLIC_RECEIPT_PHOTO_READ_ENABLED === 'true';
