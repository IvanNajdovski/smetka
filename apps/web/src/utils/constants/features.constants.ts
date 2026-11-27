// Accounts (log in, sign up, My products, following) are not in release 1:
// off unless NEXT_PUBLIC_ACCOUNTS_ENABLED=true (set it in .env.local to work
// on them). Their pages 404 and the header shows no account links while off.
// They are English only for now.
// Ingredients, allergens, additives, nutrition, NOVA and diet badges (Open
// Food Facts data in product_data) are not in release 1: the product page
// hides them while this is false. The API still returns them. Turn on when
// the data's coverage and credit line are ready.
export const PRODUCT_LABEL_ENABLED = false;

export const ACCOUNTS_ENABLED = process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED === 'true';
