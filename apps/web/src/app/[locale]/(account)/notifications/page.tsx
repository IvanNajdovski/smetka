import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { NotificationsPage } from '@/components/layouts/notifications/notifications';

export default function Page() {
  return <>
    <Header />
    <main className="flex-1"><NotificationsPage /></main>
    <SiteFooter />
  </>;
}
