// where the list is kept in the browser (no account needed); bump the
// version when the item shape changes incompatibly
export const SHOPPING_LIST_STORAGE_KEY = 'smetka.list.v1';
/** the most lines a list holds (the API prices up to 60 at once) */
export const SHOPPING_LIST_MAX_ITEMS = 60;
export const SHOPPING_LIST_MAX_QTY = 99;
/** the signed-in user's open list (an id of theirs on the server) */
export const SHOPPING_LIST_CURRENT_KEY = 'smetka.list.current';
/** how long edits settle before a saved list is written to the server */
export const SHOPPING_LIST_SAVE_DELAY_MS = 600;
