'use client';

import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { ChevronDownIcon } from '@heroicons/react/16/solid';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useNavChains } from '@/hooks/use-nav-chains/use-nav-chains.hook';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

// the header's "Chains" (wide screens): a menu of every chain, logo and
// name, in two columns, with "All chains" (/chains) on top
export const ChainsMenu = () => {
  const t = useTranslations('Header');
  const chains = useNavChains();

  return (
    <Menu>
      <MenuButton className="flex items-center gap-1 rounded-control px-3 py-2 text-sm font-medium text-ink-2 transition-colors hover:bg-ink-2/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-open:text-foreground">
        {t('chains')}
        <ChevronDownIcon aria-hidden className="size-4 transition-transform in-data-open:rotate-180" />
      </MenuButton>
      <MenuItems
        anchor="bottom start"
        className="z-50 mt-1 w-[30rem] max-w-[calc(100vw-2rem)] rounded-card border border-line bg-surface p-2 shadow-lg focus:outline-none"
      >
        <MenuItem>
          <Link href="/chains" className="block rounded-control px-2.5 py-2 text-sm font-medium text-teal data-focus:bg-teal-soft">
            {t('allChains')}
          </Link>
        </MenuItem>
        <MenuSeparator className="my-1 h-px bg-line" />
        <div className="grid grid-cols-2 gap-0.5">
          {chains.map((c) => (
            <MenuItem key={c.id}>
              <Link
                href={`/chains/${c.slug}`}
                className="flex min-w-0 items-center gap-2.5 rounded-control px-2 py-1.5 text-sm text-foreground data-focus:bg-teal-soft data-focus:text-teal"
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
              </Link>
            </MenuItem>
          ))}
        </div>
      </MenuItems>
    </Menu>
  );
};
