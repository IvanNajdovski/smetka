import Script from 'next/script';

import { UMAMI_DOMAINS, UMAMI_URL, UMAMI_WEBSITE_ID } from '@/utils/constants/analytics.constants';

import { BEFORE_SEND } from './analytics-script.helpers';

// The Umami tag: page views (client-side navigation included) and the
// events in AnalyticsEventEnum. No cookies, nothing in browser storage.
// Renders nothing unless both settings are set.
export const AnalyticsScript = () => {
  if (!UMAMI_URL || !UMAMI_WEBSITE_ID) return null;
  return (
    <>
      <Script id="umami-before-send" strategy="afterInteractive">
        {BEFORE_SEND}
      </Script>
      <Script
        src={`${UMAMI_URL}/script.js`}
        strategy="afterInteractive"
        data-website-id={UMAMI_WEBSITE_ID}
        data-host-url={UMAMI_URL}
        data-exclude-search="true"
        data-exclude-hash="true"
        data-before-send="smetkaBeforeSend"
        {...(UMAMI_DOMAINS ? { 'data-domains': UMAMI_DOMAINS } : {})}
      />
    </>
  );
};
