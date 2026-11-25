import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import type { TLocale } from "@/i18n/routing";
import { use } from "react";

import { BrandsSection } from "@/components/layouts/brands-section/brands-section.component";
import { ChainHero } from "@/components/layouts/chain-hero/chain-hero.component";
import { DealsSection } from "@/components/layouts/deals-section/deals-section.component";
import { Header } from "@/components/layouts/header/header.component";

// the four app features, as keys of Home.features
const FEATURES = ["scan", "spend", "inflation", "promotions"] as const;

const LandingPage = ({ params }: PageProps<"/[locale]">) => {
  const { locale } = use(params);
  setRequestLocale(locale as TLocale);
  const t = useTranslations("Home");

  return (
    <>
      <Header />
      <main className="flex-1">
        <ChainHero />
        <DealsSection />

        <section className="mx-auto flex max-w-3xl flex-col gap-6 px-6 pb-16 text-center">
          <p className="text-lg text-slate text-balance">{t("pitch")}</p>
          <div className="flex items-center justify-center gap-4">
            <a
              href={`mailto:contact@smetka.mk?subject=${encodeURIComponent(t("notifySubject"))}`}
              className="rounded-chip bg-ink px-6 py-3 text-sm font-medium text-paper transition-colors hover:bg-ink-hover"
            >
              {t("notify")}
            </a>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-6 pb-24">
          <div className="grid gap-6 sm:grid-cols-2">
            {FEATURES.map((key) => (
              <div key={key} className="rounded-2xl border border-ink-2/10 p-6">
                <h2 className="text-base font-semibold">{t(`features.${key}.title`)}</h2>
                <p className="mt-2 text-sm text-slate">{t(`features.${key}.body`)}</p>
              </div>
            ))}
          </div>
        </section>

        <BrandsSection />

        <footer className="mx-auto max-w-5xl px-6 pb-12 text-center text-xs text-slate">{t("footer")}</footer>
      </main>
    </>
  );
};

export default LandingPage;
