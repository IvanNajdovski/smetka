import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

/** each tab route's icon and its `Tabs` message key */
export const APP_TABS: Record<string, { icon: AppIconEnum; labelKey: 'home' | 'search' | 'list' | 'receipts' }> = {
  index: { icon: AppIconEnum.Home, labelKey: 'home' },
  search: { icon: AppIconEnum.Search, labelKey: 'search' },
  list: { icon: AppIconEnum.List, labelKey: 'list' },
  receipts: { icon: AppIconEnum.Receipt, labelKey: 'receipts' },
};

/** the Scan button sits after this many tabs: Home · Search · Scan · List · Receipts */
export const SCAN_BUTTON_POSITION = 2;
