import { NotificationKindEnum } from '@smetka/shared-types';

/** the inbox's groups and the settings' switches, in the order they show; no
 *  `Weekly`: the site no longer offers a list's weekly comparison */
export const NOTIFICATION_KINDS = [
  NotificationKindEnum.Available,
  NotificationKindEnum.Cheaper,
  NotificationKindEnum.Promotion,
] as const;

/** each kind's name and one-line explanation in the Notifications messages */
export const NOTIFICATION_KIND_KEYS = {
  [NotificationKindEnum.Available]: { label: 'available', info: 'availableInfo' },
  [NotificationKindEnum.Cheaper]: { label: 'cheaper', info: 'cheaperInfo' },
  [NotificationKindEnum.Promotion]: { label: 'promotion', info: 'promotionInfo' },
  [NotificationKindEnum.Weekly]: { label: 'weekly', info: 'weeklyInfo' },
} as const;

/** the service worker that shows browser push messages (public/) */
export const NOTIFICATIONS_SERVICE_WORKER = '/notifications-sw.js';

/** what this browser can do about push */
export enum BrowserPushStateEnum {
  Unsupported = 'unsupported',
  Denied = 'denied',
  On = 'on',
  Off = 'off',
}
