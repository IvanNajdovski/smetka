// "Shop now": where to buy the user's followed products, split over 1-3
// stores (one per chain), each product only where that store lists it

import type { IOnlineShop } from './catalog';
import type { ILandingChainRef } from './landing';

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
  /** how many are on the list, kilograms when `byWeight` (prices are per item or kg; subtotals and totals count this) */
  quantity?: number;
  /** sold by weight: `price` is per kg */
  byWeight?: boolean;
}

/** whether a store opens on the day the plan was made (Skopje time) */
export interface IStoreOpenDay {
  /** YYYY-MM-DD: an answer kept from another day says nothing about today */
  date: string;
  /** check: its own hours are unknown and the usual rule doesn't settle it */
  state: 'open' | 'closed' | 'check';
  /** HH:MM, when its hours are known (never on a holiday: no source has those) */
  opens?: string;
  /** HH:MM, when its hours are known; "00:00" is midnight. An open ordinary day
   *  without it: hours unknown, usually open */
  closes?: string;
  /** what makes the day special */
  reason?: 'sunday' | 'holiday';
  /** from the usual rule (malls open, others closed), not the store's own hours */
  isUsual: boolean;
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
  /** the trip from the user's location to this store alone (a one-store
   *  answer), measured the same way as every plan's `trip` */
  trip?: IShopPlanTrip;
  /** the day its prices are really from (YYYY-MM-DD), when the chain's list is more than 3 days old */
  listDate?: string;
  /** none on an ordinary day when its hours are unknown */
  openDay?: IStoreOpenDay;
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
  /** the whole trip from the user's location through every stop (shortest
   *  order), when it could be measured. One answer never mixes methods: if
   *  OSRM misses any plan or store, every trip is straight lines. */
  trip?: IShopPlanTrip;
}

export interface IShopPlanTrip {
  km: number;
  /** road: our OSRM's driving route; straight: straight lines, shortest stop order */
  method: 'road' | 'straight';
}


export interface IShopClosedStores {
  /** left out; shown because the shopper asked; or shown because no open store has any of the list */
  mode: 'hidden' | 'shown' | 'allClosed';
  reason?: 'sunday' | 'holiday';
}

/** a web shop's price for one of the list's products */
export interface IShopOnlineItem {
  goldProductId: string;
  /** for one; the order takes `quantity` of it */
  price: number;
  quantity: number;
  /** the product's page in the web shop */
  url: string;
}

/** the one web shop worth ordering the list from: beside the plans, never in
 *  them (delivery isn't a store's price) */
export interface IShopOnlineOption {
  chain: ILandingChainRef;
  shop: IOnlineShop;
  items: IShopOnlineItem[];
  /** the products, without delivery */
  subtotal: number;
  /** what delivery adds to this order (0 = free); absent when the shop's fee isn't known */
  delivery?: number;
}

export interface IShopPlanResult {
  /** set when stores here are closed on the day the plan was made */
  closedStores?: IShopClosedStores;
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
  /** one store per other chain (its best for the list: most products, then
   *  nearest, then cheapest), with every list product it has (`offers`):
   *  the one-store answer's "other stores", compared on the shared items */
  others: IShopPlanStore[];
  /** none when no web shop has at least half of the products */
  online?: IShopOnlineOption;
}

export interface IShopTown {
  /** Median store coordinates for estimating the town on the device. */
  lat?: number | null;
  lng?: number | null;
  town: string;
  stores: number;
}

/** a driving route through a Shop now plan's stops (POST /shop/route) */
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

export interface IUserSettings {
  town: string | null;
  favoriteChainIds: string[];
  /** where and how they shop; {} until something is saved */
  shop: IShopPrefs;
}

/** how the one answer is picked (docs/shopping-flow.md, section 3) */
export enum ShopPreferenceEnum {
  /** one store unless a split finds more or saves enough within 2 km */
  Balanced = 'balanced',
  /** the lowest total for the most products, splits within 2 km */
  Cheapest = 'cheapest',
  /** the nearest store among those with the most products */
  Closest = 'closest',
}

/** the saved place: a rounded location (with a label to show) or a town */
export type TShopPlace = { lat: number; lng: number; label?: string } | { town: string };

/** where and how a shopper shops: the account's when signed in, else the device's */
export interface IShopPrefs {
  place?: TShopPlace;
  /** only stores this close (km); left out: the search widens on its own */
  maxKm?: 1 | 3 | 5 | 10;
  /** markets left out of every plan */
  excludedChainIds?: string[];
  /** left out: Balanced */
  preference?: ShopPreferenceEnum;
}
