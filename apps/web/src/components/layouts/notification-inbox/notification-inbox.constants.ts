import { ArrowTrendingDownIcon, MapPinIcon, ShoppingBagIcon, TagIcon } from '@heroicons/react/24/outline';
import { NotificationKindEnum } from '@smetka/shared-types';

/** each kind's icon, in the inbox, its groups and the settings */
export const NOTIFICATION_KIND_ICONS = {
  [NotificationKindEnum.Available]: MapPinIcon,
  [NotificationKindEnum.Cheaper]: ArrowTrendingDownIcon,
  [NotificationKindEnum.Promotion]: TagIcon,
  [NotificationKindEnum.Weekly]: ShoppingBagIcon,
};

/** each kind's icon tile colours */
export const NOTIFICATION_KIND_ACCENTS: Record<NotificationKindEnum, string> = {
  [NotificationKindEnum.Available]: 'bg-teal-soft text-teal',
  [NotificationKindEnum.Cheaper]: 'bg-ink-2/10 text-ink-2',
  [NotificationKindEnum.Promotion]: 'bg-amber-soft text-amber',
  [NotificationKindEnum.Weekly]: 'bg-teal text-paper',
};

/** the inbox's quiet teal buttons */
export const INBOX_BUTTON_CLASS =
  'inline-flex items-center justify-center rounded-control p-2 text-teal hover:bg-teal-soft disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-teal';
