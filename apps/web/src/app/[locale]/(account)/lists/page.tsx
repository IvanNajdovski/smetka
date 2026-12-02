import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ListsPage } from '@/components/layouts/lists-page/lists-page.component';

// the account menu's "Lists": every saved shopping list
const ListsRoute = () => (
  <>
    <Header />
    <main className="flex-1">
      <ListsPage />
    </main>
    <SiteFooter />
  </>
);

export default ListsRoute;
