import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

// the tabs between the account pages; Receipts only while receipts are on
export const ACCOUNT_TABS = [
  { href: '/my-products', label: 'My products' },
  ...(RECEIPTS_ENABLED ? [{ href: '/receipts', label: 'Receipts' }] : []),
] as const;
