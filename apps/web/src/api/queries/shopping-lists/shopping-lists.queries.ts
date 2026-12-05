import { useQuery } from '@tanstack/react-query';

import * as shoppingListsService from '@/api/services/shopping-lists/shopping-lists.service';

// a list opened from its share link; a dead link (404) isn't retried
export const useSharedShoppingListQuery = (token: string) =>
  useQuery({
    queryKey: ['shopping-lists', 'shared', token],
    queryFn: () => shoppingListsService.getSharedShoppingList(token),
    staleTime: 60 * 1000,
    retry: false,
  });
