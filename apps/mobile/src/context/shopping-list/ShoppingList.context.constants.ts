/** apps/web keeps at most 60 lines in the browser; the same here */
export const SHOPPING_LIST_MAX_ITEMS = 60;
/** edits to an account's list are written whole this long after the last one (as on web) */
export const SHOPPING_LIST_SAVE_DELAY_MS = 600;
/** a failed save is tried again this often (no network module: offline is
 *  a write that fails), and whenever the app comes back to the foreground */
export const SHOPPING_LIST_RETRY_MS = 15_000;
/** the lists are copied to the phone this long after they last changed */
export const SHOPPING_LIST_COPY_DELAY_MS = 500;
/** + the user's id: edits the account hasn't got yet (TUnsavedLists) */
export const SHOPPING_LIST_UNSAVED_STORAGE_PREFIX = 'smetka.list.unsaved.';
/** the name a list is created with, per language: stored data, so never
 *  from the messages (a missing key would be saved as its path) */
export const SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE: Record<string, string> = {
  mk: 'Листа за пазарување',
  en: 'Shopping list',
  sq: 'Lista e blerjeve',
};
/** every language's default name (apps/web's list), shown in the app's
 *  language; lists made before the wording changed still hold the old one */
export const SHOPPING_LIST_DEFAULT_NAMES = [
  ...Object.values(SHOPPING_LIST_DEFAULT_NAME_BY_LOCALE),
  'Листа за купување',
];
