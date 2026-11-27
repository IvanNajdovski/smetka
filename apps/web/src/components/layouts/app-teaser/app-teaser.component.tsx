import { useTranslations } from 'next-intl';
import { CameraIcon } from '@heroicons/react/24/outline';

// the coming app on the fixed dark brand band, with a mail link to be told
// when it launches (no accounts or forms in release 1)
export const AppTeaser = () => {
  const t = useTranslations('Home');

  return (
    <section aria-labelledby="app-heading" className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
      <div className="relative overflow-hidden rounded-card bg-ink px-6 py-10 text-paper sm:px-10 sm:py-12">
        <CameraIcon aria-hidden className="pointer-events-none absolute -right-6 -bottom-8 size-48 text-paper/5 sm:size-64" />
        <div className="relative flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <h2 id="app-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {t('appTitle')}
            </h2>
            <p className="mt-3 text-paper/75">{t('appBody')}</p>
          </div>
          <a
            data-umami-event="app-notify"
            href={`mailto:contact@smetka.mk?subject=${encodeURIComponent(t('notifySubject'))}`}
            className="shrink-0 rounded-control bg-paper px-5 py-3 text-sm font-semibold text-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper"
          >
            {t('notify')}
          </a>
        </div>
      </div>
    </section>
  );
};
