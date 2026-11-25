import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import type { TLocale } from "@/i18n/routing";
import { use } from "react";

import { BrandSpotlight } from "@/components/layouts/brand-spotlight/brand-spotlight.component";
import { BrandsSection } from "@/components/layouts/brands-section/brands-section.component";
import { ChainHero } from "@/components/layouts/chain-hero/chain-hero.component";
import { ProductsSection } from "@/components/layouts/products-section/products-section.component";
import { Header } from "@/components/layouts/header/header.component";

// what the site does today, as keys of Home.features
const FEATURES = ["compare", "promotions", "stores", "daily"] as const;

const LandingPage = ({ params }: PageProps<"/[locale]">) => {
  const { locale } = use(params);
  setRequestLocale(locale as TLocale);
  const t = useTranslations("Home");

  return (
    <>
      <Header />
      <main className="flex-1">
        <ChainHero />
        <ProductsSection />
        <BrandSpotlight />

        <section className="mx-auto max-w-5xl px-6 pb-16">
          <p className="mx-auto max-w-3xl text-center text-lg text-slate text-balance">{t("pitch")}</p>
          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            {FEATURES.map((key) => (
              <div key={key} className="rounded-card border border-ink-2/10 p-6">
                <h2 className="text-base font-semibold">{t(`features.${key}.title`)}</h2>
                <p className="mt-2 text-sm text-slate">{t(`features.${key}.body`)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-6 pb-24">
          <div className="flex flex-col items-start gap-4 rounded-card border border-ink-2/10 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold">{t("appTitle")}</h2>
              <p className="mt-2 max-w-2xl text-sm text-slate">{t("appBody")}</p>
            </div>
            <a
              href={`mailto:contact@smetka.mk?subject=${encodeURIComponent(t("notifySubject"))}`}
              className="shrink-0 rounded-control bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-hover"
            >
              {t("notify")}
            </a>
          </div>
        </section>

        <BrandsSection />

        <footer className="mx-auto max-w-5xl px-6 pb-12 text-center text-xs text-slate">{t("footer")}</footer>
      </main>
    </>
  );
};

export default LandingPage;
