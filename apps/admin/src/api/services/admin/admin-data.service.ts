import type {
  TAdminCollectionProductsQuery,
  TAdminGoldListQuery,
  TAdminListQuery,
  TAdminSilverListQuery,
  TUpdateAdminGoldInput,
  TCreateGoldPackItemInput,
  TUpdateGoldPackItemInput,
  TUpdateAdminSilverInput,
  TUpdateAdminUserInput,
  TUpdateStoreMallInput,
  TUpdateStoreStatusInput,
  TUpdateStoreLocationInput,
} from '@smetka/validation';

import { apiClient } from '@/api/api-client';

// the admin's data lists (Manufacturers, Chains, Brands, Silver, Gold):
// search, quick filters and pages, one contract for all five
export const pageManufacturers = (query: Partial<TAdminListQuery>) => apiClient.pageManufacturers(query);
export const pageChains = (query: Partial<TAdminListQuery>) => apiClient.pageChains(query);
export const pageChainStores = (slug: string, query: Partial<TAdminListQuery>) => apiClient.pageChainStores(slug, query);
export const setStoreLocation = (storeId: string, body: TUpdateStoreLocationInput) => apiClient.setStoreLocation(storeId, body);
export const setStoreMall = (storeId: string, body: TUpdateStoreMallInput) => apiClient.setStoreMall(storeId, body);
export const setStoreStatus = (storeId: string, body: TUpdateStoreStatusInput) => apiClient.setStoreStatus(storeId, body);
export const pageBrands = (query: Partial<TAdminListQuery>) => apiClient.pageBrands(query);

export const pageUsers = (query: Partial<TAdminListQuery>) => apiClient.pageUsers(query);
export const updateUser = (id: string, body: TUpdateAdminUserInput) => apiClient.updateUser(id, body);
export const deleteUser = (id: string) => apiClient.deleteUser(id);

export const pageSilver = (query: Partial<TAdminSilverListQuery>) => apiClient.pageSilver(query);
export const getSilver = (id: string) => apiClient.getSilver(id);
export const updateSilver = (id: string, body: TUpdateAdminSilverInput) => apiClient.updateSilver(id, body);

export const pageGold = (query: Partial<TAdminGoldListQuery>) => apiClient.pageGold(query);
export const getGold = (id: string) => apiClient.getGold(id);
export const updateGold = (id: string, body: TUpdateAdminGoldInput) => apiClient.updateGold(id, body);
export const checkGoldLink = (goldId: string, silverId: string) => apiClient.checkGoldLink(goldId, silverId);
export const linkGoldListing = (goldId: string, silverId: string) => apiClient.linkGoldListing(goldId, silverId);
export const addGoldPackItem = (goldId: string, body: TCreateGoldPackItemInput) => apiClient.addGoldPackItem(goldId, body);
export const updateGoldPackItem = (goldId: string, itemId: string, body: TUpdateGoldPackItemInput) =>
  apiClient.updateGoldPackItem(goldId, itemId, body);
export const deleteGoldPackItem = (goldId: string, itemId: string) => apiClient.deleteGoldPackItem(goldId, itemId);
export const splitGoldListings = (goldId: string, silverIds: string[]) => apiClient.splitGoldListings(goldId, silverIds);

export const listCollections = () => apiClient.listAdminCollections();

export const pageCollectionProducts = (slug: string, query: Partial<TAdminCollectionProductsQuery>) =>
  apiClient.pageAdminCollectionProducts(slug, query);

export const setCollectionProduct = (slug: string, goldProductId: string, included: boolean) =>
  apiClient.setCollectionProduct(slug, goldProductId, included);

export const clearCollectionProduct = (slug: string, goldProductId: string) => apiClient.clearCollectionProduct(slug, goldProductId);
