// "Shop now": where to buy the user's followed products, split over 1-3
// stores (one per chain), each product only where that store lists it

export enum ShopPlanAreaEnum {
  /** stores near the user's location */
  Nearby = 'nearby',
  /** every store in the town the user picked */
  Town = 'town',
}

export interface IShopPlanItem {
  goldProductId: string;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  /** the price at the store it's assigned to (or, in `products`, the lowest nearby) */
  price?: number;
  /** the price before a promotion, when it's on one */
  regularPrice?: number;
  /** false: not on the site yet (no product page, no photo shown) */
  released?: boolean;
}

export interface IShopPlanStore {
  storeId: string;
  name: string;
  address?: string;
  town?: string;
  lat?: number;
  lng?: number;
  /** from the user's location (nearby, exact pins only; none = in the user's town, exact spot unknown) */
  distanceKm?: number;
  chain: { id: string; slug: string; name: string; logoUrl?: string; logoOnDark?: boolean };
  subtotal: number;
  /** how many of the chosen products this store lists today (it may sell more of them than `items`, which go to the cheapest store) */
  foundCount: number;
  items: IShopPlanItem[];
  /** the same chain's nearest store (nearby search, exact pins) with these
   *  products at its prices, when it isn't this one: the card's "Closest" toggle */
  closest?: IShopPlanStore;
  /** every chosen product this store lists, at its price: lets the website
   *  share the products out again when a stop switches to `closest` */
  offers: IShopPlanOffer[];
}

export interface IShopPlanOffer {
  goldProductId: string;
  price: number;
  regularPrice?: number;
}

export interface IShopPlan {
  /** the most stores this plan may use (1-3); `stores` can hold fewer when another store adds nothing */
  maxStores: number;
  total: number;
  stores: IShopPlanStore[];
  /** chosen products none of the plan's stores lists */
  missing: IShopPlanItem[];
}

export interface IShopPlanResult {
  /** the price day compared */
  day?: string;
  area: ShopPlanAreaEnum;
  /** how far the nearby search reached; stores without an exact pin count when in `town` (the nearest exact pin's town) */
  radiusKm?: number;
  town?: string;
  /** every product compared, lowest price in the area first known */
  products: IShopPlanItem[];
  /** plans for 1, 2 and 3 stores */
  plans: IShopPlan[];
}

/** a saved product on Shop now's first step (GET /watchlist/shop-list), with its department to group by */
export interface IShopListItem {
  goldProductId: string;
  name: string;
  nameEn?: string;
  imageUrl?: string;
  /** false: not on the site yet (no product page, no photo shown) */
  released: boolean;
  /** the main category (department); none when the product has no category yet */
  department?: { id: string; name: string; nameEn?: string; nameSq?: string };
}

export interface IShopTown {
  town: string;
  stores: number;
}

/** a driving route through a Shop now plan's stops (POST /watchlist/shop-route) */
export interface IShopRoute {
  /** the stops' indexes (as sent) in visiting order */
  order: number[];
  /** the road path, [lng, lat] pairs, from the start (when sent) through every stop */
  path: [number, number][];
  distanceKm: number;
  durationMin: number;
}

export interface IShopRouteResult {
  /** none when routing is off or unavailable: draw straight lines */
  route?: IShopRoute;
}
