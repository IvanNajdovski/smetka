import { NotificationKindEnum } from '@smetka/shared-types';
import type { IWebNotification } from '@smetka/shared-types';

const SEPARATOR = ' · ';

// an availability alert's title ends in " · <price>" and its one-line body in
// " · <status>": both are shown apart (the price bold, the status as a chip)
export const splitNotification = ({ kind, title, body }: IWebNotification) => {
  const isAvailable = kind === NotificationKindEnum.Available;
  const priceAt = isAvailable ? title.lastIndexOf(SEPARATOR) : -1;
  const statusAt = isAvailable && !body.includes('\n') ? body.lastIndexOf(SEPARATOR) : -1;
  return {
    name: priceAt < 0 ? title : title.slice(0, priceAt),
    price: priceAt < 0 ? null : title.slice(priceAt + SEPARATOR.length),
    text: statusAt < 0 ? body : body.slice(0, statusAt),
    status: statusAt < 0 ? null : body.slice(statusAt + SEPARATOR.length),
  };
};
