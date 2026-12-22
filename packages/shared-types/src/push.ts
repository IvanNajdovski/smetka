/** why a product is in a push notification */
export enum PushItemKindEnum {
  Available = 'available',
  /** a followed product's lowest price dropped since the day before */
  Cheaper = 'cheaper',
  /** a followed product went on promotion today */
  Promotion = 'promotion',
  /** a shopping-list product went on promotion today */
  ListPromotion = 'list_promotion',
}

/** one product a push notification was about (`push_notifications.items`) */
export interface IPushNotificationItem {
  goldProductId: string;
  chainId: string;
  storeIds?: string[];
  kind: PushItemKindEnum;
  price: number;
  /** the lowest price the day before (cheaper) */
  previousPrice?: number;
  /** the price before the promotion (promotions) */
  regularPrice?: number;
}

/** POST /push/token and /push/token/renew: false when notifications were
 *  turned off since, or moved to another phone */
export interface IPushRegistered {
  registered: boolean;
}
