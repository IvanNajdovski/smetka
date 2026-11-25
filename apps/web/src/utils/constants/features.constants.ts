// Accounts (log in, sign up, My products, following) are not in release 1:
// off unless NEXT_PUBLIC_ACCOUNTS_ENABLED=true (set it in .env.local to work
// on them). Their pages 404 and the header shows no account links while off.
// They are English only for now.
export const ACCOUNTS_ENABLED = process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED === 'true';
