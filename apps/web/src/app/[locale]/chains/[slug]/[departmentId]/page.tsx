import { setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ChainDepartmentProducts } from '@/components/layouts/chain-department-products/chain-department-products.component';

interface IChainDepartmentPageProps {
  params: Promise<{ locale: string; slug: string; departmentId: string }>;
}

// a home-hero highlight's "View all": /chains/vero/<department id>
const ChainDepartmentPage = async ({ params }: IChainDepartmentPageProps) => {
  const { locale, slug, departmentId } = await params;
  setRequestLocale(locale as TLocale);
  return (
    <>
      <Header />
      <main className="flex-1">
        <ChainDepartmentProducts chainSlug={slug} departmentId={departmentId} />
      </main>
      <SiteFooter />
    </>
  );
};

export default ChainDepartmentPage;
