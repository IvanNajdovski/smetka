import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ReceiptPage } from '@/components/layouts/receipt-page/receipt-page.component';

// one scanned receipt
const ReceiptRoute = async ({ params }: PageProps<'/[locale]/receipts/[id]'>) => {
  const { id } = await params;
  return (
    <>
      <Header />
      <main className="flex-1">
        <ReceiptPage receiptId={id} />
      </main>
      <SiteFooter />
    </>
  );
};

export default ReceiptRoute;
