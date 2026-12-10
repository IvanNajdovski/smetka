import type { TAdminListQuery, TAdminSilverListQuery, TUpdateAdminGoldInput, TUpdateAdminSilverInput, TUpdateAdminUserInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

// the admin's data lists (Manufacturers, Chains, Brands, Silver, Gold):
// search, quick filters and pages, one contract for all five
export const pageManufacturers = (query: Partial<TAdminListQuery>) => apiClient.pageManufacturers(query);
export const pageChains = (query: Partial<TAdminListQuery>) => apiClient.pageChains(query);
export const pageBrands = (query: Partial<TAdminListQuery>) => apiClient.pageBrands(query);

export const pageUsers = (query: Partial<TAdminListQuery>) => apiClient.pageUsers(query);
export const updateUser = (id: string, body: TUpdateAdminUserInput) => apiClient.updateUser(id, body);
export const deleteUser = (id: string) => apiClient.deleteUser(id);

export const pageSilver = (query: Partial<TAdminSilverListQuery>) => apiClient.pageSilver(query);
export const getSilver = (id: string) => apiClient.getSilver(id);
export const updateSilver = (id: string, body: TUpdateAdminSilverInput) => apiClient.updateSilver(id, body);

export const pageGold = (query: Partial<TAdminListQuery>) => apiClient.pageGold(query);
export const getGold = (id: string) => apiClient.getGold(id);
export const updateGold = (id: string, body: TUpdateAdminGoldInput) => apiClient.updateGold(id, body);
export const checkGoldLink = (goldId: string, silverId: string) => apiClient.checkGoldLink(goldId, silverId);
export const linkGoldListing = (goldId: string, silverId: string) => apiClient.linkGoldListing(goldId, silverId);
export const splitGoldListings = (goldId: string, silverIds: string[]) => apiClient.splitGoldListings(goldId, silverIds);
