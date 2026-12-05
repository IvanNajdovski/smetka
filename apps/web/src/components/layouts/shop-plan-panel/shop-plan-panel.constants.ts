// the town picked when the location isn't available, remembered per browser
export const SHOP_TOWN_STORAGE_KEY = 'smetka.shopTown';
// 'town' once the visitor picks a town over their location; anything else
// (the default) asks for the location when the panel opens
export const SHOP_WHERE_STORAGE_KEY = 'smetka.shopWhere';
// with the location: how far the stores may be (km), remembered per browser
export const SHOP_MAX_KM_OPTIONS = [1, 3, 5] as const;
export const SHOP_MAX_KM_DEFAULT = 3;
export const SHOP_MAX_KM_STORAGE_KEY = 'smetka.shopKm';
// a position up to 10 minutes old is fine; give up after 10 seconds
export const GEOLOCATION_OPTIONS: PositionOptions = { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 };
// a 2-3 store split is offered only when it saves both this share of the
// one-store total and this many denars (or finds products one store lacks)
export const SPLIT_MIN_SHARE = 0.1;
export const SPLIT_MIN_DENARS = 100;
// quantity taps settle before a new plan is asked for
export const PLAN_DEBOUNCE_MS = 600;

/** the store tab of the cheapest split over several stores */
export const MIX_TAB = 'mix';
/** the tab panel the store tabs control (the trip under the list) */
export const STORE_TAB_PANEL_ID = 'store-tab-panel';
