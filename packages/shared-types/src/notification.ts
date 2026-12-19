/** the kinds of web notification, one group each in the inbox */
export enum NotificationKindEnum {
  /** a watched product newly listed at a chain or picked stores */
  Available = 'available',
  /** a watched product's price dropped, or reached the target */
  Cheaper = 'cheaper',
  /** a watched or listed product went on promotion */
  Promotion = 'promotion',
  /** a saved list costs less than the week before */
  Weekly = 'weekly',
}

/** one inbox entry (`web_notifications`) */
export interface IWebNotification {
  id: string;
  /** the price day it was made for, YYYY-MM-DD */
  day: string;
  kind: NotificationKindEnum;
  /** the site path it opens: /products/<id> or /list/<id> */
  target: string;
  title: string;
  body: string;
  read: boolean;
}

/** GET /notifications: 30 at a time, newest first */
export interface IWebNotificationPage {
  items: IWebNotification[];
  more: boolean;
  /** every unread entry, whatever the filter */
  unread: number;
}

/** GET /notifications/preferences */
export interface INotificationPreferences {
  /** kinds kept out of the inbox */
  muted: NotificationKindEnum[];
  /** kinds kept out of browser pop-ups (still in the inbox) */
  browserMuted: NotificationKindEnum[];
  /** the site's VAPID key, null while browser push isn't set up */
  publicKey: string | null;
}

/** a product's "newly listed" alert: a chain, or some of its stores */
export interface IAvailabilityAlert {
  chain: string;
  /** store ids; empty means the whole chain */
  stores: string[];
  /** only this alert, no price alerts */
  only: boolean;
}

/** a watched product's alert settings */
export interface IProductAlertRule {
  /** null: the default promotion rules; 0: any drop; else a price in denars */
  target: number | null;
  chain: string | null;
  store: string | null;
  /** compare with a week before (Mondays) instead of the day before */
  weekly: boolean;
  availability: IAvailabilityAlert | null;
}

/** GET /savings/rules: every product with a rule, and the chains to pick */
export interface IProductAlertRules {
  rules: (IProductAlertRule & { id: string })[];
  chains: { id: string; name: string; towns: Record<string, number> }[];
}

/** GET /savings/stores/:chain */
export interface IAlertStore {
  town: string | null;
  id: string;
  /** town · name · address */
  name: string;
}

/** GET /savings/lists/:id: the list priced on the latest price day and a week before */
export interface IWeeklySavings {
  /** the latest price day, YYYY-MM-DD */
  day: string;
  weekly: boolean;
  /** null when a line had no price that day */
  current: number | null;
  previous: number | null;
  missing: number;
  priorMissing: number;
  lines: { id: string; qty: number }[];
}
