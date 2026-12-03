/** apps/web keeps at most 60 lines in the browser; the same here */
export const SHOPPING_LIST_MAX_ITEMS = 60;
export const SHOPPING_LIST_MAX_QTY = 99;
/** edits to an account's list are written whole this long after the last one (as on web) */
export const SHOPPING_LIST_SAVE_DELAY_MS = 600;
/** the name a list is created with, per language: stored data, so never
 *  from the messages (a missing key would be saved as its path) */
export const SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE: Record<string, string> = {
  mk: 'Листа за купување',
  en: 'Shopping list',
  sq: 'Lista e blerjeve',
};
/** every language's default name (apps/web's list), shown in the app's language */
export const SHOPPING_LIST_DEFAULT_NAMES = Object.values(SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE);
