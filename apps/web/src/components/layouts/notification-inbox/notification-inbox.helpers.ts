import type { IWebNotification, NotificationKindEnum } from '@smetka/shared-types';

import { NOTIFICATION_KINDS } from '@/utils/constants/notifications.constants';

interface IInboxGroup {
  kind: NotificationKindEnum;
  items: IWebNotification[];
}

/** the entries by kind, a column each */
export const inboxColumns = (rows: IWebNotification[]): IInboxGroup[] =>
  NOTIFICATION_KINDS.map((kind) => ({ kind, items: rows.filter((row) => row.kind === kind) })).filter(
    (group) => group.items.length > 0,
  );
