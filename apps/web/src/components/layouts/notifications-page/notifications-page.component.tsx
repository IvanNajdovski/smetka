'use client';

import { useTranslations } from 'next-intl';

import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { NotificationInbox } from '@/components/layouts/notification-inbox/notification-inbox.component';

// /notifications: the inbox in the account pages' shell
export const NotificationsPage = () => {
  const t = useTranslations('Notifications');
  return (
    <AccountShell title={t('title')}>
      <NotificationInbox />
    </AccountShell>
  );
};
