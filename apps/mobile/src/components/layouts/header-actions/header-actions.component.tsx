import { View } from 'react-native';

import { AccountButton } from '@/components/buttons/account-button/account-button.component';
import { ScanButton } from '@/components/buttons/scan-button/scan-button.component';
import { MapLink } from '@/components/home/map-link';

import type { IHeaderActionsProps } from './header-actions.types';

// The right end of a page's header: the map and the scanner, the same two
// icons in the same place everywhere (Home has them in its search box), and
// on the tabs the account after them
export const HeaderActions = ({ hasAccount }: IHeaderActionsProps) => (
  <View className="shrink-0 flex-row items-center gap-3">
    <MapLink />
    <ScanButton />
    {hasAccount ? <AccountButton /> : null}
  </View>
);
