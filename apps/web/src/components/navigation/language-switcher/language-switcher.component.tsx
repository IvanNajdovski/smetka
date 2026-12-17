'use client';

import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { CheckIcon, ChevronDownIcon } from '@heroicons/react/16/solid';
import { useLocale, useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';


import { LANGUAGE_OPTIONS } from './language-switcher.constants';

// the header's language picker: a small button with the current language's
// code opening a menu of the three, each named in itself; a choice keeps the
// page and only swaps the locale (Macedonian has no prefix, /en and /sq do).
// No cookie: the URL decides.
export const LanguageSwitcher = () => {
  const t = useTranslations('Header');
  const locale = useLocale();
  const pathname = usePathname();

  const current = LANGUAGE_OPTIONS.find((o) => o.locale === locale) ?? LANGUAGE_OPTIONS[0];

  return (
    <Menu>
      <MenuButton
        // the name starts with the visible code (МК), as voice control users say what they see
        aria-label={`${current.short} · ${t('language')}: ${current.name}`}
        className="flex items-center gap-0.5 rounded-control px-2 py-2 text-xs font-medium text-slate transition-colors hover:bg-ink-2/5 hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-open:text-ink-2"
      >
        {current.short}
        <ChevronDownIcon aria-hidden className="size-3" />
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        className="z-50 mt-1 min-w-36 rounded-card border border-line bg-surface p-1 shadow-lg focus:outline-none"
      >
        {LANGUAGE_OPTIONS.map((option) => (
          <MenuItem key={option.locale}>
            <Link
              href={pathname}
              locale={option.locale}
              hrefLang={option.locale}
              onClick={() => {
                if (option.locale !== locale) AnalyticsServices.track(AnalyticsEventEnum.Language, { to: option.locale });
              }}
              lang={option.locale}
              aria-current={option.locale === locale ? 'true' : undefined}
              className="flex w-full items-center justify-between gap-3 rounded-control px-2.5 py-1.5 text-sm text-foreground data-focus:bg-teal-soft data-focus:text-teal"
            >
              {option.name}
              {option.locale === locale ? <CheckIcon aria-hidden className="size-3.5 text-teal" /> : null}
            </Link>
          </MenuItem>
        ))}
      </MenuItems>
    </Menu>
  );
};
