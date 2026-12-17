'use client';

import { Link } from '@/i18n/navigation';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { BellIcon, ArrowRightStartOnRectangleIcon, CameraIcon, ClipboardDocumentListIcon, Cog6ToothIcon, DocumentTextIcon, HeartIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

import { useUnreadNotificationsCount } from '@/api/queries/notifications/notifications.queries';
import { avatarInitial } from './user-menu.helpers';
import type { IUserMenuProps } from './user-menu.types';

const ITEM_CLASS =
  'flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-sm text-foreground data-focus:bg-teal-soft data-focus:text-teal';

// the header's account button: a round avatar with the email's first letter;
// the popup shows who is signed in, then My products, and (when
// receipts are on) Receipts and Scan receipt
// and Log out (the admin tools are their own app, apps/admin). Headless UI
// handles focus, arrow keys and Escape.
export const UserMenu = ({ email, onLogout }: IUserMenuProps) => {
  const t = useTranslations('Account');
  const unread = useUnreadNotificationsCount();
  const tn = useTranslations('Notifications');
  const count = unread > 99 ? '99+' : unread;
  const { openModal } = useModal();
  return (
  <Menu>
    <MenuButton
      aria-label={t('menuFor', { email }) + (unread ? ' · '+tn('count',{n:unread}) : '')}
      className="relative flex size-9 items-center justify-center rounded-full bg-teal text-sm font-semibold text-paper transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-open:ring-2 data-open:ring-teal/30"
    >
      {avatarInitial(email)}
      {unread > 0 && <span aria-hidden className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] font-bold leading-5 text-paper ring-2 ring-background">{count}</span>}
    </MenuButton>
    <MenuItems
      anchor="bottom end"
      transition
      className="z-50 w-64 origin-top-right rounded-card border border-line bg-surface p-1.5 shadow-xl shadow-ink/10 [--anchor-gap:8px] focus:outline-none data-closed:scale-95 data-closed:opacity-0 transition duration-100 ease-out"
    >
      <div className="px-3 pt-2 pb-2.5">
        <p className="text-xs text-slate">{t('signedInAs')}</p>
        <p className="truncate text-sm font-medium text-foreground" title={email}>
          {email}
        </p>
      </div>
      <MenuSeparator className="my-1 h-px bg-line" />
      <MenuItem>
        <Link href="/lists" className={ITEM_CLASS}>
          <ClipboardDocumentListIcon aria-hidden className="size-4 text-slate" />
          {t('lists')}
        </Link>
      </MenuItem>
      <MenuItem>
        <Link href="/my-products" className={ITEM_CLASS}>
          <HeartIcon aria-hidden className="size-4 text-slate" />
          {t('myProducts')}
        </Link>
      </MenuItem>
      <MenuItem>
        <Link href="/notifications" className={ITEM_CLASS}>
          <BellIcon aria-hidden className="size-4 text-slate" />
          {tn('title')}
          {unread > 0 && <span className="ml-auto rounded-full bg-teal-soft px-2 text-xs font-bold leading-5 text-teal">{count}</span>}
        </Link>
      </MenuItem>
      {RECEIPTS_ENABLED ? (
        <>
      <MenuItem>
        <Link href="/receipts" className={ITEM_CLASS}>
          <DocumentTextIcon aria-hidden className="size-4 text-slate" />
          {t('receipts')}
        </Link>
      </MenuItem>
      <MenuItem>
        <button type="button" onClick={() => openModal(ModalTypeEnum.ReceiptScan, {})} className={ITEM_CLASS}>
          <CameraIcon aria-hidden className="size-4 text-slate" />
          {t('scanReceipt')}
        </button>
      </MenuItem>
        </>
      ) : null}
      <MenuSeparator className="my-1 h-px bg-line" />
      <MenuItem>
        <Link href="/account" className={ITEM_CLASS}>
          <Cog6ToothIcon aria-hidden className="size-4 text-slate" />
          {t('settings')}
        </Link>
      </MenuItem>
      <MenuItem>
        <button type="button" onClick={onLogout} className={ITEM_CLASS}>
          <ArrowRightStartOnRectangleIcon aria-hidden className="size-4 text-slate" />
          {t('logOut')}
        </button>
      </MenuItem>
    </MenuItems>
  </Menu>
);
};
