'use client';

import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { ArrowRightEndOnRectangleIcon, UserPlusIcon } from '@heroicons/react/20/solid';
import { UserIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { SIGNUP_ENABLED } from '@/utils/constants/features.constants';
import { authHref } from '@/utils/helpers/return-to.helpers';

import type { IGuestMenuProps } from './guest-menu.types';

const ITEM_CLASS =
  'flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-sm text-foreground data-focus:bg-teal-soft data-focus:text-teal';

// the header's account button while logged out (whenever accounts are on):
// the same round avatar spot as UserMenu, with a person icon; the popup says
// what an account adds, then Log in, and Sign up once sign-up is open
// (SIGNUP_ENABLED). Keeps the header to one button instead of two.
export const GuestMenu = ({ returnTo }: IGuestMenuProps) => {
  const t = useTranslations('Header');
  return (
    <Menu>
      <MenuButton
        aria-label={t('accountMenu')}
        className="flex size-9 items-center justify-center rounded-full border border-line bg-surface text-ink-2 transition-colors hover:border-ink-2/30 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-open:ring-2 data-open:ring-teal/30"
      >
        <UserIcon aria-hidden className="size-5" />
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        transition
        className="z-50 w-64 origin-top-right rounded-card border border-line bg-surface p-1.5 shadow-xl shadow-ink/10 [--anchor-gap:8px] focus:outline-none data-closed:scale-95 data-closed:opacity-0 transition duration-100 ease-out"
      >
        <p className="px-3 pt-2 pb-2.5 text-xs leading-relaxed text-slate">{t('accountHint')}</p>
        <MenuSeparator className="my-1 h-px bg-line" />
        <MenuItem>
          <Link href={authHref('/login', returnTo)} className={ITEM_CLASS}>
            <ArrowRightEndOnRectangleIcon aria-hidden className="size-4 text-slate" />
            {t('logIn')}
          </Link>
        </MenuItem>
        {SIGNUP_ENABLED ? (
          <MenuItem>
            <Link href={authHref('/signup', returnTo)} className={ITEM_CLASS}>
              <UserPlusIcon aria-hidden className="size-4 text-slate" />
              {t('signUp')}
            </Link>
          </MenuItem>
        ) : null}
      </MenuItems>
    </Menu>
  );
};
