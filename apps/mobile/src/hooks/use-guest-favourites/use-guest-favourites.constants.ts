/** a signed-out user's favourites on the phone (apps/web's key and shape) */
export const GUEST_FAVOURITES_STORAGE_KEY = 'smetka.favourites.v1';
/** + the user's id: favourites the account couldn't follow yet, tried again later */
export const UNMOVED_FAVOURITES_STORAGE_PREFIX = 'smetka.favourites.unmoved.';
/** at most this many; the oldest go */
export const GUEST_FAVOURITES_MAX = 100;
