import Script from 'next/script';

import { UMAMI_DOMAINS, UMAMI_URL, UMAMI_WEBSITE_ID, UNTRACKED_PATHS } from '@/utils/constants/analytics.constants';

// Umami's before-send hook: drops account pages and strips query strings
// from every URL it reports (data-exclude-search does the page views; this
// covers events and referrers on our own pages too)
const BEFORE_SEND = `window.smetkaBeforeSend=function(type,payload){var u=payload&&payload.url||'';if(${UNTRACKED_PATHS}.test(u.split('?')[0]))return false;return payload;};`;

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
