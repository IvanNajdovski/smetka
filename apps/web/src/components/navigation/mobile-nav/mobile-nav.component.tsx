'use client';

import { CloseButton, Disclosure, DisclosureButton, DisclosurePanel, Popover, PopoverBackdrop, PopoverButton, PopoverPanel } from '@headlessui/react';
import { Bars3Icon, XMarkIcon } from '@heroicons/react/20/solid';
import { ChevronDownIcon } from '@heroicons/react/16/solid';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useNavChains } from '@/hooks/use-nav-chains/use-nav-chains.hook';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { MOBILE_NAV_ROW_CLASS } from './mobile-nav.constants';


// the header's menu on narrow screens: a hamburger opening a panel under the
// header with Chains (unfolds to every chain, "All chains" first), Brands,
// Companies (signed-in users only) and Products;
// following a link closes it. The panel hangs off the header, which is
// `relative`.
export const MobileNav = () => {
  const t = useTranslations('Header');
  const chains = useNavChains();
  const { isAuthenticated } = useAuth();

  return (
    <Popover className="md:hidden">
      <PopoverButton
        aria-label={t('menu')}
        className="group flex size-10 items-center justify-center rounded-control text-ink-2 transition-colors hover:bg-ink-2/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
      >
        <Bars3Icon aria-hidden className="size-6 group-data-open:hidden" />
        <XMarkIcon aria-hidden className="hidden size-6 group-data-open:block" />
      </PopoverButton>
      <PopoverBackdrop className="fixed inset-0 z-40 bg-ink/20" />
      <PopoverPanel
        aria-label={t('menu')}
        className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-5rem)] overflow-y-auto border-b border-line bg-background px-4 py-3 shadow-lg"
      >
        <nav className="flex flex-col">
          <Disclosure>
            <DisclosureButton className={`group ${MOBILE_NAV_ROW_CLASS}`}>
              {t('chains')}
              <ChevronDownIcon aria-hidden className="size-5 text-slate transition-transform group-data-open:rotate-180" />
            </DisclosureButton>
            <DisclosurePanel className="pb-2">
              <CloseButton as={Link} href="/chains" className="block rounded-control px-3 py-2.5 text-sm font-medium text-teal hover:bg-teal-soft">
                {t('allChains')}
              </CloseButton>
              <ul className="grid grid-cols-2 gap-0.5">
                {chains.map((c) => (
                  <li key={c.id} className="min-w-0">
                    <CloseButton
                      as={Link}
                      href={`/chains/${c.slug}`}
                      className="flex min-w-0 items-center gap-2.5 rounded-control px-3 py-2 text-sm text-foreground hover:bg-teal-soft hover:text-teal"
                    >
                      <span className={`flex size-7 shrink-0 items-center justify-center rounded-control border border-line p-0.5 ${logoPlateClass(c.logoOnDark)}`}>
                        {c.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                          <img src={resolveAssetUrl(c.logoUrl)} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
                        ) : (
                          <span aria-hidden className="text-xs font-semibold text-ink">
                            {c.name.charAt(0)}
                          </span>
                        )}
                      </span>
                      <span className="truncate">{c.name}</span>
                    </CloseButton>
                  </li>
                ))}
              </ul>
            </DisclosurePanel>
          </Disclosure>
          <CloseButton as={Link} href="/brands" className={MOBILE_NAV_ROW_CLASS}>
            {t('brands')}
          </CloseButton>
          {isAuthenticated ? (
            <CloseButton as={Link} href="/companies" className={MOBILE_NAV_ROW_CLASS}>
              {t('companies')}
            </CloseButton>
          ) : null}
          <CloseButton as={Link} href="/products" className={MOBILE_NAV_ROW_CLASS}>
            {t('products')}
          </CloseButton>
        </nav>
      </PopoverPanel>
    </Popover>
  );
};
