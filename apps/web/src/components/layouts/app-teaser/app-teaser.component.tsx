import { useTranslations } from 'next-intl';

import { PhoneMockup } from '@/components/icons/phone-mockup/phone-mockup.component';

// the coming app on the fixed dark brand band, with a mail link to be told
// when it launches (no accounts or forms in release 1); a drawn phone
// beside the text on wide screens, rising from the band's bottom edge below it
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
            {/* next phase (receipt scanning): put this line back and drop appBodyPrices
            <p className="mt-3 text-paper/75">{t('appBody')}</p> */}
            <p className="mt-3 text-paper/75">{t('appBodyPrices')}</p>
          </div>
          <a
            data-umami-event="app-notify"
            href={`mailto:contact@smetka.mk?subject=${encodeURIComponent(t('notifySubject'))}`}
            className="shrink-0 rounded-control bg-paper px-5 py-3 text-sm font-semibold text-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper"
          >
            {t('notify')}
          </a>
        </div>
        <PhoneMockup className="pointer-events-none relative mx-auto mt-8 -mb-36 w-40 sm:-mb-40 lg:absolute lg:top-8 lg:right-10 lg:m-0 lg:w-44 lg:rotate-6" />
      </div>
    </section>
  );
};
