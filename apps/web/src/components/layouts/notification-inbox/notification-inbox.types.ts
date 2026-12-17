import type { NotificationKindEnum } from '@smetka/shared-types';

export type TNotificationFilter = NotificationKindEnum | 'all';

export type TInboxView = 'all' | 'unread' | 'settings';
