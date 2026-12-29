'use client';

import { useTranslations } from 'next-intl';
import { EnvelopeIcon } from '@heroicons/react/24/outline';

import { SocialIcon } from '@/components/icons/social-icon/social-icon.component';
import { AppLogo } from '@smetka/ui';

import { Link } from '@/i18n/navigation';
import { ACCOUNTS_ENABLED } from '@/utils/constants/features.constants';
import { GOOGLE_PLAY_URL } from '@/utils/constants/site.constants';
import { useLandingHeroChainsQuery } from '@/api/queries/landing/landing.queries';

import { RequestChainButton } from '@/components/buttons/request-chain-button/request-chain-button.component';
import { LanguageSwitcher } from '@/components/navigation/language-switcher/language-switcher.component';
import {
  PRODUCTS_PROMOTIONS_HASH,
  SHOW_PROMOTIONS_EVENT,
} from '@/components/layouts/products-section/products-section.constants';

import { FOOTER_CONTACT_EMAIL, FOOTER_SOCIAL_LINKS, FOOTER_LINK_CLASS } from './site-footer.constants';

// every page's footer: the wordmark and what the site is, the chains (from
// the hero's quick request, cached), the home page's sections, contact (with the store requests) and
// where the prices come from; then the year, the no-cookies note and the
// language switcher
export const SiteFooter = () => {
  const t = useTranslations('Footer');
  const { data } = useLandingHeroChainsQuery();

  const chains = (data?.slides ?? []).map((s) => s.chain).sort((a, b) => a.name.localeCompare(b.name, 'mk'));

  return (
    <footer className="mt-auto border-t border-line bg-surface/40">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-[minmax(0,4fr)_minmax(0,4fr)_minmax(0,3fr)_minmax(0,3fr)]">
        <div>
          <Link href="/" className="inline-flex items-center gap-2 text-ink-2">
            <AppLogo className="h-7 w-auto" />
            <span className="font-brand text-xl">Сметка</span>
          </Link>
          <p className="mt-4 text-base font-medium text-foreground">{t('slogan')}</p>
          <p className="mt-1 max-w-xs text-sm text-slate">{t('tagline')}</p>
        </div>

        <nav aria-labelledby="footer-chains">
          <h2 id="footer-chains" className="font-brand text-xs uppercase tracking-widest text-slate">
            {t('chains')}
          </h2>
          <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {chains.map((chain) => (
              <li key={chain.id} className="min-w-0">
                <Link href={`/chains/${chain.slug}`} className={`${FOOTER_LINK_CLASS} max-w-full truncate align-top`}>
                  {chain.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-labelledby="footer-explore">
          <h2 id="footer-explore" className="font-brand text-xs uppercase tracking-widest text-slate">
            {t('explore')}
          </h2>
          <ul className="mt-4 flex flex-col gap-2 text-sm">
            <li>
              <Link href="/" className={FOOTER_LINK_CLASS}>
                {t('home')}
              </Link>
            </li>
            <li>
              <Link
                href={`/#${PRODUCTS_PROMOTIONS_HASH}`}
                onClick={() => window.dispatchEvent(new Event(SHOW_PROMOTIONS_EVENT))}
                className={FOOTER_LINK_CLASS}
              >
                {t('products')}
              </Link>
            </li>
            <li>
              <Link href="/#top-brands-heading" className={FOOTER_LINK_CLASS}>
                {t('brands')}
              </Link>
            </li>
            <li>
              <Link href="/brands" className={FOOTER_LINK_CLASS}>
                {t('allBrands')}
              </Link>
            </li>
            <li>
              <Link href="/chains" className={FOOTER_LINK_CLASS}>
                {t('allChains')}
              </Link>
            </li>
            <li>
              <a
                href={GOOGLE_PLAY_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-umami-event="app-store"
                data-umami-event-from="footer"
                className={FOOTER_LINK_CLASS}
              >
                {t('androidApp')}
              </a>
            </li>
          </ul>
        </nav>

        <div>
          <h2 className="font-brand text-xs uppercase tracking-widest text-slate">{t('contact')}</h2>
          <a href={`mailto:${FOOTER_CONTACT_EMAIL}`} data-umami-event="contact-email" className={`mt-4 inline-flex items-center gap-2 text-sm ${FOOTER_LINK_CLASS}`}>
            <EnvelopeIcon aria-hidden className="size-4" />
            {FOOTER_CONTACT_EMAIL}
          </a>
          <ul aria-label={t('social')} className="mt-3 flex items-center gap-2">
            {FOOTER_SOCIAL_LINKS.map((l) => (
              <li key={l.network}>
                <a
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer me"
                  data-umami-event="social"
                  data-umami-event-network={l.network}
                  aria-label={t(l.network === 'facebook' ? 'facebook' : 'instagram')}
                  className="flex size-9 items-center justify-center rounded-control border border-line text-ink-2 transition-colors hover:border-teal hover:text-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  <SocialIcon network={l.network} className="size-4" />
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-col items-start gap-3">
            <RequestChainButton />
            <RequestChainButton owner />
          </div>
          <p className="mt-4 text-xs text-slate">{t('source')}</p>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-5 text-xs text-slate sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            {t('rights', { year: String(new Date().getFullYear()) })}
            <span aria-hidden className="mx-2">·</span>
            {t(ACCOUNTS_ENABLED ? 'disclaimerWithAccounts' : 'disclaimer')}
          </p>
          <nav aria-label={t('legal')} className="flex items-center gap-4">
            <Link href="/privacy" className={FOOTER_LINK_CLASS}>
              {t('privacy')}
            </Link>
            <Link href="/terms" className={FOOTER_LINK_CLASS}>
              {t('terms')}
            </Link>
          </nav>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <span>{t('language')}</span>
            <LanguageSwitcher />
          </div>
        </div>
      </div>
    </footer>
  );
};
