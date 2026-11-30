import type { Metadata } from 'next';
import { Geist, Geist_Mono, PT_Mono } from 'next/font/google';
import Script from 'next/script';
import './globals.css';

import { THEME_INIT_SCRIPT } from '@/utils/constants/theme.constants';

import { Providers } from '@/components/providers/providers.component';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });
// the Сметка wordmark (one weight only)
const ptMono = PT_Mono({ variable: '--font-pt-mono', weight: '400', subsets: ['cyrillic', 'latin'] });

export const metadata: Metadata = {
  title: 'Сметка Admin',
  // local tool, never indexed
  robots: { index: false, follow: false },
  // img.smetka.mk's Cloudflare hotlink protection refuses .png/.jpg asked
  // for from another site (this runs on localhost); with no referrer it serves them
  referrer: 'no-referrer',
};

const RootLayout = ({ children }: LayoutProps<'/'>) => (
  // suppressHydrationWarning: THEME_INIT_SCRIPT adds the .dark class before React hydrates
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

export default RootLayout;
