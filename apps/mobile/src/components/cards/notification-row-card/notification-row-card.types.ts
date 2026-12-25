import type { IWebNotification } from '@smetka/shared-types';

export interface INotificationRowCardProps {
  notification: IWebNotification;
  onPress: () => void;
}
