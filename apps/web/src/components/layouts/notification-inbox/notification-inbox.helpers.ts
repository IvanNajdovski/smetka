import type { IWebNotification, NotificationKindEnum } from '@smetka/shared-types';

import { NOTIFICATION_KINDS } from '@/utils/constants/notifications.constants';

interface IInboxGroup {
  kind: NotificationKindEnum;
  items: IWebNotification[];
}

const MAX_COLUMNS = 3;

/** the entries by kind, a column each; a fourth kind goes under the third */
export const inboxColumns = (rows: IWebNotification[]): IInboxGroup[][] => {
  const groups = NOTIFICATION_KINDS.map((kind) => ({ kind, items: rows.filter((row) => row.kind === kind) })).filter(
    (group) => group.items.length > 0,
  );
  const columns = groups.slice(0, MAX_COLUMNS).map((group) => [group]);
  columns.at(-1)?.push(...groups.slice(MAX_COLUMNS));
  return columns;
};
