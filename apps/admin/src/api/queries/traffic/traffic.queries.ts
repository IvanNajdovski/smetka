import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { TrafficFilterEnum } from '@smetka/shared-types';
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

/** how many visitors of the last 7 days look suspicious and aren't blocked:
 *  the menu's count, and a link to exactly those */
export const useSuspiciousVisitorsQuery = () =>
  useQuery({
    queryKey: [...TRAFFIC_KEY, 'suspicious'],
    queryFn: async () => (await trafficService.pageVisitors({ days: 7, filter: TrafficFilterEnum.Suspicious, limit: 1 })).total,
    refetchInterval: 5 * REFRESH_MS,
    staleTime: REFRESH_MS,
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
