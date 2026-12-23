'use client';

import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { BookmarkIcon, EllipsisHorizontalIcon, XMarkIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import type { IShopMenuProps } from './shop-menu.types';

const ITEM = 'flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm font-medium';

// /shop's three-dot menu, on every step: Save as list, and Cancel (which asks first)
export const ShopMenu = ({ isBusy, onSaveAsList, onCancel }: IShopMenuProps) => {
  const t = useTranslations('Shop');
  if (!onSaveAsList && !onCancel) return null;
  return (
    <Menu as="div" className="relative shrink-0">
      <MenuButton
        disabled={isBusy}
        aria-label={t('menu')}
        title={t('menu')}
        className="flex size-10 items-center justify-center rounded-control text-foreground hover:bg-surface disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-teal"
      >
        <EllipsisHorizontalIcon aria-hidden className="size-5" />
      </MenuButton>
      <MenuItems
        anchor={{ to: 'bottom end', gap: 6, padding: 12 }}
        className="z-30 w-56 rounded-card border border-line bg-surface p-1 shadow-lg focus:outline-none"
      >
        {onSaveAsList ? (
          <MenuItem>
            <button type="button" onClick={onSaveAsList} className={`${ITEM} text-foreground data-focus:bg-teal-soft`}>
              <BookmarkIcon aria-hidden className="size-4 text-teal" />
              {t('saveAsList')}
            </button>
          </MenuItem>
        ) : null}
        {onCancel ? (
          <MenuItem>
            <button type="button" onClick={onCancel} className={`${ITEM} text-danger data-focus:bg-danger-soft`}>
              <XMarkIcon aria-hidden className="size-4" />
              {t('cancelTrip')}
            </button>
          </MenuItem>
        ) : null}
      </MenuItems>
    </Menu>
  );
};
