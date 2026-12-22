import { ShopStepEnum } from './shop-page.types';

/** each step's address hash; the first step has none */
export const SHOP_STEP_HASHES: Record<ShopStepEnum, string> = {
  [ShopStepEnum.Products]: '',
  [ShopStepEnum.Where]: '#where',
  [ShopStepEnum.Shopping]: '#shopping',
};

/** /shop?list=<id>: a list's "Shop now" */
export const SHOP_LIST_PARAM = 'list';

/** the store tab picked on "Where to shop", kept over a reload */
export const SHOP_TAB_STORAGE_KEY = 'smetka.shop.tab';

// how long "Trip finished · Undo" stays (the finish is written; Undo reverses it)
export const SHOP_UNDO_MS = 8000;
