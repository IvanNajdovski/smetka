import type { IBrandPage, IProductPage } from '@smetka/shared-types';

import { isAsideOffer } from './offer.helpers';
import { SITE_URL } from '@/utils/constants/site.constants';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { routing } from '@/i18n/routing';

// a JSON-LD object as the text of a <script type="application/ld+json">;
// "<" is escaped so a name can't close the script tag
export const jsonLdText = (value: object): string => JSON.stringify(value).replace(/</g, '\\u003c');

// "English — Македонски" when the two differ, so a search in either finds it
export const bilingualName = (name: string, nameEn?: string): string =>
  nameEn && nameEn.trim().toLowerCase() !== name.trim().toLowerCase() ? `${nameEn} — ${name}` : name;

export const productDescription = (p: IProductPage): string => {
  const name = bilingualName(p.name, p.nameEn);
  const confirmed = p.offers.filter((o) => !isAsideOffer(o));
  const best = confirmed[0];
  if (!best) return `${name}: brand and prices at the chains in North Macedonia.`;
  const chains = confirmed.length;
  return `${name}: from ${formatDenars(best.price)} at ${best.chain.name}${
    chains > 1 ? `, ${chains} chains compared` : ''
  }. Today's prices in North Macedonia from the chains' own price lists.`;
};

// schema.org Product with every chain's price that day as an AggregateOffer
// (unconfirmed and second-class prices left out: they're never "the lowest price")
export const productJsonLd = (p: IProductPage): object => {
  const offers = p.offers.filter((o) => !isAsideOffer(o));
  const prices = offers.map((o) => o.price);
  const url = `${SITE_URL}/products/${p.goldProductId}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.nameEn ?? p.name,
    alternateName: p.nameEn ? p.name : undefined,
    url,
    image: p.imageUrls.map(resolveAssetUrl),
    category: p.category ? (p.category.nameEn ?? p.category.name) : undefined,
    brand: p.brand ? { '@type': 'Brand', name: p.brand.nameEn ?? p.brand.name } : undefined,
    offers: prices.length
      ? {
          '@type': 'AggregateOffer',
          priceCurrency: 'MKD',
          lowPrice: Math.min(...prices),
          highPrice: Math.max(...prices),
          offerCount: prices.length,
          offers: offers.map((o) => ({
            '@type': 'Offer',
            priceCurrency: 'MKD',
            price: o.price,
            url,
            seller: { '@type': 'Organization', name: o.chain.name },
          })),
        }
      : undefined,
  };
};

export const brandDescription = (b: IBrandPage): string => {
  const name = bilingualName(b.brand.name, b.brand.nameEn);
  const maker = b.brand.manufacturer ? ` by ${b.brand.manufacturer.nameEn ?? b.brand.manufacturer.name}` : '';
  const intro = b.brand.description ? `${b.brand.description.slice(0, 120).trim()} ` : '';
  return `${intro}${name}${maker}: ${b.productCount} ${b.productCount === 1 ? 'product' : 'products'} with today's prices at the chains in North Macedonia.`;
};

export const brandJsonLd = (b: IBrandPage): object => ({
  '@context': 'https://schema.org',
  '@type': 'Brand',
  name: b.brand.nameEn ?? b.brand.name,
  alternateName: b.brand.nameEn ? b.brand.name : undefined,
  url: `${SITE_URL}/brands/${b.brand.id}`,
  logo: b.brand.logoUrl ? resolveAssetUrl(b.brand.logoUrl) : undefined,
  description: b.brand.description,
  sameAs: b.brand.websiteUrl ? [b.brand.websiteUrl] : undefined,
});

// canonical and hreflang links for a page in every language: Macedonian has
// no prefix (and is x-default), English and Albanian live under /en and /sq.
// Relative paths resolve against metadataBase (NEXT_PUBLIC_SITE_URL).
export const localePath = (locale: string, path: string): string =>
  locale === routing.defaultLocale ? path : `/${locale}${path === '/' ? '' : path}`;

export const localeAlternates = (locale: string, path: string) => ({
  canonical: localePath(locale, path),
  languages: {
    ...Object.fromEntries(routing.locales.map((l) => [l, localePath(l, path)])),
    'x-default': localePath(routing.defaultLocale, path),
  },
});

export interface IJsonLdLink {
  name: string;
  /** a locale-free path, e.g. /products */
  path: string;
}

const absoluteUrl = (locale: string, path: string) => `${SITE_URL}${localePath(locale, path)}`;

// schema.org BreadcrumbList: Google shows it in place of the URL in results
export const breadcrumbJsonLd = (locale: string, items: IJsonLdLink[]): object => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((item, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: item.name,
    item: absoluteUrl(locale, item.path),
  })),
});

// schema.org ItemList of the pages an index page links to (a "summary page" list)
export const itemListJsonLd = (locale: string, name: string, items: IJsonLdLink[]): object => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name,
  numberOfItems: items.length,
  itemListElement: items.map((item, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: item.name,
    url: absoluteUrl(locale, item.path),
  })),
});
