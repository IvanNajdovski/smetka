'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { useBrandPageQuery, useLandingHeroChainsQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { BrandSummaryCard } from '@/components/cards/brand-summary-card/brand-summary-card.component';
import { BrandProductRow } from '@/components/lists/brand-product-row/brand-product-row.component';
import { ChainTabs } from '@/components/navigation/chain-tabs/chain-tabs.component';

// the home page's top brands: a logo picker (the hero's tile row), then the
// picked brand on the left and its products on a carousel on the right,
// with a search and its categories. The row is keyed by brand, so a new
// brand starts with an empty search and "All".
export const BrandSpotlight = () => {
  const t = useTranslations('BrandSpotlight');
  const localName = useLocalName();
  const { data } = useLandingHeroChainsQuery();
  const [selectedIndex, setSelectedIndex] = useState(0);

  const brands = data?.brands ?? [];
  const selected = brands[selectedIndex] ?? brands[0];
  const page = useBrandPageQuery(selected?.id ?? '', undefined, Boolean(selected));

  if (!selected) return null;
  const panelId = `brand-panel-${selected.id}`;

  return (
    <section aria-labelledby="top-brands-heading" className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <h2 id="top-brands-heading" className="text-2xl font-semibold tracking-tight">
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-slate">{t('subtitle')}</p>

      <div className="mt-5">
        <ChainTabs
          label={t('pickerLabel')}
          tabs={brands.map((b) => ({
            id: b.id,
            label: localName({ mk: b.name, en: b.nameEn }),
            logoUrl: b.logoUrl,
            logoOnDark: b.logoOnDark,
            panelId: `brand-panel-${b.id}`,
          }))}
          selectedIndex={selectedIndex}
          onSelect={setSelectedIndex}
        />
      </div>

      <div id={panelId} role="tabpanel" aria-labelledby={`${panelId}-tab`} className="mt-6 grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        {page.data ? (
          <>
            <BrandSummaryCard page={page.data} className="lg:self-start" />
            <BrandProductRow
              key={selected.id}
              brandId={selected.id}
              brandName={localName({ mk: selected.name, en: selected.nameEn })}
              categories={page.data.categories}
            />
          </>
        ) : page.isError ? (
          <p className="text-slate lg:col-span-2">{t('unavailable')}</p>
        ) : (
          <>
            <Skeleton className="h-80 rounded-card" />
            <Skeleton className="h-96 rounded-card" />
          </>
        )}
      </div>
    </section>
  );
};
