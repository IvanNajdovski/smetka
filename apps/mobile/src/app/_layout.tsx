import '@/utils/services/intl-polyfills';
import '../../global.css';

import { RootNavigator } from '@/components/layouts/root-navigator/root-navigator.component';
import { Providers } from '@/components/providers/providers.component';

// expo-router route files must default-export — the same framework
// exception .claude/rules/ui-components.md makes for Next.js page files
const RootLayout = () => {
  return (
    <Providers>
      <RootNavigator />
    </Providers>
  );
};

export default RootLayout;
