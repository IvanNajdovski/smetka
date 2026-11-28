import { getTranslations, setRequestLocale } from "next-intl/server";
import type { TLocale } from "@/i18n/routing";
import { jsonLdText, siteJsonLd } from "@/utils/helpers/seo.helpers";

import { BrandSpotlight } from "@/components/layouts/brand-spotlight/brand-spotlight.component";
import { ChainHero } from "@/components/layouts/chain-hero/chain-hero.component";
import { ProductsSection } from "@/components/layouts/products-section/products-section.component";
import { Header } from "@/components/layouts/header/header.component";
import { HomeAbout } from "@/components/layouts/home-about/home-about.component";
import { AppTeaser } from "@/components/layouts/app-teaser/app-teaser.component";
import { SiteFooter } from "@/components/layouts/site-footer/site-footer.component";

const LandingPage = async ({ params }: PageProps<"/[locale]">) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  const t = await getTranslations({ locale: locale as TLocale, namespace: "Metadata" });

  return (
    <>
      <Header />
      <main className="flex-1">
        {/* who publishes the site and its product search, for search engines */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(siteJsonLd(locale as TLocale, t("description"))) }} />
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
