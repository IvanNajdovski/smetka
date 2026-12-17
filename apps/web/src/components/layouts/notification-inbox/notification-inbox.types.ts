import type { NotificationKindEnum } from '@smetka/shared-types';

export interface INotificationInboxProps {
  /** inside the header's slide-out panel: one column, links open a new tab */
  isPanel?: boolean;
}

export type TNotificationFilter = NotificationKindEnum | 'all';

export type TInboxView = 'all' | 'unread' | 'settings';
