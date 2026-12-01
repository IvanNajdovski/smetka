import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ReceiptsPage } from '@/components/layouts/receipts-page/receipts-page.component';

// the account menu's "Receipts": everything the user scanned
const ReceiptsRoute = () => (
  <>
    <Header />
    <main className="flex-1">
      <ReceiptsPage />
    </main>
    <SiteFooter />
  </>
);

export default ReceiptsRoute;
