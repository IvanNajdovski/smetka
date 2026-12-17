import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

import type { IAccountTab } from './account-shell.types';

// the tabs between the account pages (labels: Account namespace): Lists,
// Receipts (only while receipts are on), My products, Settings
export const ACCOUNT_TABS: IAccountTab[] = [
  { href: '/lists', labelKey: 'lists' },
  ...(RECEIPTS_ENABLED ? [{ href: '/receipts', labelKey: 'receipts' } as const] : []),
  { href: '/my-products', labelKey: 'myProducts' },
  { href: '/notifications', labelKey: 'notifications' },
  { href: '/account', labelKey: 'settings' },
];
