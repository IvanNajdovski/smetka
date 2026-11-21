'use client';

import Link from 'next/link';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { ArrowRightStartOnRectangleIcon, HeartIcon, WrenchScrewdriverIcon } from '@heroicons/react/20/solid';

import { avatarInitial } from './user-menu.helpers';
import type { IUserMenuProps } from './user-menu.types';

const ITEM_CLASS =
  'flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-sm text-foreground data-focus:bg-teal-soft data-focus:text-teal';

// the header's account button: a round avatar with the email's first letter;
// the popup shows who is signed in, then My products, Admin (admins only)
// and Log out. Headless UI handles focus, arrow keys and Escape.
export const UserMenu = ({ email, isAdmin, onLogout }: IUserMenuProps) => (
  <Menu>
    <MenuButton
      aria-label={`Account menu for ${email}`}
      className="flex size-9 items-center justify-center rounded-full bg-teal text-sm font-semibold text-paper transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-open:ring-2 data-open:ring-teal/30"
    >
      {avatarInitial(email)}
    </MenuButton>
    <MenuItems
      anchor="bottom end"
      transition
      className="z-50 w-64 origin-top-right rounded-card border border-line bg-surface p-1.5 shadow-xl shadow-ink/10 [--anchor-gap:8px] focus:outline-none data-closed:scale-95 data-closed:opacity-0 transition duration-100 ease-out"
    >
      <div className="px-3 pt-2 pb-2.5">
        <p className="text-xs text-slate">Signed in as</p>
        <p className="truncate text-sm font-medium text-foreground" title={email}>
          {email}
        </p>
      </div>
      <MenuSeparator className="my-1 h-px bg-line" />
      <MenuItem>
        <Link href="/my-products" className={ITEM_CLASS}>
          <HeartIcon aria-hidden className="size-4 text-slate" />
          My products
        </Link>
      </MenuItem>
      {isAdmin ? (
        <MenuItem>
          <Link href="/admin" className={ITEM_CLASS}>
            <WrenchScrewdriverIcon aria-hidden className="size-4 text-slate" />
            Admin
          </Link>
        </MenuItem>
      ) : null}
      <MenuSeparator className="my-1 h-px bg-line" />
      <MenuItem>
        <button type="button" onClick={onLogout} className={ITEM_CLASS}>
          <ArrowRightStartOnRectangleIcon aria-hidden className="size-4 text-slate" />
          Log out
        </button>
      </MenuItem>
    </MenuItems>
  </Menu>
);
