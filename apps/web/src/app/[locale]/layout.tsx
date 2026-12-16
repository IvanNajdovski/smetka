import type { Metadata } from "next";
import { Geist, Geist_Mono, PT_Mono } from "next/font/google";
import Script from "next/script";
import { AnalyticsScript } from "@/components/providers/analytics-script/analytics-script.component";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import "../globals.css";

import { routing, type TLocale } from "@/i18n/routing";
import { SITE_NAME, SHARE_IMAGE_PATH, SITE_URL } from "@/utils/constants/site.constants";
import { THEME_INIT_SCRIPT } from "@/utils/constants/theme.constants";

import { Providers } from "@/components/providers/providers.component";

// Cyrillic for Macedonian, Latin for English and Albanian (ë and ç are in it)
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "cyrillic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "cyrillic"],
});

// the Сметка wordmark: a fiscal-printer feel, with real Cyrillic (one weight only)
const ptMono = PT_Mono({
  variable: "--font-pt-mono",
  weight: "400",
  subsets: ["cyrillic", "latin"],
});

// every language is rendered ahead of time
export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

export const generateMetadata = async ({ params }: LayoutProps<"/[locale]">): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: "Metadata" });
  return {
    // relative canonical and Open Graph URLs resolve against the public site
    metadataBase: new URL(SITE_URL),
    // the default share card (logo + slogan, public/og-image.png); chain,
    // brand and product pages send their own logo or photo instead
    openGraph: {
      siteName: SITE_NAME,
      images: [{ url: SHARE_IMAGE_PATH, width: 1200, height: 630, alt: t("title") }],
    },
    twitter: { card: "summary_large_image" },
    // lets Google show our photos at full size in results and Discover
    // (pages that set their own robots, like noindex ones, replace this)
    robots: { "max-image-preview": "large" },
    title: t("title"),
    description: t("description"),
  };
};

const RootLayout = async ({ children, params }: LayoutProps<"/[locale]">) => {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    // suppressHydrationWarning: THEME_INIT_SCRIPT adds the .dark class
    // before React hydrates, so <html>'s class differs from the server's
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${ptMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <Script id="theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
        <AnalyticsScript />
        <NextIntlClientProvider>
          <Providers>
            {/* the page in its own box, not straight in <body>: password
                managers and other extensions add nodes to <body> (on the
                login page especially), and React placing the next page's
                header, main and footer among them could put the footer first */}
            <div className="flex min-h-full flex-1 flex-col">{children}</div>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
