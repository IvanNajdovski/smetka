import type { IShopDraft } from './use-shop-session.types';

/** + the user's id: a signed-in shopper's draft before "Start shopping" (apps/web's key) */
export const SHOP_DRAFT_STORAGE_PREFIX = 'smetka.shop.draft.';
/** a signed-out shopper's budget for this session */
export const SHOP_GUEST_BUDGET_STORAGE_KEY = 'smetka.shop.budget';

export const EMPTY_SHOP_DRAFT: IShopDraft = { listIds: [], excluded: [], extras: [], qty: {}, budget: null };
