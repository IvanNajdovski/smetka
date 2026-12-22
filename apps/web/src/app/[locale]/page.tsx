import { getTranslations, setRequestLocale } from "next-intl/server";
import type { TLocale } from "@/i18n/routing";
import type { Metadata } from "next";
import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { jsonLdText, localeAlternates, siteJsonLd } from "@/utils/helpers/seo.helpers";
import { serverApiClient } from "@/api/server-api-client";
import { COLLECTIONS_QUERY_KEY, LANDING_HERO_CHAINS_QUERY_KEY, LANDING_HERO_QUERY_KEY } from "@/api/queries/landing/landing.queries";

import { ChainHero } from "@/components/layouts/chain-hero/chain-hero.component";
import { ContinueShopping } from "@/components/lists/continue-shopping/continue-shopping.component";
import { HomeLazySections } from "@/components/layouts/home-lazy-sections/home-lazy-sections.component";
import { SeasonStrip } from "@/components/layouts/season-strip/season-strip.component";
import { Header } from "@/components/layouts/header/header.component";
import { HomeAbout } from "@/components/layouts/home-about/home-about.component";
import { AppTeaser } from "@/components/layouts/app-teaser/app-teaser.component";
import { SiteFooter } from "@/components/layouts/site-footer/site-footer.component";

// rendered per request: the API puts the unpaid chains in a new random
// order on every call, and a cached page would freeze one order for everyone
export const dynamic = "force-dynamic";

// the hero's data on the server (both calls are fast, cached by the API), so
// the page arrives with the slides drawn: before, the hero (the largest
// paint) waited for the scripts and then these calls, and its skeletons
// shifted the page as they filled. The header menu and the footer read the
// same chains query. An API that's down leaves the client to fetch, as before.
const heroState = async () => {
  const queryClient = new QueryClient();
  const [chains, hero, collections] = await Promise.allSettled([
    serverApiClient.getLandingHeroChains(),
    serverApiClient.getLandingHero(),
    serverApiClient.getCollections(),
  ]);
  if (chains.status === "fulfilled") queryClient.setQueryData(LANDING_HERO_CHAINS_QUERY_KEY, chains.value);
  if (hero.status === "fulfilled") queryClient.setQueryData(LANDING_HERO_QUERY_KEY, hero.value);
  // the "In season" strip under the hero and the header's seasonal link
  if (collections.status === "fulfilled") queryClient.setQueryData(COLLECTIONS_QUERY_KEY, collections.value);
  return dehydrate(queryClient);
};

// the home page's own canonical and language versions; the layout sets
// none, so a page without its own (404s, noindex pages) sends no canonical
// rather than pointing search engines at the home page
export const generateMetadata = async ({ params }: PageProps<"/[locale]">): Promise<Metadata> => {
  const { locale } = await params;
  return { alternates: localeAlternates(locale, "/") };
};

const LandingPage = async ({ params }: PageProps<"/[locale]">) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  const [t, state] = await Promise.all([getTranslations({ locale: locale as TLocale, namespace: "Metadata" }), heroState()]);

  return (
    <HydrationBoundary state={state}>
      <Header />
      <main className="flex-1">
        {/* who publishes the site and its product search, for search engines */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(siteJsonLd(locale as TLocale, t("description"))) }} />
        <div className="mx-auto w-full max-w-6xl px-4 pt-4 empty:hidden sm:px-6">
          <ContinueShopping />
        </div>
        <ChainHero />
        <SeasonStrip />
        <HomeLazySections />
        <HomeAbout />
        <AppTeaser />
      </main>
      <SiteFooter />
    </HydrationBoundary>
  );
};

export default LandingPage;
