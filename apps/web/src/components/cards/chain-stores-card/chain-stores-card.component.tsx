'use client';

import { useMemo } from 'react';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ArrowRightIcon, ArrowTopRightOnSquareIcon, ChevronDownIcon } from '@heroicons/react/16/solid';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';

import { SUMMARY_TOWNS } from './chain-stores-card.constants';
import { groupByTown } from './chain-stores-card.helpers';
import type { IChainStoresCardProps } from './chain-stores-card.types';

// one chain on /chains, full width: logo, name, store / town / product /
// promotion counts, links to its page and website; a row of its products at
// its own price (promotions first); and its stores folded away under a bar
// naming its biggest towns, opening into town columns in a scrolling panel
export const ChainStoresCard = ({ item, stores = item.stores, defaultOpen = false }: IChainStoresCardProps) => {
  const t = useTranslations('ChainDirectory');
  const { chain } = item;
  // an API from before the products were added sends none
  const products = item.products ?? [];

  const towns = useMemo(() => groupByTown(stores), [stores]);
  const named = towns.filter((g) => g.town !== undefined);
  const summary = named.slice(0, SUMMARY_TOWNS).map((g) => `${g.town} ${g.stores.length}`);
  const moreTowns = named.length - summary.length;
  const facts = [
    stores.length ? t('stores', { count: stores.length }) : t('noStores'),
    named.length ? t('towns', { count: named.length }) : null,
    item.productCount ? t('products', { count: item.productCount }) : null,
    item.promoCount ? t('promos', { count: item.promoCount }) : null,
  ].filter(Boolean);

  return (
    <article className="min-w-0 rounded-card border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5">
        <Link
          href={`/chains/${chain.slug}`}
          aria-label={t('chainLink', { chain: chain.name })}
          className={`flex size-16 shrink-0 items-center justify-center rounded-card border border-line p-2 ${logoPlateClass(chain.logoOnDark)} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal`}
        >
          {chain.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
            <img src={resolveAssetUrl(chain.logoUrl)} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
          ) : (
            <span aria-hidden className="text-2xl font-semibold text-ink">
              {chain.name.charAt(0)}
            </span>
          )}
        </Link>
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="text-xl font-semibold tracking-tight">
            <Link href={`/chains/${chain.slug}`} className="hover:underline">
              {chain.name}
            </Link>
          </h2>
          <p className="mt-0.5 text-sm text-slate">{facts.join(' · ')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/chains/${chain.slug}`}
            className="inline-flex items-center gap-1.5 rounded-control bg-ink px-3.5 py-2 text-sm font-medium text-paper transition-colors hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {t('viewChain')}
            <ArrowRightIcon aria-hidden className="size-4" />
          </Link>
          {chain.websiteUrl ? (
            <a
              href={chain.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-control border border-line px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {t('website')}
              <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
            </a>
          ) : null}
        </div>
      </div>

      {products.length ? (
        <div className="min-w-0 border-t border-line px-4 py-4 sm:px-5">
          <h3 className="mb-3 text-xs font-medium tracking-wide text-slate uppercase">
            {item.promoCount ? t('productsPromoTitle') : t('productsTitle')}
          </h3>
          <HighlightProductList products={products} />
        </div>
      ) : null}

      {stores.length ? (
        <Disclosure defaultOpen={defaultOpen}>
          <DisclosureButton className="group flex w-full items-center justify-between gap-3 border-t border-line px-4 py-3 text-left text-sm transition-colors hover:bg-teal-soft/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal sm:px-5">
            <span className="min-w-0 truncate text-ink-2">
              {summary.join(' · ')}
              {moreTowns > 0 ? ` · ${t('moreTowns', { count: moreTowns })}` : ''}
            </span>
            <span className="flex shrink-0 items-center gap-1 font-medium text-teal">
              <span className="group-data-open:hidden">{t('showStores', { count: stores.length })}</span>
              <span className="hidden group-data-open:inline">{t('hideStores')}</span>
              <ChevronDownIcon aria-hidden className="size-4 transition-transform group-data-open:rotate-180" />
            </span>
          </DisclosureButton>
          <DisclosurePanel className="max-h-96 overflow-y-auto border-t border-line px-4 pb-4 sm:px-5">
            <div className="columns-1 gap-8 sm:columns-2 lg:columns-3">
              {towns.map((g) => (
                <section key={g.town ?? ''} className="break-inside-avoid pt-4">
                  <h4 className="text-xs font-medium tracking-wide text-slate uppercase">
                    {g.town ?? t('noTown')} <span className="font-normal">· {g.stores.length}</span>
                  </h4>
                  <ul className="mt-1 divide-y divide-line">
                    {g.stores.map((s) => (
                      <li key={s.id} className="py-1.5">
                        <span className="block text-sm text-foreground">{s.name}</span>
                        {s.address ? <span className="block text-xs text-slate">{s.address}</span> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </DisclosurePanel>
        </Disclosure>
      ) : null}
    </article>
  );
};
