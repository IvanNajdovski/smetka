import { Header } from '@/components/layouts/header/header.component';
import { MyProducts } from '@/components/layouts/my-products/my-products.component';

// the account menu's "My products": the user's followed products
const MyProductsPage = () => (
  <>
    <Header />
    <main className="flex-1">
      <MyProducts />
    </main>
  </>
);

export default MyProductsPage;
