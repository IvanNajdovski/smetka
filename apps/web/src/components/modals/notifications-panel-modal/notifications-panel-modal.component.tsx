'use client';

import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { BellIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { INBOX_BUTTON_CLASS } from '@/components/layouts/notification-inbox/notification-inbox.constants';
import { NotificationInbox } from '@/components/layouts/notification-inbox/notification-inbox.component';

import type { INotificationsPanelModalProps } from './notifications-panel-modal.types';

// the inbox sliding in from the right, opened by the header's bell
export const NotificationsPanelModal = ({ onClose }: INotificationsPanelModalProps) => {
  const t = useTranslations('Notifications');
  return (
    <Dialog open onClose={onClose} className="relative z-[80]">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity data-closed:opacity-0" />
      <DialogPanel
        transition
        className="fixed inset-y-0 right-0 flex w-full max-w-[30rem] flex-col bg-surface text-foreground shadow-xl transition-transform duration-200 data-closed:translate-x-full motion-reduce:transition-none"
      >
        <div className="flex items-center justify-between px-5 pt-5">
          <DialogTitle className="flex items-center gap-2 text-xl font-semibold">
            <BellIcon aria-hidden className="size-6 text-teal" />
            {t('title')}
          </DialogTitle>
          <button type="button" className={INBOX_BUTTON_CLASS} aria-label={t('close')} onClick={onClose}>
            <XMarkIcon aria-hidden className="size-6" />
          </button>
        </div>
        <NotificationInbox isPanel />
      </DialogPanel>
    </Dialog>
  );
};
