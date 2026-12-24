import { ScrollView } from 'react-native';

import { NotificationSettings } from '@/components/layouts/notification-settings/notification-settings.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

const NotificationsScreen = () => {
  return (
    <ScreenShell edges={['bottom']}>
      <ScrollView contentContainerClassName="px-5 py-4">
        <NotificationSettings />
      </ScrollView>
    </ScreenShell>
  );
};

export default NotificationsScreen;
