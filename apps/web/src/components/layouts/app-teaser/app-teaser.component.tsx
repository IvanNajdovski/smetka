import { useTranslations } from 'next-intl';

import { PhoneMockup } from '@/components/icons/phone-mockup/phone-mockup.component';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import { GOOGLE_PLAY_URL } from '@/utils/constants/site.constants';

// the Android app on the fixed dark brand band, with its Google Play link; a
// drawn phone beside the text on wide screens, rising from the band's bottom edge below it
export const AppTeaser = () => {
  const t = useTranslations('Home');

  return (
    <section aria-labelledby="app-heading" className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
      <div className="relative overflow-hidden rounded-card bg-ink px-6 py-10 text-paper sm:px-10 sm:py-12">
        <div className="relative flex flex-col items-start gap-6 lg:pr-56">
          <div className="max-w-2xl">
            <h2 id="app-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {t('appTitle')}
            </h2>
            <p className="mt-3 text-paper/75">{t(RECEIPTS_ENABLED ? 'appBody' : 'appBodyPrices')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <a
              href={GOOGLE_PLAY_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-umami-event="app-store"
              data-umami-event-from="home"
              className="shrink-0 rounded-control bg-paper px-5 py-3 text-sm font-semibold text-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper"
            >
              {t('appGet')}
            </a>
            <p className="text-sm text-paper/75">{t('appFree')}</p>
          </div>
        </div>
        <PhoneMockup className="pointer-events-none relative mx-auto mt-8 -mb-36 w-40 sm:-mb-40 lg:absolute lg:top-8 lg:right-10 lg:m-0 lg:w-44 lg:rotate-6" />
      </div>
    </section>
  );
};
