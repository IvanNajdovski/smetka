import { Header } from '@/components/layouts/header/header.component';
import { ChainDepartmentProducts } from '@/components/layouts/chain-department-products/chain-department-products.component';

interface IChainDepartmentPageProps {
  params: Promise<{ slug: string; departmentId: string }>;
}

// a home-hero highlight's "View all": /chains/vero/<department id>
const ChainDepartmentPage = async ({ params }: IChainDepartmentPageProps) => {
  const { slug, departmentId } = await params;
  return (
    <>
      <Header />
      <main className="flex-1">
        <ChainDepartmentProducts chainSlug={slug} departmentId={departmentId} />
      </main>
    </>
  );
};

export default ChainDepartmentPage;
