'use client';

import { useTranslations } from 'next-intl';

import { useLandingHeroChainsQuery } from '@/api/queries/landing/landing.queries';

import { BrandRibbon } from '@/components/lists/brand-ribbon/brand-ribbon.component';

// the bottom of the home page: the brands with the most products on the
// site, on the tilted band (from the hero's quick request, already loaded)
export const BrandsSection = () => {
  const t = useTranslations('Brands');
  const { data } = useLandingHeroChainsQuery();

  if (!data?.brands.length) return null;

  return (
    <section aria-labelledby="all-brands-title" className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
      <h2 id="all-brands-title" className="text-center text-2xl font-semibold tracking-tight">
        {t('onSmetka')}
      </h2>
      <BrandRibbon brands={data.brands} label={t('all')} className="mt-8" />
    </section>
  );
};
