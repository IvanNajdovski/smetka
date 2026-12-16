import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  TAdminListQuery,
  TAdminSilverListQuery,
  TUpdateAdminGoldInput,
  TCreateGoldPackItemInput,
  TUpdateGoldPackItemInput,
  TUpdateAdminSilverInput,
  TUpdateAdminUserInput,
  TUpdateStoreStatusInput,
  TUpdateStoreLocationInput,
} from '@smetka/validation';

import * as adminDataService from '@/api/services/admin/admin-data.service';

/** every admin data query starts with this key, so one edit refreshes
 *  whichever list or detail shows the changed row */
export const ADMIN_DATA_QUERY_KEY = ['admin-data'];
const SILVER_KEY = [...ADMIN_DATA_QUERY_KEY, 'silver'];
const GOLD_KEY = [...ADMIN_DATA_QUERY_KEY, 'gold'];

export const useManufacturersPageQuery = (query: Partial<TAdminListQuery>) =>
  useQuery({
    queryKey: [...ADMIN_DATA_QUERY_KEY, 'manufacturers', query],
    queryFn: () => adminDataService.pageManufacturers(query),
    placeholderData: keepPreviousData,
  });

export const useChainsPageQuery = (query: Partial<TAdminListQuery>) =>
  useQuery({
    queryKey: [...ADMIN_DATA_QUERY_KEY, 'chains', query],
    queryFn: () => adminDataService.pageChains(query),
    placeholderData: keepPreviousData,
  });

export const useChainStoresQuery = (slug: string, query: Partial<TAdminListQuery>) =>
  useQuery({
    queryKey: [...ADMIN_DATA_QUERY_KEY, 'chain-stores', slug, query],
    queryFn: () => adminDataService.pageChainStores(slug, query),
    placeholderData: keepPreviousData,
  });

export const useSetStoreStatusMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ storeId, body }: { storeId: string; body: TUpdateStoreStatusInput }) => adminDataService.setStoreStatus(storeId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...ADMIN_DATA_QUERY_KEY, 'chain-stores'] }),
  });
};

export const useSetStoreLocationMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ storeId, body }: { storeId: string; body: TUpdateStoreLocationInput }) =>
      adminDataService.setStoreLocation(storeId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...ADMIN_DATA_QUERY_KEY, 'chain-stores'] }),
  });
};

export const useBrandsPageQuery = (query: Partial<TAdminListQuery>) =>
  useQuery({
    queryKey: [...ADMIN_DATA_QUERY_KEY, 'brands', query],
    queryFn: () => adminDataService.pageBrands(query),
    placeholderData: keepPreviousData,
  });

export const useSilverPageQuery = (query: Partial<TAdminSilverListQuery>, enabled = true) =>
  useQuery({
    queryKey: [...SILVER_KEY, 'page', query],
    queryFn: () => adminDataService.pageSilver(query),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useSilverQuery = (id: string) =>
  useQuery({ queryKey: [...SILVER_KEY, id], queryFn: () => adminDataService.getSilver(id) });

export const useUpdateSilverMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TUpdateAdminSilverInput }) => adminDataService.updateSilver(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY }),
  });
};

export const useGoldPageQuery = (query: Partial<TAdminListQuery>, enabled = true) =>
  useQuery({
    queryKey: [...GOLD_KEY, 'page', query],
    queryFn: () => adminDataService.pageGold(query),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useGoldQuery = (id: string) =>
  useQuery({ queryKey: [...GOLD_KEY, id], queryFn: () => adminDataService.getGold(id) });

export const useUpdateGoldMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TUpdateAdminGoldInput }) => adminDataService.updateGold(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY }),
  });
};

/** what linking a listing would change, before saving */
export const useGoldLinkCheckQuery = (goldId: string, silverId: string | undefined) =>
  useQuery({
    queryKey: [...GOLD_KEY, goldId, 'link-check', silverId],
    queryFn: () => adminDataService.checkGoldLink(goldId, silverId!),
    enabled: Boolean(silverId),
  });

export const useLinkGoldListingMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goldId, silverId }: { goldId: string; silverId: string }) => adminDataService.linkGoldListing(goldId, silverId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY }),
  });
};

export const useSplitGoldListingsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goldId, silverIds }: { goldId: string; silverIds: string[] }) => adminDataService.splitGoldListings(goldId, silverIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY }),
  });
};

const USERS_KEY = [...ADMIN_DATA_QUERY_KEY, 'users'];

export const useUsersPageQuery = (query: Partial<TAdminListQuery>) =>
  useQuery({
    queryKey: [...USERS_KEY, query],
    queryFn: () => adminDataService.pageUsers(query),
    placeholderData: keepPreviousData,
  });

export const useUpdateUserMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TUpdateAdminUserInput }) => adminDataService.updateUser(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: USERS_KEY }),
  });
};

export const useDeleteUserMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminDataService.deleteUser(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: USERS_KEY }),
  });
};

/** Pack contents: add, change (link/unlink) or remove a line; every call returns the pack */
export const useAddGoldPackItemMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goldId, body }: { goldId: string; body: TCreateGoldPackItemInput }) => adminDataService.addGoldPackItem(goldId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY }),
  });
};

export const useUpdateGoldPackItemMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goldId, itemId, body }: { goldId: string; itemId: string; body: TUpdateGoldPackItemInput }) =>
      adminDataService.updateGoldPackItem(goldId, itemId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY }),
  });
};

export const useDeleteGoldPackItemMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goldId, itemId }: { goldId: string; itemId: string }) => adminDataService.deleteGoldPackItem(goldId, itemId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY }),
  });
};
