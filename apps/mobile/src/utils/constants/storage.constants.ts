// AsyncStorage keys, one place so two features never share one by accident
export const THEME_STORAGE_KEY = 'smetka.theme';
export const LOCALE_STORAGE_KEY = 'smetka.locale';
/** the signed-out shopping list, same name and line shape as apps/web's */
export const SHOPPING_LIST_STORAGE_KEY = 'smetka.list.v1';
/** the town last picked for "where to buy" (the fallback when location is off) */
export const SHOP_TOWN_STORAGE_KEY = 'smetka.shop.town';
// a guest's IShopPrefs: saved place, distance, markets left out, preference
export const SHOP_PREFS_STORAGE_KEY = 'smetka.shop.prefs';
/** the account's list that is open (apps/web's smetka.list.current) */
export const SHOPPING_LIST_CURRENT_STORAGE_KEY = 'smetka.list.current';
export const PUSH_STORAGE_KEY = 'smetka.push';
/** accounts the server may send this phone notifications for (Push.context.registrations.ts) */
export const PUSH_REGISTRATIONS_STORAGE_KEY = 'smetka.push.registrations';
/** true once the user hides the other options of Where to shop */
export const SHOP_OPTIONS_HIDDEN_STORAGE_KEY = 'smetka.shop.optionsHidden';
/** true once the user hides the route map of Where to shop */
export const SHOP_ROUTE_HIDDEN_STORAGE_KEY = 'smetka.shop.routeHidden';
/** what the app last loaded (OfflineCacheServices) */
export const OFFLINE_CACHE_STORAGE_KEY = 'smetka.offline.cache';
/** the account's lists as the server last had them, and whose they are */
export const SHOPPING_LISTS_COPY_STORAGE_KEY = 'smetka.lists.copy';
// receipt photos may go to Google's Gemini for reading (off when missing)
// a new key when what they agree to changes (v2: Google may use the photo), so they're asked again
export const GEMINI_CONSENT_STORAGE_KEY = 'smetka.receipts.gemini.v2';
/** where a trip under way was started (utils/services/live-place.services.ts) */
export const SHOP_TRIP_PLACE_STORAGE_KEY = 'smetka.shop.tripPlace.v1';
/** finished shopping trips, and when the store's rating card was last asked for */
export const RATING_STORAGE_KEY = 'smetka.rating';
