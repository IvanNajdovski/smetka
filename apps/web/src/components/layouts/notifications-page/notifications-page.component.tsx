'use client';

import { BellIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { NotificationInbox } from '@/components/layouts/notification-inbox/notification-inbox.component';

// /notifications: the inbox in the account pages' shell
export const NotificationsPage = () => {
  const t = useTranslations('Notifications');
  return (
    <AccountShell title={t('title')} icon={<BellIcon aria-hidden className="size-7 text-teal" />}>
      <NotificationInbox />
    </AccountShell>
  );
};
