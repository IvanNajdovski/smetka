'use client';

import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { EllipsisHorizontalIcon, TrashIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import type { IReceiptMenuProps } from './receipt-menu.types';

// a receipt's three-dot menu: what's rarely needed (Remove, which asks first)
export const ReceiptMenu = ({ isBusy, onRemove }: IReceiptMenuProps) => {
  const t = useTranslations('Account');
  return (
    <Menu as="div" className="relative shrink-0">
      <MenuButton
        disabled={isBusy}
        aria-label={t('receiptMore')}
        title={t('receiptMore')}
        className="flex size-10 items-center justify-center rounded-control border border-line text-foreground hover:bg-ink-2/5 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
      >
        <EllipsisHorizontalIcon aria-hidden className="size-5" />
      </MenuButton>
      <MenuItems
        anchor={{ to: 'bottom end', gap: 6, padding: 12 }}
        className="z-30 w-48 rounded-card border border-line bg-surface p-1 shadow-lg focus:outline-none"
      >
        <MenuItem>
          <button
            type="button"
            onClick={onRemove}
            className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm font-medium text-danger data-focus:bg-danger-soft"
          >
            <TrashIcon aria-hidden className="size-4" />
            {t('receiptRemove')}
          </button>
        </MenuItem>
      </MenuItems>
    </Menu>
  );
};
