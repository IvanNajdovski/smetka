// a guest's saved place, distance, markets and preference (IShopPrefs, JSON)
export const SHOP_PREFS_STORAGE_KEY = 'smetka.shopPrefs';
// before IShopPrefs: a placed pin ("lat,lng") and the distance; read once into it
/** 'hidden' once the visitor hides the other options of Where to shop */
export const SHOP_OPTIONS_STORAGE_KEY = 'smetka.shop.options';
/** 'hidden' once the visitor hides the route map there */
export const SHOP_ROUTE_STORAGE_KEY = 'smetka.shop.route';
/** where the trip under way was started from, with "near me" ({ lat, lng, at }) */
export const SHOP_TRIP_PLACE_STORAGE_KEY = 'smetka.shop.tripPlace';
export const SHOP_PIN_STORAGE_KEY = 'smetka.shopPin';
export const SHOP_MAX_KM_STORAGE_KEY = 'smetka.shopKm';
// with a location: how far the stores may be (km); 10 is the empty answer's fix
export const SHOP_MAX_KM_OPTIONS = [1, 3, 5, 10] as const;
export const SHOP_MAX_KM_DEFAULT = 3;
// where the shopper is now: an older answer may be from before they moved
export const GEOLOCATION_OPTIONS: PositionOptions = { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 };
// quantity taps settle before a new plan is asked for
export const PLAN_DEBOUNCE_MS = 600;

/** the store tab of the cheapest split over several stores */
export const MIX_TAB = 'mix';
/** the tab panel the store tabs control (the trip under the list) */
export const STORE_TAB_PANEL_ID = 'store-tab-panel';
