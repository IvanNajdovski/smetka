import type { Metadata } from "next";
import { Geist, Geist_Mono, PT_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";

import { SITE_NAME, SITE_URL } from "@/utils/constants/site.constants";
import { THEME_INIT_SCRIPT } from "@/utils/constants/theme.constants";

import { Providers } from "@/components/providers/providers.component";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// the Сметка wordmark: a fiscal-printer feel, with real Cyrillic (one weight only)
const ptMono = PT_Mono({
  variable: "--font-pt-mono",
  weight: "400",
  subsets: ["cyrillic", "latin"],
});

export const metadata: Metadata = {
  // relative canonical and Open Graph URLs resolve against the public site
  metadataBase: new URL(SITE_URL),
  openGraph: { siteName: SITE_NAME },
  title: "Сметка — know what your groceries actually cost",
  description:
    "Scan your receipts, see what you actually spend, get your personal inflation rate, and hear about promotions on what you actually buy.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: THEME_INIT_SCRIPT adds the .dark class
    // before React hydrates, so <html>'s class differs from the server's
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${ptMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Script id="theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
