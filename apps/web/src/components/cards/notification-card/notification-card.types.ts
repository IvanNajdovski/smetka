import type { IWebNotification } from '@smetka/shared-types';

export interface INotificationCardProps {
  notification: IWebNotification;
  isPending: boolean;
  onRead: () => void;
}
