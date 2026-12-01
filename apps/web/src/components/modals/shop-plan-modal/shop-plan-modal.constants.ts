import type { TStoreCount } from './shop-plan-modal.types';

export const STORE_COUNTS: TStoreCount[] = [1, 2, 3];
// the town picked when the location isn't available, remembered per browser
export const SHOP_TOWN_STORAGE_KEY = 'smetka.shopTown';
// a position up to 10 minutes old is fine; give up after 10 seconds
export const GEOLOCATION_OPTIONS: PositionOptions = { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 };
