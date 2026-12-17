import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { NotificationsPage } from '@/components/layouts/notifications-page/notifications-page.component';

// the account menu's "Notifications": the inbox and its settings
const NotificationsRoute = () => (
  <>
    <Header />
    <main className="flex-1">
      <NotificationsPage />
    </main>
    <SiteFooter />
  </>
);

export default NotificationsRoute;
