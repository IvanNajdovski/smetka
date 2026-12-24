import type { TCreateTrafficBlockInput, TTrafficRoutesQuery, TTrafficVisitorsQuery } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const pageVisitors = (query: Partial<TTrafficVisitorsQuery>) => apiClient.pageTrafficVisitors(query);
export const listRoutes = (query: Partial<TTrafficRoutesQuery>) => apiClient.listTrafficRoutes(query);
export const listBlocks = () => apiClient.listTrafficBlocks();
export const createBlock = (body: TCreateTrafficBlockInput) => apiClient.createTrafficBlock(body);
export const deleteBlock = (id: string) => apiClient.deleteTrafficBlock(id);
