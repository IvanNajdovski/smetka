'use client';

import { BellIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { useUnreadNotificationsCount } from '@/api/queries/notifications/notifications.queries';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

// the header's bell (signed in): opens the slide-out inbox; the unread count
// is read out (the badge itself sits on the user menu's avatar)
export const NotificationBellButton = () => {
  const { openModal } = useModal();
  const t = useTranslations('Notifications');
  const count = useUnreadNotificationsCount();
  return (
    <button
      type="button"
      onClick={() => openModal(ModalTypeEnum.NotificationsPanel, {})}
      aria-label={`${t('title')} · ${t('count', { n: count })}`}
      aria-haspopup="dialog"
      className="grid size-9 place-items-center rounded-full hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
    >
      <BellIcon aria-hidden className="size-6" />
    </button>
  );
};
