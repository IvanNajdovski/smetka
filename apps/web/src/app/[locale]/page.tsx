import { setRequestLocale } from "next-intl/server";
import type { TLocale } from "@/i18n/routing";
import { use } from "react";

import { BrandSpotlight } from "@/components/layouts/brand-spotlight/brand-spotlight.component";
import { ChainHero } from "@/components/layouts/chain-hero/chain-hero.component";
import { ProductsSection } from "@/components/layouts/products-section/products-section.component";
import { Header } from "@/components/layouts/header/header.component";
import { HomeAbout } from "@/components/layouts/home-about/home-about.component";
import { AppTeaser } from "@/components/layouts/app-teaser/app-teaser.component";
import { SiteFooter } from "@/components/layouts/site-footer/site-footer.component";

const LandingPage = ({ params }: PageProps<"/[locale]">) => {
  const { locale } = use(params);
  setRequestLocale(locale as TLocale);

  return (
    <>
      <Header />
      <main className="flex-1">
        <ChainHero />
        <ProductsSection />
        <BrandSpotlight />
        <HomeAbout />
        <AppTeaser />
      </main>
      <SiteFooter />
    </>
  );
};

export default LandingPage;
