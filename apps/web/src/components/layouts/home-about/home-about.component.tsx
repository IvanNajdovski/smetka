import { useTranslations } from 'next-intl';

import { HOME_FEATURES, RECEIPT_EDGE_MASK } from './home-about.constants';

// the home page's "how it works": the pitch on the left, and what the site
// does today printed as a fiscal receipt on the right (numbered lines, dashed
// rules, a torn bottom edge, "Total: Free")
export const HomeAbout = () => {
  const t = useTranslations('Home');

  return (
    <section aria-labelledby="about-heading" className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
        <div className="lg:sticky lg:top-10">
          <p className="font-brand text-sm uppercase tracking-widest text-teal">{t('about.eyebrow')}</p>
          <h2 id="about-heading" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {t('about.title')}
          </h2>
          <p className="mt-5 text-lg text-slate text-pretty">{t('pitch')}</p>
        </div>

        <div className="drop-shadow-xl">
          <div className="bg-surface px-6 pb-10 pt-7 sm:px-8" style={{ mask: RECEIPT_EDGE_MASK, WebkitMask: RECEIPT_EDGE_MASK }}>
            <p className="text-center font-brand text-xl text-ink-2">Сметка</p>
            <p className="mt-1 text-center font-brand text-xs uppercase tracking-widest text-slate">
              {t('about.receipt')}
            </p>
            <ol className="mt-6 border-t border-dashed border-ink-2/30">
              {HOME_FEATURES.map(({ key, Icon }, i) => (
                <li key={key} className="flex gap-4 border-b border-dashed border-ink-2/30 py-5">
                  <span aria-hidden className="font-brand text-sm text-slate">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="flex items-center gap-2 text-base font-semibold">
                      <Icon aria-hidden className="size-5 shrink-0 text-teal" />
                      {t(`features.${key}.title`)}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate">{t(`features.${key}.body`)}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-5 flex items-baseline justify-between font-brand text-lg uppercase">
              <span>{t('about.total')}</span>
              <span className="text-teal">{t('about.totalValue')}</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
