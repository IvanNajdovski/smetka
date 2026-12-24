import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { TCreateTrafficBlockInput, TTrafficRoutesQuery, TTrafficVisitorsQuery } from '@smetka/validation';

import * as trafficService from '@/api/services/traffic/traffic.service';

const TRAFFIC_KEY = ['traffic'];
// the public API saves its counts once a minute
const REFRESH_MS = 60_000;

export const useTrafficVisitorsQuery = (query: Partial<TTrafficVisitorsQuery>) =>
  useQuery({
    queryKey: [...TRAFFIC_KEY, 'visitors', query],
    queryFn: () => trafficService.pageVisitors(query),
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });

export const useTrafficRoutesQuery = (query: Partial<TTrafficRoutesQuery>) =>
  useQuery({
    queryKey: [...TRAFFIC_KEY, 'routes', query],
    queryFn: () => trafficService.listRoutes(query),
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });

export const useTrafficBlocksQuery = () => useQuery({ queryKey: [...TRAFFIC_KEY, 'blocks'], queryFn: trafficService.listBlocks });

export const useCreateTrafficBlockMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TCreateTrafficBlockInput) => trafficService.createBlock(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TRAFFIC_KEY }),
  });
};

export const useDeleteTrafficBlockMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => trafficService.deleteBlock(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TRAFFIC_KEY }),
  });
};
