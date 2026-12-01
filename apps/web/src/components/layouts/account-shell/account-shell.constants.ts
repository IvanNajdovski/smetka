import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

import type { IAccountTab } from './account-shell.types';

// the tabs between the account pages (labels: Account namespace); Receipts
// only while receipts are on
export const ACCOUNT_TABS: IAccountTab[] = [
  { href: '/my-products', labelKey: 'myProducts' },
  ...(RECEIPTS_ENABLED ? [{ href: '/receipts', labelKey: 'receipts' } as const] : []),
];
