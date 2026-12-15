import type { IBrandPage, ICompanyPage, IProductPage } from '@smetka/shared-types';

import { isAsideOffer } from './offer.helpers';
import { SITE_CONTACT_EMAIL, SITE_FACEBOOK_URL, SITE_INSTAGRAM_URL, SITE_NAME, SITE_URL } from '@/utils/constants/site.constants';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { routing, type TLocale } from '@/i18n/routing';

// a JSON-LD object as the text of a <script type="application/ld+json">;
// "<" is escaped so a name can't close the script tag
export const jsonLdText = (value: object): string => JSON.stringify(value).replace(/</g, '\\u003c');

/** a translator for the keys a helper uses (getTranslations of its namespace fits) */
export type TMetaTranslator<TKey extends string> = (key: TKey, values?: Record<string, string | number>) => string;

// the product's description for search results, in the page's language:
// the cheapest chain and how many were compared
export const productDescription = (p: IProductPage, locale: TLocale, t: TMetaTranslator<'description' | 'descriptionOne' | 'descriptionNone'>): string => {
  const name = localName(locale, { mk: p.name, en: p.nameEn });
  const confirmed = p.offers.filter((o) => !isAsideOffer(o));
  const best = confirmed[0];
  if (!best) return t('descriptionNone', { name });
  const values = { name, price: formatDenars(best.price, locale), chain: best.chain.name, count: confirmed.length };
  return t(confirmed.length > 1 ? 'description' : 'descriptionOne', values);
};

// schema.org Product with every chain's price that day as an AggregateOffer
// (unconfirmed and second-class prices left out: they're never "the lowest price").
// null when no price is left: Google treats a Product without offers, review
// or aggregateRating as a critical error, and we have no reviews or ratings
export const productJsonLd = (p: IProductPage, locale: TLocale): object | null => {
  const offers = p.offers.filter((o) => !isAsideOffer(o));
  const prices = offers.map((o) => o.price);
  if (!prices.length) return null;
  const url = `${SITE_URL}${localePath(locale, `/products/${p.goldProductId}`)}`;
  const name = localName(locale, { mk: p.name, en: p.nameEn });
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    alternateName: otherNames(name, [p.name, p.nameEn]),
    url,
    image: p.imageUrls.map(resolveAssetUrl),
    category: p.category ? localName(locale, { mk: p.category.name, en: p.category.nameEn, sq: p.category.nameSq }) : undefined,
    brand: p.brand ? { '@type': 'Brand', name: localName(locale, { mk: p.brand.name, en: p.brand.nameEn }) } : undefined,
    offers: {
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
    },
  };
};

// the brand's description for search results, in the page's language; the
// brand's own blurb (written in English) leads only on the English page
export const brandDescription = (b: IBrandPage, locale: TLocale, t: TMetaTranslator<'description' | 'descriptionMaker'>): string => {
  const name = localName(locale, { mk: b.brand.name, en: b.brand.nameEn });
  const m = b.brand.manufacturer;
  const maker = m ? localName(locale, { mk: m.name, en: m.nameEn }) : undefined;
  const intro = locale === 'en' && b.brand.description ? `${b.brand.description.slice(0, 120).trim()} ` : '';
  return intro + t(maker ? 'descriptionMaker' : 'description', { name, maker: maker ?? '', count: b.productCount });
};

export const brandJsonLd = (b: IBrandPage, locale: TLocale): object => {
  const name = localName(locale, { mk: b.brand.name, en: b.brand.nameEn });
  return {
    '@context': 'https://schema.org',
    '@type': 'Brand',
    name,
    alternateName: otherNames(name, [b.brand.name, b.brand.nameEn]),
    url: `${SITE_URL}${localePath(locale, `/brands/${b.brand.id}`)}`,
    logo: b.brand.logoUrl ? resolveAssetUrl(b.brand.logoUrl) : undefined,
    description: b.brand.description,
    sameAs: b.brand.websiteUrl ? [b.brand.websiteUrl] : undefined,
  };
};

export const companyName = (c: ICompanyPage, locale: TLocale): string =>
  localName(locale, { mk: c.company.name, en: c.company.nameEn, sq: c.company.nameSq });

export const companyDescription = (c: ICompanyPage, locale: TLocale, t: TMetaTranslator<'description'>): string => {
  const intro = locale === 'en' && c.company.description ? `${c.company.description.slice(0, 120).trim()} ` : '';
  return intro + t('description', {
    name: companyName(c, locale),
    brands: c.madeBrands.length + c.distributedBrands.length,
    count: c.productCount,
  });
};

// schema.org Organization: the company, its site and the brands on its page
export const companyJsonLd = (c: ICompanyPage, locale: TLocale): object => {
  const name = companyName(c, locale);
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name,
    alternateName: otherNames(name, [c.company.name, c.company.nameEn, c.company.nameSq]),
    url: `${SITE_URL}${localePath(locale, `/companies/${c.company.id}`)}`,
    logo: c.company.logoUrl ? resolveAssetUrl(c.company.logoUrl) : undefined,
    description: c.company.description,
    sameAs: c.company.websiteUrl ? [c.company.websiteUrl] : undefined,
    brand: c.madeBrands.length
      ? c.madeBrands.map((b) => ({
          '@type': 'Brand',
          name: localName(locale, { mk: b.name, en: b.nameEn }),
          url: `${SITE_URL}${localePath(locale, `/brands/${b.id}`)}`,
        }))
      : undefined,
  };
};

// the item's names other than the one shown, for alternateName (a search in
// either script finds it); undefined when there are none
const otherNames = (shown: string, names: (string | undefined)[]): string | undefined => {
  const rest = [...new Set(names.filter((n): n is string => !!n && n.trim().toLowerCase() !== shown.trim().toLowerCase()))];
  return rest.length ? rest.join(' / ') : undefined;
};

// the site itself, for the home page: who publishes it (Organization) and the
// site's name in each language (WebSite), which Google uses for the site name
// in results
export const siteJsonLd = (locale: TLocale, description: string): object => ({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: SITE_NAME,
      alternateName: 'Smetka',
      url: SITE_URL,
      logo: `${SITE_URL}/icon1.png`,
      email: SITE_CONTACT_EMAIL,
      sameAs: [SITE_FACEBOOK_URL, SITE_INSTAGRAM_URL],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: SITE_NAME,
      alternateName: 'Smetka',
      url: `${SITE_URL}${localePath(locale, '/')}`,
      description,
      inLanguage: locale,
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ],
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
