import type { TCreateShoppingListInput, TUpdateShoppingListInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getShoppingLists = () => apiClient.getShoppingLists();

export const createShoppingList = (input: TCreateShoppingListInput) => apiClient.createShoppingList(input);

export const updateShoppingList = (id: string, input: TUpdateShoppingListInput) => apiClient.updateShoppingList(id, input);

export const deleteShoppingList = (id: string) => apiClient.deleteShoppingList(id);

export const shareShoppingList = (id: string, isShared: boolean) => apiClient.shareShoppingList(id, isShared);

export const getSharedShoppingList = (token: string) => apiClient.getSharedShoppingList(token);
