import type { IWebNotification } from '@smetka/shared-types';

export interface INotificationCardProps {
  notification: IWebNotification;
  /** in the slide-out panel: its link opens a new tab */
  isPanel: boolean;
  isPending: boolean;
  onRead: () => void;
}
