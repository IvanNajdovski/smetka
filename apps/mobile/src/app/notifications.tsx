import { NotificationList } from '@/components/lists/notification-list/notification-list.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

const NotificationsInboxScreen = () => (
  <ScreenShell edges={['bottom']}>
    <NotificationList />
  </ScreenShell>
);

export default NotificationsInboxScreen;
