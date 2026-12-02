import { createContext } from 'react';

import type { IShoppingListContextValue } from './ShoppingList.context.types';

export const ShoppingListContext = createContext<IShoppingListContextValue | undefined>(undefined);
